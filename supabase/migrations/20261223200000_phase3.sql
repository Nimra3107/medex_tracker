-- Phase 3: suppliers, purchases, customers/udhaar, expenses, profit/loss, cash closing, reports
create function private.today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Karachi')::date $$;
create function private.day(t timestamptz) returns date language sql immutable set search_path = '' as $$ select (t at time zone 'Asia/Karachi')::date $$;
revoke all on function private.today(), private.day(timestamptz) from public;
grant execute on function private.today(), private.day(timestamptz) to authenticated;

-- Quantity changes only through sale/return/purchase/write-off functions
revoke update on public.batches from authenticated;
grant update (sale_price) on public.batches to authenticated;

-- ---------- Suppliers (admin only: these show purchase prices) ----------
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null default private.pharmacy_id() references public.pharmacies(id) on delete cascade,
  name text not null check (length(trim(name)) > 0), phone text,
  unique (id, pharmacy_id)
);
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  supplier_id uuid not null,
  bill_no text, total numeric(12,2) not null,
  created_at timestamptz not null default now(),
  foreign key (supplier_id, pharmacy_id) references public.suppliers(id, pharmacy_id)
);
create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  batch_id uuid not null references public.batches(id),
  quantity int not null check (quantity > 0),
  bonus int not null default 0 check (bonus >= 0),
  price numeric(12,4) not null check (price >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  amount numeric(12,2) not null
);
create table public.supplier_entries (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  supplier_id uuid not null,
  kind text not null check (kind in ('payment','return')),
  amount numeric(12,2) not null check (amount >= 0),
  method text check (method in ('cash','bank')),
  note text,
  created_at timestamptz not null default now(),
  foreign key (supplier_id, pharmacy_id) references public.suppliers(id, pharmacy_id)
);

-- ---------- Customers ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null default private.pharmacy_id() references public.pharmacies(id) on delete cascade,
  name text not null check (length(trim(name)) > 0), phone text,
  refill_date date, refill_note text,
  unique (id, pharmacy_id)
);
create table public.prescriptions (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null default private.pharmacy_id(),
  customer_id uuid not null,
  doctor_name text, photo_path text,
  created_at timestamptz not null default now(),
  foreign key (customer_id, pharmacy_id) references public.customers(id, pharmacy_id) on delete cascade,
  check (photo_path is null or photo_path like pharmacy_id::text || '/%')
);
create table public.customer_payments (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  customer_id uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('cash','card','wallet')),
  created_at timestamptz not null default now(),
  foreign key (customer_id, pharmacy_id) references public.customers(id, pharmacy_id)
);
alter table public.sales add column customer_id uuid,
  add foreign key (customer_id, pharmacy_id) references public.customers(id, pharmacy_id);
alter table public.sales drop constraint sales_payment_method_check;
alter table public.sales add constraint sales_payment_method_check
  check (payment_method in ('cash','card','wallet','credit')),
  add constraint credit_needs_customer check (payment_method <> 'credit' or customer_id is not null);

