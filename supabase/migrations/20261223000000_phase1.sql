-- Phase 1: pharmacies, staff permissions, medicines, batches, costs, alerts
create schema if not exists private;

create table public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('admin','staff')),
  permissions text[] not null default array['sale','inventory_add','alerts_view']
    check (permissions <@ array['sale','inventory_add','alerts_view','expense_add','return','discount','price_edit','delete','reports']),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Helpers (not exposed through the API). A blocked user gets NULL / false.
create function private.pharmacy_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select pharmacy_id from public.profiles where id = auth.uid() and is_active
$$;
create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active and role = 'admin')
$$;
create function private.can(perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active
    and (role = 'admin' or perm = any(permissions)))
$$;

create table public.medicines (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null default private.pharmacy_id() references public.pharmacies(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  generic_name text, company text, category text, strength text, rack text, barcode text,
  units_per_strip int not null default 1 check (units_per_strip > 0),
  strips_per_box int not null default 1 check (strips_per_box > 0),
  low_stock_limit int not null default 0 check (low_stock_limit >= 0),
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id)
);

-- quantity and price are per single unit (tablet)
create table public.batches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null default private.pharmacy_id(),
  medicine_id uuid not null,
  batch_no text not null check (length(trim(batch_no)) > 0),
  expiry_date date not null,
  sale_price numeric(12,2) not null check (sale_price >= 0),
  quantity int not null check (quantity >= 0),
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  foreign key (medicine_id, pharmacy_id) references public.medicines(id, pharmacy_id) on delete cascade
);

-- Purchase price lives in its own table so that only admin can ever read it
create table public.batch_costs (
  batch_id uuid primary key,
  pharmacy_id uuid not null default private.pharmacy_id(),
  purchase_price numeric(12,4) not null check (purchase_price >= 0),
  foreign key (batch_id, pharmacy_id) references public.batches(id, pharmacy_id) on delete cascade
);

create index on public.profiles (pharmacy_id);
create index on public.medicines (pharmacy_id, name);
create index on public.batches (pharmacy_id, expiry_date);
create index on public.batches (medicine_id);

alter table public.pharmacies enable row level security;
alter table public.profiles enable row level security;
alter table public.medicines enable row level security;
alter table public.batches enable row level security;
alter table public.batch_costs enable row level security;

create policy own_pharmacy on public.pharmacies for select to authenticated
  using (id = private.pharmacy_id());

create policy read_profiles on public.profiles for select to authenticated
  using (id = auth.uid() or (private.is_admin() and pharmacy_id = private.pharmacy_id()));
create policy admin_updates_staff on public.profiles for update to authenticated
  using (private.is_admin() and pharmacy_id = private.pharmacy_id() and role = 'staff')
  with check (private.is_admin() and pharmacy_id = private.pharmacy_id() and role = 'staff');

create policy med_read on public.medicines for select to authenticated using (pharmacy_id = private.pharmacy_id());
create policy med_add on public.medicines for insert to authenticated with check (pharmacy_id = private.pharmacy_id() and private.can('inventory_add'));
create policy med_edit on public.medicines for update to authenticated using (pharmacy_id = private.pharmacy_id() and private.can('price_edit')) with check (pharmacy_id = private.pharmacy_id());
create policy med_delete on public.medicines for delete to authenticated using (pharmacy_id = private.pharmacy_id() and private.can('delete'));

create policy batch_read on public.batches for select to authenticated using (pharmacy_id = private.pharmacy_id());
create policy batch_add on public.batches for insert to authenticated with check (pharmacy_id = private.pharmacy_id() and private.can('inventory_add'));
create policy batch_edit on public.batches for update to authenticated using (pharmacy_id = private.pharmacy_id() and private.can('price_edit')) with check (pharmacy_id = private.pharmacy_id());
create policy batch_delete on public.batches for delete to authenticated using (pharmacy_id = private.pharmacy_id() and private.can('delete'));

create policy cost_admin on public.batch_costs for all to authenticated
  using (private.is_admin() and pharmacy_id = private.pharmacy_id())
  with check (private.is_admin() and pharmacy_id = private.pharmacy_id());

-- Explicit grants
revoke all on public.pharmacies, public.profiles, public.medicines, public.batches, public.batch_costs from anon, authenticated;
grant select on public.pharmacies, public.profiles to authenticated;
grant update (full_name, permissions, is_active) on public.profiles to authenticated;
grant select, insert, update, delete on public.medicines, public.batches, public.batch_costs to authenticated;
grant all on public.pharmacies, public.profiles, public.medicines, public.batches, public.batch_costs to service_role;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

-- First sign-up creates the pharmacy and its admin
create function public.create_pharmacy(p_name text, p_full_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Login zaroori hai'; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then raise exception 'Account pehle se bana hua hai'; end if;
  insert into public.pharmacies (name) values (p_name) returning id into new_id;
  insert into public.profiles (id, pharmacy_id, full_name, role) values (auth.uid(), new_id, p_full_name, 'admin');
  return new_id;
end $$;
revoke all on function public.create_pharmacy(text, text) from public, anon;
grant execute on function public.create_pharmacy(text, text) to authenticated;

-- Stock entry in one transaction; RLS applies (only admin can pass a cost)
create function public.add_batch(p_medicine uuid, p_batch_no text, p_expiry date, p_qty int, p_sale_price numeric, p_cost numeric default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare new_id uuid;
begin
  if p_qty <= 0 then raise exception 'Quantity 0 se zyada honi chahiye'; end if;
  insert into public.batches (medicine_id, batch_no, expiry_date, quantity, sale_price)
    values (p_medicine, p_batch_no, p_expiry, p_qty, p_sale_price) returning id into new_id;
  if p_cost is not null then
    insert into public.batch_costs (batch_id, purchase_price) values (new_id, p_cost);
  end if;
  return new_id;
end $$;
revoke all on function public.add_batch(uuid, text, date, int, numeric, numeric) from public, anon;
grant execute on function public.add_batch(uuid, text, date, int, numeric, numeric) to authenticated;

create view public.medicine_stock with (security_invoker = true) as
select m.*,
  coalesce(sum(b.quantity) filter (where b.expiry_date > (now() at time zone 'Asia/Karachi')::date), 0)::int as stock,
  coalesce(sum(b.quantity) filter (where b.expiry_date <= (now() at time zone 'Asia/Karachi')::date), 0)::int as expired_stock
from public.medicines m left join public.batches b on b.medicine_id = m.id
group by m.id;

create view public.expiring_batches with (security_invoker = true) as
select b.id, b.medicine_id, m.name, b.batch_no, b.expiry_date, b.quantity,
  (b.expiry_date - (now() at time zone 'Asia/Karachi')::date) as days_left
from public.batches b join public.medicines m on m.id = b.medicine_id
where b.quantity > 0 and b.expiry_date <= (now() at time zone 'Asia/Karachi')::date + 90;

create view public.low_stock with (security_invoker = true) as
select * from public.medicine_stock where stock <= low_stock_limit;

revoke all on public.medicine_stock, public.expiring_batches, public.low_stock from anon, authenticated;
grant select on public.medicine_stock, public.expiring_batches, public.low_stock to authenticated;
