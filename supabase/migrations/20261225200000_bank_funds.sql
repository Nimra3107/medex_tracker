-- Bank / funds: the owner records money put into (or taken out of) the business,
-- such as own savings, last month's profit or a loan. Bank-side money then moves it automatically:
--   + card / wallet sales and customer payments, - refunds on those sales
--   - supplier payments and expenses paid by "bank"
create table public.bank_entries (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null default private.pharmacy_id() references public.pharmacies(id) on delete cascade,
  kind text not null check (kind in ('deposit', 'withdraw')),
  amount numeric(12,2) not null check (amount > 0),
  source text not null check (length(trim(source)) > 0),
  note text,
  entry_date date not null default private.today(),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.bank_entries (pharmacy_id, entry_date desc);
alter table public.bank_entries enable row level security;
revoke all on public.bank_entries from anon, authenticated;
grant select on public.bank_entries to authenticated;
grant all on public.bank_entries to service_role;
create policy admin_read on public.bank_entries for select to authenticated
  using (private.is_admin() and pharmacy_id = private.pharmacy_id());

create function public.bank_add(p_kind text, p_amount numeric, p_source text, p_note text default null, p_date date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id();
begin
  if pid is null or not private.is_admin() then raise exception 'Only an admin can do this'; end if;
  if p_kind not in ('deposit', 'withdraw') then raise exception 'The type is wrong'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'The amount is wrong'; end if;
  if coalesce(trim(p_source), '') = '' then raise exception 'Enter where the money is from'; end if;
  insert into public.bank_entries (pharmacy_id, kind, amount, source, note, entry_date)
    values (pid, p_kind, p_amount, trim(p_source), nullif(trim(p_note), ''), coalesce(p_date, private.today()));
end $$;

create function public.bank_delete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Only an admin can do this'; end if;
  delete from public.bank_entries where id = p_id and pharmacy_id = private.pharmacy_id();
end $$;

create function public.bank_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pid uuid := private.pharmacy_id(); added numeric; taken numeric; sup numeric; exp numeric; sales numeric; cust numeric; refunds numeric;
begin
  if pid is null or not private.is_admin() then raise exception 'Only an admin can do this'; end if;
  select coalesce(sum(amount) filter (where kind = 'deposit'), 0), coalesce(sum(amount) filter (where kind = 'withdraw'), 0)
    into added, taken from public.bank_entries where pharmacy_id = pid;
  select coalesce(sum(amount), 0) into sup from public.supplier_entries where pharmacy_id = pid and kind = 'payment' and method = 'bank';
  select coalesce(sum(amount), 0) into exp from public.expenses where pharmacy_id = pid and method = 'bank';
  select coalesce(sum(total), 0) into sales from public.sales where pharmacy_id = pid and payment_method in ('card', 'wallet');
  select coalesce(sum(amount), 0) into cust from public.customer_payments where pharmacy_id = pid and method in ('card', 'wallet');
  select coalesce(sum(r.refund), 0) into refunds from public.returns r join public.sales s on s.id = r.sale_id
    where r.pharmacy_id = pid and s.payment_method in ('card', 'wallet');
  return jsonb_build_object('added', added, 'withdrawn', taken, 'supplier_paid', sup, 'expenses', exp,
    'card_sales', sales, 'customer_payments', cust, 'refunds', refunds,
    'balance', added - taken - sup - exp + sales + cust - refunds);
end $$;

revoke all on function public.bank_add(text, numeric, text, text, date), public.bank_delete(uuid), public.bank_summary() from public, anon;
grant execute on function public.bank_add(text, numeric, text, text, date), public.bank_delete(uuid), public.bank_summary() to authenticated;