-- ---------- Expenses, stock write-off, cash closing ----------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null default private.pharmacy_id() references public.pharmacies(id) on delete cascade,
  category text not null check (length(trim(category)) > 0),
  amount numeric(12,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash','bank')),
  spent_on date not null default private.today(),
  note text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.write_offs (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  batch_id uuid not null references public.batches(id),
  quantity int not null check (quantity > 0),
  reason text not null,
  cost numeric(12,2),
  created_at timestamptz not null default now()
);
create table public.cash_closings (
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  day date not null,
  expected numeric(12,2) not null, counted numeric(12,2) not null, note text,
  primary key (pharmacy_id, day)
);

do $$
declare t text;
begin
  foreach t in array array['suppliers','purchases','purchase_items','supplier_entries','customers','prescriptions','customer_payments','expenses','write_offs','cash_closings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create index on public.%I (pharmacy_id)', t);
  end loop;
  -- admin-only reading
  foreach t in array array['suppliers','purchases','purchase_items','supplier_entries','write_offs','cash_closings'] loop
    execute format('create policy admin_read on public.%I for select to authenticated using (private.is_admin() and pharmacy_id = private.pharmacy_id())', t);
  end loop;
end $$;

grant insert, update on public.suppliers, public.customers to authenticated;
grant insert on public.prescriptions, public.expenses to authenticated;
grant delete on public.expenses to authenticated;

create policy sup_add on public.suppliers for insert to authenticated with check (private.is_admin() and pharmacy_id = private.pharmacy_id());
create policy sup_edit on public.suppliers for update to authenticated using (private.is_admin() and pharmacy_id = private.pharmacy_id()) with check (pharmacy_id = private.pharmacy_id());

create policy cust_read on public.customers for select to authenticated using (pharmacy_id = private.pharmacy_id() and (private.can('sale') or private.can('reports')));
create policy cust_add on public.customers for insert to authenticated with check (pharmacy_id = private.pharmacy_id() and private.can('sale'));
create policy cust_edit on public.customers for update to authenticated using (pharmacy_id = private.pharmacy_id() and private.can('sale')) with check (pharmacy_id = private.pharmacy_id());
create policy rx_read on public.prescriptions for select to authenticated using (pharmacy_id = private.pharmacy_id() and private.can('sale'));
create policy rx_add on public.prescriptions for insert to authenticated with check (pharmacy_id = private.pharmacy_id() and private.can('sale'));
create policy pay_read on public.customer_payments for select to authenticated using (pharmacy_id = private.pharmacy_id() and (private.can('sale') or private.can('return') or private.can('reports')));

-- Staff see only the expenses they entered; admin sees all
create policy exp_read on public.expenses for select to authenticated using (pharmacy_id = private.pharmacy_id() and (private.is_admin() or (private.can('expense_add') and created_by = auth.uid())));
create policy exp_add on public.expenses for insert to authenticated with check (pharmacy_id = private.pharmacy_id() and private.can('expense_add') and created_by = auth.uid());
create policy exp_delete on public.expenses for delete to authenticated using (pharmacy_id = private.pharmacy_id() and private.is_admin());

-- ---------- Balances ----------
create view public.customer_balances with (security_invoker = true) as
select c.*,
  coalesce((select sum(s.total - coalesce((select sum(r.refund) from public.returns r where r.sale_id = s.id), 0))
    from public.sales s where s.customer_id = c.id and s.payment_method = 'credit'), 0)
  - coalesce((select sum(p.amount) from public.customer_payments p where p.customer_id = c.id), 0) as balance
from public.customers c;
create view public.supplier_balances with (security_invoker = true) as
select s.*,
  coalesce((select sum(total) from public.purchases p where p.supplier_id = s.id), 0)
  - coalesce((select sum(amount) from public.supplier_entries e where e.supplier_id = s.id), 0) as balance
from public.suppliers s;
revoke all on public.customer_balances, public.supplier_balances from anon, authenticated;
grant select on public.customer_balances, public.supplier_balances to authenticated;

-- ---------- Functions ----------
drop function public.create_sale(uuid, jsonb, text, numeric, numeric, text, text);
create function public.create_sale(
  p_request_id uuid, p_items jsonb, p_payment text, p_expected_total numeric,
  p_discount numeric default 0, p_customer_name text default null, p_customer_phone text default null,
  p_customer_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  pid uuid := private.pharmacy_id();
  today date := private.today();
  sid uuid; item_id uuid; inv int; need int; take int; sub numeric(12,2) := 0;
  line record; b record; cust public.customers; cashier text;
begin
  if pid is null or not private.can('sale') then raise exception 'Sale ki ijazat nahi'; end if;
  p_discount := round(coalesce(p_discount, 0), 2);
  if p_discount < 0 then raise exception 'Discount ghalat hai'; end if;
  if p_discount > 0 and not private.can('discount') then raise exception 'Discount ki ijazat nahi'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Bill khali hai'; end if;
  if p_customer_id is not null then
    select * into cust from public.customers where id = p_customer_id and pharmacy_id = pid;
    if cust.id is null then raise exception 'Customer nahi mila'; end if;
  end if;
  if p_payment = 'credit' and cust.id is null then raise exception 'Udhaar ke liye customer chunein'; end if;

  perform 1 from public.pharmacies where id = pid for update;
  select id into sid from public.sales where pharmacy_id = pid and request_id = p_request_id;
  if sid is not null then return sid; end if;

  update public.pharmacies set last_invoice_no = last_invoice_no + 1 where id = pid returning last_invoice_no into inv;
  select full_name into cashier from public.profiles where id = auth.uid();
  insert into public.sales (pharmacy_id, invoice_no, request_id, cashier_id, cashier_name, customer_id, customer_name, customer_phone, payment_method, subtotal, total)
  values (pid, inv, p_request_id, auth.uid(), cashier, cust.id,
    coalesce(cust.name, nullif(trim(p_customer_name), '')), coalesce(cust.phone, nullif(trim(p_customer_phone), '')), p_payment, 0, 0)
  returning id into sid;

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

create function public.receive_payment(p_customer uuid, p_amount numeric, p_method text)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); due numeric;
begin
  if pid is null or not private.can('sale') then raise exception 'Ijazat nahi'; end if;
  perform 1 from public.pharmacies where id = pid for update;
  select coalesce((select sum(s.total - coalesce((select sum(r.refund) from public.returns r where r.sale_id = s.id), 0))
      from public.sales s where s.customer_id = c.id and s.payment_method = 'credit'), 0)
    - coalesce((select sum(amount) from public.customer_payments where customer_id = c.id), 0)
    into due from public.customers c where c.id = p_customer and c.pharmacy_id = pid;
  if due is null then raise exception 'Customer nahi mila'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > due then raise exception 'Raqam baqaya se zyada ya ghalat hai'; end if;
  insert into public.customer_payments (pharmacy_id, customer_id, amount, method) values (pid, p_customer, p_amount, p_method);
end $$;

-- p_items: [{medicine_id, batch_no, expiry_date, quantity, bonus, price, discount, sale_price}] ; quantities in tablets
create function public.create_purchase(p_supplier uuid, p_bill_no text, p_items jsonb, p_paid numeric default 0, p_method text default 'cash')
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); new_id uuid; bid uuid; amt numeric(12,2); sum_total numeric(12,2) := 0; x record;
begin
  if pid is null or not private.is_admin() then raise exception 'Sirf admin'; end if;
  perform 1 from public.suppliers where id = p_supplier and pharmacy_id = pid;
  if not found then raise exception 'Supplier nahi mila'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Purchase khali hai'; end if;
  insert into public.purchases (pharmacy_id, supplier_id, bill_no, total) values (pid, p_supplier, nullif(trim(p_bill_no), ''), 0) returning id into new_id;
  for x in select * from jsonb_to_recordset(p_items)
    as i(medicine_id uuid, batch_no text, expiry_date date, quantity int, bonus int, price numeric, discount numeric, sale_price numeric)
  loop
    if x.quantity is null or x.quantity <= 0 or coalesce(x.bonus, 0) < 0 or x.price is null or x.price < 0 then raise exception 'Item ki quantity ya price ghalat hai'; end if;
    perform 1 from public.medicines where id = x.medicine_id and pharmacy_id = pid;
    if not found then raise exception 'Medicine nahi mili'; end if;
    amt := round(x.quantity * x.price - coalesce(x.discount, 0), 2);
    if amt < 0 or coalesce(x.discount, 0) < 0 then raise exception 'Discount ghalat hai'; end if;
    insert into public.batches (pharmacy_id, medicine_id, batch_no, expiry_date, sale_price, quantity)
      values (pid, x.medicine_id, x.batch_no, x.expiry_date, x.sale_price, x.quantity + coalesce(x.bonus, 0)) returning id into bid;
    -- bonus stock lowers the real cost of each tablet
    insert into public.batch_costs (batch_id, pharmacy_id, purchase_price) values (bid, pid, amt / (x.quantity + coalesce(x.bonus, 0)));
    insert into public.purchase_items (pharmacy_id, purchase_id, batch_id, quantity, bonus, price, discount, amount)
      values (pid, new_id, bid, x.quantity, coalesce(x.bonus, 0), x.price, coalesce(x.discount, 0), amt);
    sum_total := sum_total + amt;
  end loop;
  update public.purchases set total = sum_total where id = new_id;
  if coalesce(p_paid, 0) < 0 or coalesce(p_paid, 0) > sum_total then raise exception 'Paid raqam ghalat hai'; end if;
  if p_paid > 0 then
    insert into public.supplier_entries (pharmacy_id, supplier_id, kind, amount, method, note) values (pid, p_supplier, 'payment', p_paid, p_method, 'Purchase ke sath');
  end if;
  return new_id;
