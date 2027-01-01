-- Optional prices.
--  * A batch can be stocked without a sale price. The price is typed at the counter when it is sold.
--  * A purchase item can have no purchase price (bulk buying): it adds nothing to the supplier bill and has no cost.
--  * The sale price typed at the counter can also be saved on the batch.
--  * Expenses in the category "Medicine purchase" are shown on their own in the profit report: the cost of
--    medicine is counted when it is sold, so counting the purchase as well would count it twice.
alter table public.batches alter column sale_price drop not null;

create or replace function public.create_sale(
  p_request_id uuid, p_items jsonb, p_payment text, p_expected_total numeric,
  p_discount numeric default 0, p_customer_name text default null, p_customer_phone text default null,
  p_customer_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  unit numeric(12,2);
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
    select x.medicine_id, sum(x.qty)::int as qty, min(x.qty) as smallest, max(x.price) as custom, coalesce(bool_or(x.save_price), false) as save_price
    from jsonb_to_recordset(p_items) as x(medicine_id uuid, qty int, price numeric, save_price boolean) group by x.medicine_id
  loop
    if line.smallest is null or line.smallest <= 0 then raise exception 'Quantity ghalat hai'; end if;
    if line.custom is not null and line.custom < 0 then raise exception 'The price is wrong'; end if;
    need := line.qty;
    for b in
      select ba.*, m.name as medicine_name from public.batches ba join public.medicines m on m.id = ba.medicine_id
      where ba.pharmacy_id = pid and ba.medicine_id = line.medicine_id and ba.quantity > 0 and ba.expiry_date > today
      order by ba.expiry_date, ba.created_at, ba.id for update of ba
    loop
      take := least(need, b.quantity);
      -- a price typed at the counter wins; otherwise the batch price, which may not be set yet
      unit := coalesce(round(line.custom, 2), b.sale_price);
      if unit is null then raise exception 'Enter the price of %', b.medicine_name; end if;
      if line.custom is not null and line.save_price and (b.sale_price is null or private.can('price_edit')) then
        update public.batches set sale_price = unit where id = b.id;
      end if;
      update public.batches set quantity = quantity - take where id = b.id;
      insert into public.sale_items (pharmacy_id, sale_id, batch_id, medicine_name, batch_no, expiry_date, quantity, unit_price)
        values (pid, sid, b.id, b.medicine_name, b.batch_no, b.expiry_date, take, unit) returning id into item_id;
      insert into public.sale_item_costs (sale_item_id, pharmacy_id, purchase_price)
        select item_id, pid, c.purchase_price from public.batch_costs c where c.batch_id = b.id;
      sub := sub + take * unit;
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

create or replace function public.create_purchase(p_supplier uuid, p_bill_no text, p_items jsonb, p_paid numeric default 0, p_method text default 'cash')
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); new_id uuid; bid uuid; amt numeric(12,2); sum_total numeric(12,2) := 0; x record;
begin
  if pid is null or not private.can('purchase') then raise exception 'You do not have permission to add purchases'; end if;
  perform 1 from public.suppliers where id = p_supplier and pharmacy_id = pid;
  if not found then raise exception 'Supplier not found'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'The purchase is empty'; end if;
  insert into public.purchases (pharmacy_id, supplier_id, bill_no, total) values (pid, p_supplier, nullif(trim(p_bill_no), ''), 0) returning id into new_id;
  for x in select * from jsonb_to_recordset(p_items)
    as i(medicine_id uuid, batch_no text, expiry_date date, quantity int, bonus int, price numeric, discount numeric, sale_price numeric)
  loop
    if x.quantity is null or x.quantity <= 0 or coalesce(x.bonus, 0) < 0 or x.price < 0 then raise exception 'Quantity or price of an item is wrong'; end if;
    perform 1 from public.medicines where id = x.medicine_id and pharmacy_id = pid;
    if not found then raise exception 'Medicine not found'; end if;
    -- the purchase price is optional (bulk buying): without it the item adds nothing to the supplier bill and has no cost
    amt := case when x.price is null then 0 else round(x.quantity * x.price - coalesce(x.discount, 0), 2) end;
    if amt < 0 or coalesce(x.discount, 0) < 0 then raise exception 'Discount is wrong'; end if;
    insert into public.batches (pharmacy_id, medicine_id, batch_no, expiry_date, sale_price, quantity)
      values (pid, x.medicine_id, x.batch_no, x.expiry_date, x.sale_price, x.quantity + coalesce(x.bonus, 0)) returning id into bid;
    -- bonus stock lowers the real cost of each tablet
    if x.price is not null then
      insert into public.batch_costs (batch_id, pharmacy_id, purchase_price) values (bid, pid, amt / (x.quantity + coalesce(x.bonus, 0)));
    end if;
    insert into public.purchase_items (pharmacy_id, purchase_id, batch_id, quantity, bonus, price, discount, amount)
      values (pid, new_id, bid, x.quantity, coalesce(x.bonus, 0), coalesce(x.price, 0), coalesce(x.discount, 0), amt);
    sum_total := sum_total + amt;
  end loop;
  update public.purchases set total = sum_total where id = new_id;
  if coalesce(p_paid, 0) < 0 or coalesce(p_paid, 0) > sum_total then raise exception 'Paid amount is wrong'; end if;
  if p_paid > 0 then
    insert into public.supplier_entries (pharmacy_id, supplier_id, kind, amount, method, note) values (pid, p_supplier, 'payment', p_paid, p_method, 'With purchase');
  end if;
  return new_id;
end $$;

create or replace function public.profit_loss(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); sales numeric; refunds numeric; cogs numeric; restocked numeric; exp numeric; bought numeric; loss numeric; missing bigint;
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
  -- money spent on buying medicine is shown separately: its cost reaches profit when the medicine is sold
  select coalesce(sum(amount) filter (where lower(trim(category)) <> 'medicine purchase'), 0), coalesce(sum(amount) filter (where lower(trim(category)) = 'medicine purchase'), 0)
    into exp, bought from public.expenses where pharmacy_id = pid and spent_on between p_from and p_to;
  select coalesce((select sum(cost) from public.write_offs where pharmacy_id = pid and private.day(created_at) between p_from and p_to), 0)
       + coalesce((select sum(b.quantity * c.purchase_price) from public.batches b join public.batch_costs c on c.batch_id = b.id
           where b.pharmacy_id = pid and b.expiry_date between p_from and least(p_to, private.today())), 0)
    into loss;
  return jsonb_build_object('sales', sales, 'refunds', refunds, 'cost', round(cogs - restocked, 2), 'expenses', exp,
    'stock_loss', round(loss, 2), 'profit', round(sales - refunds - (cogs - restocked) - exp - loss, 2), 'units_without_cost', missing, 'purchases', bought);
end $$;
