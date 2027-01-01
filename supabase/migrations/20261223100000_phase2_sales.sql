-- Phase 2: sales (FEFO), invoices, returns, invoice settings
alter table public.pharmacies
  add column address text, add column phone text, add column logo text check (length(logo) <= 300000),
  add column last_invoice_no int not null default 0;

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  invoice_no int not null,
  request_id uuid not null,
  cashier_id uuid not null,
  cashier_name text not null,
  customer_name text, customer_phone text,
  payment_method text not null check (payment_method in ('cash','card','wallet')),
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  created_at timestamptz not null default now(),
  unique (pharmacy_id, invoice_no),
  unique (pharmacy_id, request_id)
);
create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  sale_id uuid not null references public.sales(id) on delete cascade,
  batch_id uuid not null references public.batches(id),
  medicine_name text not null, batch_no text not null, expiry_date date not null,
  quantity int not null check (quantity > 0),
  unit_price numeric(12,2) not null,
  returned_qty int not null default 0 check (returned_qty between 0 and quantity)
);
-- Cost at the time of sale, for profit/loss. Admin only.
create table public.sale_item_costs (
  sale_item_id uuid primary key references public.sale_items(id) on delete cascade,
  pharmacy_id uuid not null,
  purchase_price numeric(12,4) not null
);
create table public.returns (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  sale_id uuid not null references public.sales(id) on delete cascade,
  sale_item_id uuid not null references public.sale_items(id) on delete cascade,
  quantity int not null check (quantity > 0),
  refund numeric(12,2) not null,
  restocked boolean not null,
  done_by uuid not null,
  created_at timestamptz not null default now()
);
create index on public.sales (pharmacy_id, created_at desc);
create index on public.sale_items (sale_id);
create index on public.sale_items (batch_id);
create index on public.returns (sale_id);

alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.sale_item_costs enable row level security;
alter table public.returns enable row level security;

create policy sales_read on public.sales for select to authenticated
  using (pharmacy_id = private.pharmacy_id() and (private.can('sale') or private.can('return') or private.can('reports')));
create policy items_read on public.sale_items for select to authenticated
  using (pharmacy_id = private.pharmacy_id() and (private.can('sale') or private.can('return') or private.can('reports')));
create policy returns_read on public.returns for select to authenticated
  using (pharmacy_id = private.pharmacy_id() and (private.can('sale') or private.can('return') or private.can('reports')));
create policy item_cost_admin on public.sale_item_costs for select to authenticated
  using (private.is_admin() and pharmacy_id = private.pharmacy_id());
create policy admin_updates_pharmacy on public.pharmacies for update to authenticated
  using (private.is_admin() and id = private.pharmacy_id()) with check (private.is_admin() and id = private.pharmacy_id());

-- No direct writes: sales and returns only go through the functions below
revoke all on public.sales, public.sale_items, public.sale_item_costs, public.returns from anon, authenticated;
grant select on public.sales, public.sale_items, public.sale_item_costs, public.returns to authenticated;
grant all on public.sales, public.sale_items, public.sale_item_costs, public.returns to service_role;
grant update (name, address, phone, logo) on public.pharmacies to authenticated;