end $$;

create function public.pay_supplier(p_supplier uuid, p_amount numeric, p_method text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sirf admin'; end if;
  perform 1 from public.suppliers where id = p_supplier and pharmacy_id = private.pharmacy_id();
  if not found then raise exception 'Supplier nahi mila'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Raqam ghalat hai'; end if;
  insert into public.supplier_entries (pharmacy_id, supplier_id, kind, amount, method, note)
    values (private.pharmacy_id(), p_supplier, 'payment', p_amount, p_method, p_note);
end $$;

create function public.return_to_supplier(p_purchase_item uuid, p_qty int)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); it public.purchase_items; sup uuid; cost numeric; have int;
begin
  if pid is null or not private.is_admin() then raise exception 'Sirf admin'; end if;
  perform 1 from public.pharmacies where id = pid for update;
  select * into it from public.purchase_items where id = p_purchase_item and pharmacy_id = pid;
  if it.id is null then raise exception 'Item nahi mila'; end if;
  select quantity into have from public.batches where id = it.batch_id for update;
  if p_qty is null or p_qty <= 0 or p_qty > have then raise exception 'Itna stock mojood nahi'; end if;
  select supplier_id into sup from public.purchases where id = it.purchase_id;
  select purchase_price into cost from public.batch_costs where batch_id = it.batch_id;
  update public.batches set quantity = quantity - p_qty where id = it.batch_id;
  insert into public.supplier_entries (pharmacy_id, supplier_id, kind, amount, note)
    values (pid, sup, 'return', round(p_qty * cost, 2), p_qty || ' tablets wapas');
