-- Bank entries can now also record bank-side money that is not in the app,
-- for example a card sale taken outside the POS or a supplier paid straight from the bank.
-- Things already recorded in the app (bank supplier payments, bank expenses, card / wallet sales) are still counted automatically.
alter table public.bank_entries drop constraint bank_entries_kind_check;
alter table public.bank_entries add constraint bank_entries_kind_check
  check (kind in ('deposit','card_sale','customer_payment','withdraw','supplier','expense','refund'));

create or replace function public.bank_add(p_kind text, p_amount numeric, p_source text, p_note text default null, p_date date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id();
begin
  if pid is null or not private.is_admin() then raise exception 'Only an admin can do this'; end if;
  if p_kind not in ('deposit','card_sale','customer_payment','withdraw','supplier','expense','refund') then raise exception 'The type is wrong'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'The amount is wrong'; end if;
  if coalesce(trim(p_source), '') = '' then raise exception 'Enter where the money is from'; end if;
  insert into public.bank_entries (pharmacy_id, kind, amount, source, note, entry_date)
    values (pid, p_kind, p_amount, trim(p_source), nullif(trim(p_note), ''), coalesce(p_date, private.today()));
end $$;

create or replace function public.bank_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); added numeric; taken numeric; sup numeric; exp numeric; sales numeric; cust numeric; refunds numeric; m_sup numeric; m_exp numeric; m_sales numeric; m_cust numeric; m_ref numeric;
begin
  if pid is null or not private.is_admin() then raise exception 'Only an admin can do this'; end if;
  select coalesce(sum(amount) filter (where kind = 'deposit'), 0), coalesce(sum(amount) filter (where kind = 'withdraw'), 0),
         coalesce(sum(amount) filter (where kind = 'supplier'), 0), coalesce(sum(amount) filter (where kind = 'expense'), 0),
         coalesce(sum(amount) filter (where kind = 'card_sale'), 0), coalesce(sum(amount) filter (where kind = 'customer_payment'), 0),
         coalesce(sum(amount) filter (where kind = 'refund'), 0)
    into added, taken, m_sup, m_exp, m_sales, m_cust, m_ref from public.bank_entries where pharmacy_id = pid;
  select coalesce(sum(amount), 0) into sup from public.supplier_entries where pharmacy_id = pid and kind = 'payment' and method = 'bank';
  select coalesce(sum(amount), 0) into exp from public.expenses where pharmacy_id = pid and method = 'bank';
  select coalesce(sum(total), 0) into sales from public.sales where pharmacy_id = pid and payment_method in ('card', 'wallet');
  select coalesce(sum(amount), 0) into cust from public.customer_payments where pharmacy_id = pid and method in ('card', 'wallet');
  select coalesce(sum(r.refund), 0) into refunds from public.returns r join public.sales s on s.id = r.sale_id
    where r.pharmacy_id = pid and s.payment_method in ('card', 'wallet');
  return jsonb_build_object('added', added, 'withdrawn', taken, 'supplier_paid', sup + m_sup, 'expenses', exp + m_exp,
    'card_sales', sales + m_sales, 'customer_payments', cust + m_cust, 'refunds', refunds + m_ref,
    'balance', added - taken - sup - m_sup - exp - m_exp + sales + m_sales + cust + m_cust - refunds - m_ref);
end $$;