create function public.create_sale(
  p_request_id uuid, p_items jsonb, p_payment text, p_expected_total numeric,
  p_discount numeric default 0, p_customer_name text default null, p_customer_phone text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  pid uuid := private.pharmacy_id();
  today date := (now() at time zone 'Asia/Karachi')::date;
  sid uuid; item_id uuid; inv int; need int; take int; sub numeric(12,2) := 0;
  line record; b record;
begin
  if pid is null or not private.can('sale') then raise exception 'Sale ki ijazat nahi'; end if;
  p_discount := round(coalesce(p_discount, 0), 2);
  if p_discount < 0 then raise exception 'Discount ghalat hai'; end if;
  if p_discount > 0 and not private.can('discount') then raise exception 'Discount ki ijazat nahi'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Bill khali hai'; end if;

  -- One sale at a time per pharmacy: keeps invoice numbers and stock correct
  perform 1 from public.pharmacies where id = pid for update;
  select id into sid from public.sales where pharmacy_id = pid and request_id = p_request_id;
  if sid is not null then return sid; end if;

  update public.pharmacies set last_invoice_no = last_invoice_no + 1 where id = pid returning last_invoice_no into inv;
  insert into public.sales (pharmacy_id, invoice_no, request_id, cashier_id, cashier_name, customer_name, customer_phone, payment_method, subtotal, total)
  select pid, inv, p_request_id, auth.uid(), full_name, nullif(trim(p_customer_name), ''), nullif(trim(p_customer_phone), ''), p_payment, 0, 0
  from public.profiles where id = auth.uid() returning id into sid;

  for line in
    select x.medicine_id, sum(x.qty)::int as qty, min(x.qty) as smallest
    from jsonb_to_recordset(p_items) as x(medicine_id uuid, qty int) group by x.medicine_id
  loop
    if line.smallest is null or line.smallest <= 0 then raise exception 'Quantity ghalat hai'; end if;
    need := line.qty;
    for b in
      select ba.*, m.name as medicine_name from public.batches ba join public.medicines m on m.id = ba.medicine_id
      where ba.pharmacy_id = pid and ba.medicine_id = line.medicine_id and ba.quantity > 0 and ba.expiry_date > today
      order by ba.expiry_date, ba.created_at, ba.id for update of ba
    loop
      take := least(need, b.quantity);
      update public.batches set quantity = quantity - take where id = b.id;
      insert into public.sale_items (pharmacy_id, sale_id, batch_id, medicine_name, batch_no, expiry_date, quantity, unit_price)
        values (pid, sid, b.id, b.medicine_name, b.batch_no, b.expiry_date, take, b.sale_price) returning id into item_id;
      insert into public.sale_item_costs (sale_item_id, pharmacy_id, purchase_price)
        select item_id, pid, c.purchase_price from public.batch_costs c where c.batch_id = b.id;
      sub := sub + take * b.sale_price;
      need := need - take;
      exit when need = 0;
    end loop;
    if need > 0 then raise exception 'Stock kam hai ya batch expire ho chuka hai'; end if;
  end loop;

  if p_discount > sub then raise exception 'Discount bill se zyada hai'; end if;
  if sub - p_discount is distinct from round(p_expected_total, 2) then
    raise exception 'Price ya stock badal gaya hai, items dobara add karein';
  end if;
  update public.sales set subtotal = sub, discount = p_discount, total = sub - p_discount where id = sid;
  return sid;
end $$;

create function public.return_item(p_item uuid, p_qty int, p_restock boolean default true)
returns numeric language plpgsql security definer set search_path = '' as $$
declare
  pid uuid := private.pharmacy_id();
  s public.sales; it public.sale_items; done_before numeric; value_after numeric; amount numeric(12,2);
begin
  if pid is null or not private.can('return') then raise exception 'Return ki ijazat nahi'; end if;
  perform 1 from public.pharmacies where id = pid for update;
  select * into it from public.sale_items where id = p_item and pharmacy_id = pid;
  if it.id is null then raise exception 'Item nahi mila'; end if;
  if p_qty is null or p_qty <= 0 or p_qty > it.quantity - it.returned_qty then raise exception 'Return quantity ghalat hai'; end if;
  select * into s from public.sales where id = it.sale_id;

  update public.sale_items set returned_qty = returned_qty + p_qty where id = it.id;
  -- Refund keeps the bill discount in proportion; a full return equals the bill total exactly
  select sum(returned_qty * unit_price) into value_after from public.sale_items where sale_id = s.id;
  select coalesce(sum(refund), 0) into done_before from public.returns where sale_id = s.id;
  amount := case when s.subtotal = 0 then 0 else round(s.total * value_after / s.subtotal, 2) - done_before end;

  insert into public.returns (pharmacy_id, sale_id, sale_item_id, quantity, refund, restocked, done_by)
    values (pid, s.id, it.id, p_qty, amount, p_restock, auth.uid());
  if p_restock then update public.batches set quantity = quantity + p_qty where id = it.batch_id; end if;
  return amount;
end $$;

revoke all on function public.create_sale(uuid, jsonb, text, numeric, numeric, text, text) from public, anon;
revoke all on function public.return_item(uuid, int, boolean) from public, anon;
grant execute on function public.create_sale(uuid, jsonb, text, numeric, numeric, text, text) to authenticated;
grant execute on function public.return_item(uuid, int, boolean) to authenticated;

create view public.today_sales with (security_invoker = true) as
select
  count(*)::int as bills,
  coalesce(sum(total), 0) as sales,
  coalesce((select sum(refund) from public.returns r
    where (r.created_at at time zone 'Asia/Karachi')::date = (now() at time zone 'Asia/Karachi')::date), 0) as refunds
from public.sales s
where (s.created_at at time zone 'Asia/Karachi')::date = (now() at time zone 'Asia/Karachi')::date;
revoke all on public.today_sales from anon, authenticated;
grant select on public.today_sales to authenticated;