end $$;

create function public.write_off(p_batch uuid, p_qty int, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); have int; unit numeric;
begin
  if pid is null or not private.is_admin() then raise exception 'Sirf admin'; end if;
  select quantity into have from public.batches where id = p_batch and pharmacy_id = pid for update;
  if p_qty is null or p_qty <= 0 or p_qty > coalesce(have, 0) then raise exception 'Itna stock mojood nahi'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Wajah likhein'; end if;
  select purchase_price into unit from public.batch_costs where batch_id = p_batch;
  update public.batches set quantity = quantity - p_qty where id = p_batch;
  insert into public.write_offs (pharmacy_id, batch_id, quantity, reason, cost) values (pid, p_batch, p_qty, p_reason, round(p_qty * unit, 2));
end $$;

create function public.profit_loss(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); sales numeric; refunds numeric; cogs numeric; restocked numeric; exp numeric; loss numeric; missing bigint;
begin
  if pid is null or not private.is_admin() then raise exception 'Sirf admin'; end if;
  select coalesce(sum(total), 0) into sales from public.sales where pharmacy_id = pid and private.day(created_at) between p_from and p_to;
  select coalesce(sum(refund), 0) into refunds from public.returns where pharmacy_id = pid and private.day(created_at) between p_from and p_to;
  select coalesce(sum(i.quantity * coalesce(c.purchase_price, bc.purchase_price, 0)), 0),
         coalesce(sum(i.quantity) filter (where c.purchase_price is null and bc.purchase_price is null), 0)
    into cogs, missing
    from public.sale_items i join public.sales s on s.id = i.sale_id
    left join public.sale_item_costs c on c.sale_item_id = i.id
    left join public.batch_costs bc on bc.batch_id = i.batch_id
    where i.pharmacy_id = pid and private.day(s.created_at) between p_from and p_to;
  select coalesce(sum(r.quantity * coalesce(c.purchase_price, bc.purchase_price, 0)), 0) into restocked
    from public.returns r join public.sale_items i on i.id = r.sale_item_id
    left join public.sale_item_costs c on c.sale_item_id = i.id
    left join public.batch_costs bc on bc.batch_id = i.batch_id
    where r.pharmacy_id = pid and r.restocked and private.day(r.created_at) between p_from and p_to;
  select coalesce(sum(amount), 0) into exp from public.expenses where pharmacy_id = pid and spent_on between p_from and p_to;
  select coalesce((select sum(cost) from public.write_offs where pharmacy_id = pid and private.day(created_at) between p_from and p_to), 0)
       + coalesce((select sum(b.quantity * c.purchase_price) from public.batches b join public.batch_costs c on c.batch_id = b.id
           where b.pharmacy_id = pid and b.expiry_date between p_from and least(p_to, private.today())), 0)
    into loss;
  return jsonb_build_object('sales', sales, 'refunds', refunds, 'cost', round(cogs - restocked, 2), 'expenses', exp,
    'stock_loss', round(loss, 2), 'profit', round(sales - refunds - (cogs - restocked) - exp - loss, 2), 'units_without_cost', missing);
end $$;

create function public.expected_cash(p_day date) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id();
begin
  if pid is null or not private.is_admin() then raise exception 'Sirf admin'; end if;
  return
    coalesce((select sum(total) from public.sales where pharmacy_id = pid and payment_method = 'cash' and private.day(created_at) = p_day), 0)
  - coalesce((select sum(r.refund) from public.returns r join public.sales s on s.id = r.sale_id where r.pharmacy_id = pid and s.payment_method = 'cash' and private.day(r.created_at) = p_day), 0)
  + coalesce((select sum(amount) from public.customer_payments where pharmacy_id = pid and method = 'cash' and private.day(created_at) = p_day), 0)
  - coalesce((select sum(amount) from public.expenses where pharmacy_id = pid and method = 'cash' and spent_on = p_day), 0)
  - coalesce((select sum(amount) from public.supplier_entries where pharmacy_id = pid and kind = 'payment' and method = 'cash' and private.day(created_at) = p_day), 0);
