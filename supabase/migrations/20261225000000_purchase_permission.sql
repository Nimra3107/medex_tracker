-- Staff permission "purchase": lets a staff member record a purchase from a supplier.
-- Admins can always do it. Staff still cannot read purchase prices, the supplier ledger or profit.
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%permissions%' loop
    execute format('alter table public.profiles drop constraint %I', c);
  end loop;
end $$;
alter table public.profiles add constraint profiles_permissions_check
  check (permissions <@ array['sale','inventory_add','alerts_view','expense_add','return','discount','price_edit','delete','reports','purchase']);

-- they need to see the supplier names to pick one
create policy sup_read_purchasers on public.suppliers for select to authenticated
  using (private.can('purchase') and pharmacy_id = private.pharmacy_id());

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
    if x.quantity is null or x.quantity <= 0 or coalesce(x.bonus, 0) < 0 or x.price is null or x.price < 0 then raise exception 'Quantity or price of an item is wrong'; end if;
    perform 1 from public.medicines where id = x.medicine_id and pharmacy_id = pid;
    if not found then raise exception 'Medicine not found'; end if;
    amt := round(x.quantity * x.price - coalesce(x.discount, 0), 2);
    if amt < 0 or coalesce(x.discount, 0) < 0 then raise exception 'Discount is wrong'; end if;
    insert into public.batches (pharmacy_id, medicine_id, batch_no, expiry_date, sale_price, quantity)
      values (pid, x.medicine_id, x.batch_no, x.expiry_date, x.sale_price, x.quantity + coalesce(x.bonus, 0)) returning id into bid;
    -- bonus stock lowers the real cost of each tablet
    insert into public.batch_costs (batch_id, pharmacy_id, purchase_price) values (bid, pid, amt / (x.quantity + coalesce(x.bonus, 0)));
    insert into public.purchase_items (pharmacy_id, purchase_id, batch_id, quantity, bonus, price, discount, amount)
      values (pid, new_id, bid, x.quantity, coalesce(x.bonus, 0), x.price, coalesce(x.discount, 0), amt);
    sum_total := sum_total + amt;
  end loop;
  update public.purchases set total = sum_total where id = new_id;
  if coalesce(p_paid, 0) < 0 or coalesce(p_paid, 0) > sum_total then raise exception 'Paid amount is wrong'; end if;
  if p_paid > 0 then
    insert into public.supplier_entries (pharmacy_id, supplier_id, kind, amount, method, note) values (pid, p_supplier, 'payment', p_paid, p_method, 'With purchase');
  end if;
  return new_id;
end $$;

