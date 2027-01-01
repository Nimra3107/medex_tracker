-- Phase 4: plans, free trial, manual payments, super admin, support tickets, announcements
create table public.platform_admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price numeric(12,2) not null default 0 check (price >= 0),
  months int not null check (months > 0),
  staff_limit int check (staff_limit >= 0),   -- NULL = unlimited
  is_active boolean not null default true
);
-- Set prices from the super admin panel
insert into public.plans (name, months) values ('Monthly', 1), ('Yearly', 12);

alter table public.pharmacies
  add column status text not null default 'active' check (status in ('active','suspended')),
  add column paid_until date not null default ((now() at time zone 'Asia/Karachi')::date + 14),  -- 14-day free trial
  add column plan_id uuid references public.plans(id);

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  plan_id uuid not null references public.plans(id),
  amount numeric(12,2) not null check (amount >= 0),
  reference text,
  paid_until date not null,
  created_at timestamptz not null default now()
);
create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  subject text not null check (length(trim(subject)) > 0),
  message text not null check (length(message) <= 4000),
  reply text,
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  message text not null check (length(trim(message)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- A suspended or expired pharmacy loses all data access (nothing is deleted)
create function private.live(pid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pharmacies where id = pid and status = 'active' and paid_until >= private.today())
$$;
create or replace function private.pharmacy_id() returns uuid language sql stable security definer set search_path = '' as $$
  select pharmacy_id from public.profiles where id = auth.uid() and is_active and private.live(pharmacy_id)
$$;
create or replace function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active and role = 'admin' and private.live(pharmacy_id))
$$;
create or replace function private.can(perm text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active and private.live(pharmacy_id)
    and (role = 'admin' or perm = any(permissions)))
$$;
-- Owner of a pharmacy, even when expired (billing and support)
create function private.owner_of() returns uuid language sql stable security definer set search_path = '' as $$
  select pharmacy_id from public.profiles where id = auth.uid() and is_active and role = 'admin'
$$;
create function public.is_super() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;
revoke all on function private.live(uuid), private.owner_of() from public;
grant execute on function private.live(uuid), private.owner_of() to authenticated;

create function private.staff_limit() returns trigger language plpgsql security definer set search_path = '' as $$
declare lim int;
begin
  if new.role = 'staff' and new.is_active and (tg_op = 'INSERT' or not old.is_active) then
    perform 1 from public.pharmacies where id = new.pharmacy_id for update;
    select p.staff_limit into lim from public.pharmacies ph join public.plans p on p.id = ph.plan_id where ph.id = new.pharmacy_id;
    if lim is not null and (select count(*) from public.profiles where pharmacy_id = new.pharmacy_id and role = 'staff' and is_active) >= lim then
      raise exception 'Aap ke plan ki staff limit poori ho gayi hai';
    end if;
  end if;
  return new;
end $$;
create trigger staff_limit before insert or update of is_active on public.profiles for each row execute function private.staff_limit();

alter table public.platform_admins enable row level security;
alter table public.plans enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.tickets enable row level security;
alter table public.announcements enable row level security;
revoke all on public.platform_admins, public.plans, public.subscription_payments, public.tickets, public.announcements from anon, authenticated;
grant select on public.plans, public.subscription_payments, public.tickets, public.announcements to authenticated;
grant insert (pharmacy_id, subject, message) on public.tickets to authenticated;
grant all on public.platform_admins, public.plans, public.subscription_payments, public.tickets, public.announcements to service_role;

create policy plans_read on public.plans for select to authenticated using (true);
create policy announce_read on public.announcements for select to authenticated using (is_active or public.is_super());
create policy subpay_read on public.subscription_payments for select to authenticated using (pharmacy_id = private.owner_of());
create policy ticket_read on public.tickets for select to authenticated using (pharmacy_id = private.owner_of());
create policy ticket_add on public.tickets for insert to authenticated with check (pharmacy_id = private.owner_of());

create function public.my_subscription() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', ph.name, 'status', ph.status, 'paid_until', ph.paid_until, 'plan', p.name,
    'live', private.live(ph.id), 'days_left', ph.paid_until - private.today())
  from public.profiles pr join public.pharmacies ph on ph.id = pr.pharmacy_id left join public.plans p on p.id = ph.plan_id
  where pr.id = auth.uid()
$$;

-- ---------- Super admin. Sees accounts and billing, not pharmacy business data ----------
create function public.super_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_super() then raise exception 'Sirf super admin'; end if;
  return jsonb_build_object(
    'pharmacies', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]') from (
      select ph.id, ph.name, ph.phone, ph.status, ph.paid_until, ph.created_at, p.name as plan, private.live(ph.id) as live,
        (select count(*) from public.profiles where pharmacy_id = ph.id) as users
      from public.pharmacies ph left join public.plans p on p.id = ph.plan_id) t),
    'tickets', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]') from (
      select k.*, ph.name as pharmacy from public.tickets k join public.pharmacies ph on ph.id = k.pharmacy_id where k.status = 'open') t));
end $$;

create function public.super_set_status(p_pharmacy uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_super() then raise exception 'Sirf super admin'; end if;
  update public.pharmacies set status = p_status where id = p_pharmacy;
end $$;

create function public.super_record_payment(p_pharmacy uuid, p_plan uuid, p_amount numeric, p_reference text default null)
returns date language plpgsql security definer set search_path = '' as $$
declare m int; until date;
begin
  if not public.is_super() then raise exception 'Sirf super admin'; end if;
  select months into m from public.plans where id = p_plan;
  if m is null then raise exception 'Plan nahi mila'; end if;
  -- remaining days are kept
  update public.pharmacies set paid_until = (greatest(paid_until, private.today()) + make_interval(months => m))::date, plan_id = p_plan
    where id = p_pharmacy returning paid_until into until;
  if until is null then raise exception 'Pharmacy nahi mili'; end if;
  insert into public.subscription_payments (pharmacy_id, plan_id, amount, reference, paid_until) values (p_pharmacy, p_plan, p_amount, p_reference, until);
  return until;
end $$;

create function public.super_save_plan(p_id uuid, p_name text, p_price numeric, p_months int, p_staff_limit int, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_super() then raise exception 'Sirf super admin'; end if;
  if p_id is null then
    insert into public.plans (name, price, months, staff_limit, is_active) values (p_name, p_price, p_months, p_staff_limit, p_active);
  else
    update public.plans set name = p_name, price = p_price, months = p_months, staff_limit = p_staff_limit, is_active = p_active where id = p_id;
  end if;
end $$;

create function public.super_reply_ticket(p_ticket uuid, p_reply text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_super() then raise exception 'Sirf super admin'; end if;
  update public.tickets set reply = p_reply, status = 'closed' where id = p_ticket;
end $$;

create function public.super_announce(p_message text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_super() then raise exception 'Sirf super admin'; end if;
  -- one announcement at a time; empty message just removes it
  update public.announcements set is_active = false where is_active;
  if coalesce(trim(p_message), '') <> '' then insert into public.announcements (message) values (p_message); end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['is_super()','my_subscription()','super_overview()','super_set_status(uuid,text)','super_record_payment(uuid,uuid,numeric,text)',
    'super_save_plan(uuid,text,numeric,int,int,boolean)','super_reply_ticket(uuid,text)','super_announce(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