end $$;

create function public.close_cash(p_day date, p_counted numeric, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sirf admin'; end if;
  insert into public.cash_closings (pharmacy_id, day, expected, counted, note)
    values (private.pharmacy_id(), p_day, public.expected_cash(p_day), p_counted, p_note)
  on conflict (pharmacy_id, day) do update set expected = excluded.expected, counted = excluded.counted, note = excluded.note;
end $$;

-- One function for all reports; returns a JSON array so large reports are not cut off
create function public.report(p_type text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); q text; result jsonb;
begin
  if pid is null or not private.can('reports') then raise exception 'Reports ki ijazat nahi'; end if;
  if p_type = 'purchases' and not private.is_admin() then raise exception 'Sirf admin'; end if;
  q := case p_type
    when 'sales' then 'select private.day(created_at) as date, count(*) as bills, sum(discount) as discount, sum(total) as sales from public.sales where pharmacy_id = $1 and private.day(created_at) between $2 and $3 group by 1 order by 1'
    when 'items' then 'select i.medicine_name as medicine, sum(i.quantity - i.returned_qty) as tablets, sum((i.quantity - i.returned_qty) * i.unit_price) as amount from public.sale_items i join public.sales s on s.id = i.sale_id where i.pharmacy_id = $1 and private.day(s.created_at) between $2 and $3 group by 1 order by 3 desc'
    when 'company' then 'select coalesce(m.company, ''-'') as company, sum(i.quantity - i.returned_qty) as tablets, sum((i.quantity - i.returned_qty) * i.unit_price) as amount from public.sale_items i join public.sales s on s.id = i.sale_id join public.batches b on b.id = i.batch_id join public.medicines m on m.id = b.medicine_id where i.pharmacy_id = $1 and private.day(s.created_at) between $2 and $3 group by 1 order by 3 desc'
    when 'staff' then 'select cashier_name as staff, count(*) as bills, sum(total) as sales from public.sales where pharmacy_id = $1 and private.day(created_at) between $2 and $3 group by cashier_id, cashier_name order by 3 desc'
    when 'expenses' then 'select spent_on as date, category, amount, method, note from public.expenses where pharmacy_id = $1 and spent_on between $2 and $3 order by 1'
    when 'stock' then 'select m.name as medicine, sum(b.quantity) as tablets, sum(b.quantity * b.sale_price) as sale_value from public.batches b join public.medicines m on m.id = b.medicine_id where b.pharmacy_id = $1 and b.quantity > 0 and b.expiry_date > private.today() group by m.id, m.name order by 1'
    when 'expiry' then 'select m.name as medicine, b.batch_no as batch, b.expiry_date as expiry, b.quantity as tablets from public.batches b join public.medicines m on m.id = b.medicine_id where b.pharmacy_id = $1 and b.quantity > 0 and b.expiry_date between $2 and $3 order by 3'
    when 'purchases' then 'select private.day(p.created_at) as date, s.name as supplier, p.bill_no, p.total from public.purchases p join public.suppliers s on s.id = p.supplier_id where p.pharmacy_id = $1 and private.day(p.created_at) between $2 and $3 order by 1'
  end;
  if q is null then raise exception 'Report nahi mili'; end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (%s) t', q) into result using pid, p_from, p_to;
  return result;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'create_sale(uuid,jsonb,text,numeric,numeric,text,text,uuid)','receive_payment(uuid,numeric,text)',
    'create_purchase(uuid,text,jsonb,numeric,text)','pay_supplier(uuid,numeric,text,text)','return_to_supplier(uuid,int)',
    'write_off(uuid,int,text)','profit_loss(date,date)','expected_cash(date)','close_cash(date,numeric,text)','report(text,date,date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Prescription photos: private bucket, one folder per pharmacy ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prescriptions', 'prescriptions', false, 4194304, array['image/jpeg','image/png','image/webp']);
create policy rx_file_read on storage.objects for select to authenticated
  using (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = private.pharmacy_id()::text and private.can('sale'));
create policy rx_file_add on storage.objects for insert to authenticated
  with check (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = private.pharmacy_id()::text and private.can('sale'));
