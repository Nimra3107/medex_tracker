-- Phase 5: pharmacies submit a payment (monthly / yearly plan), the platform admin checks it and approves or rejects.
-- Run after phase 4. Existing payment rows stay as they are and count as approved.

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  label text not null unique,
  instructions text not null default '',      -- account number, title, etc. shown to the pharmacy
  is_active boolean not null default false,   -- admin turns a method on after filling in the instructions
  sort_order int not null default 0
);
insert into public.payment_methods (label, sort_order) values ('Bank transfer', 1), ('JazzCash', 2), ('Easypaisa', 3);
alter table public.payment_methods enable row level security;
revoke all on public.payment_methods from anon, authenticated;
grant select on public.payment_methods to authenticated;
grant all on public.payment_methods to service_role;
create policy methods_read on public.payment_methods for select to authenticated using (is_active or public.is_super());

alter table public.subscription_payments
  add column status text not null default 'approved' check (status in ('pending','approved','rejected')),
  add column method text,
  add column transaction_ref text,
  add column note text check (length(note) <= 1000),
  add column review_note text,
  add column reviewed_at timestamptz,
  add column months int,
  alter column paid_until drop not null;      -- filled in when the payment is approved

-- one payment under review per pharmacy, and one transaction ID can only be used once
create unique index subpay_one_pending on public.subscription_payments (pharmacy_id) where status = 'pending';
create unique index subpay_ref on public.subscription_payments (lower(method), lower(transaction_ref))
  where status in ('pending','approved') and transaction_ref is not null;

-- ---------- Pharmacy owner submits a payment ----------
create function public.submit_payment(p_plan uuid, p_method text, p_reference text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid; pl record;
begin
  pid := private.owner_of();
  if pid is null then raise exception 'Only the pharmacy owner can submit a payment'; end if;
  select * into pl from public.plans where id = p_plan and is_active;
  if not found then raise exception 'Plan not found'; end if;
  if pl.price <= 0 then raise exception 'This plan has no price yet. Please contact support'; end if;
  if not exists (select 1 from public.payment_methods where label = p_method and is_active) then raise exception 'Choose a payment method'; end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'Enter the transaction ID'; end if;
  if exists (select 1 from public.subscription_payments where pharmacy_id = pid and status = 'pending') then
    raise exception 'You already have a payment under review';
  end if;
  insert into public.subscription_payments (pharmacy_id, plan_id, amount, reference, status, method, transaction_ref, note, months)
  values (pid, p_plan, pl.price, p_method || ' · ' || trim(p_reference), 'pending', p_method, trim(p_reference), nullif(trim(p_note), ''), pl.months);
exception when unique_violation then
  raise exception 'This transaction ID has already been submitted';
end $$;

-- ---------- Platform admin approves or rejects ----------
create function public.super_review_payment(p_payment uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pay record; until date;
begin
  if not public.is_super() then raise exception 'Only a super admin can do this'; end if;
  select * into pay from public.subscription_payments where id = p_payment and status = 'pending' for update;
  if not found then raise exception 'Payment not found or already reviewed'; end if;
  if p_approve then
    -- remaining days are kept; the plan period is added on top
    update public.pharmacies set paid_until = (greatest(paid_until, private.today()) + make_interval(months => pay.months))::date, plan_id = pay.plan_id
      where id = pay.pharmacy_id returning paid_until into until;
    update public.subscription_payments set status = 'approved', paid_until = until, review_note = nullif(trim(p_note), ''), reviewed_at = now() where id = pay.id;
  else
    if coalesce(trim(p_note), '') = '' then raise exception 'Write the reason for rejecting'; end if;
    update public.subscription_payments set status = 'rejected', review_note = trim(p_note), reviewed_at = now() where id = pay.id;
  end if;
end $$;

create function public.super_save_method(p_id uuid, p_label text, p_instructions text, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_super() then raise exception 'Only a super admin can do this'; end if;
  if p_id is null then
    insert into public.payment_methods (label, instructions, is_active, sort_order)
    values (p_label, p_instructions, p_active, (select coalesce(max(sort_order), 0) + 1 from public.payment_methods));
  else
    update public.payment_methods set label = p_label, instructions = p_instructions, is_active = p_active where id = p_id;
  end if;
end $$;

-- Admin overview now also carries payments to review, recent history and payment methods
create or replace function public.super_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_super() then raise exception 'Only a super admin can do this'; end if;
  return jsonb_build_object(
    'pharmacies', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]') from (
      select ph.id, ph.name, ph.phone, ph.status, ph.paid_until, ph.created_at, p.name as plan, private.live(ph.id) as live,
        (select count(*) from public.profiles where pharmacy_id = ph.id) as users
      from public.pharmacies ph left join public.plans p on p.id = ph.plan_id) t),
    'tickets', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]') from (
      select k.*, ph.name as pharmacy from public.tickets k join public.pharmacies ph on ph.id = k.pharmacy_id where k.status = 'open') t),
    'pending', (select coalesce(jsonb_agg(t order by t.created_at), '[]') from (
      select sp.id, sp.amount, sp.method, sp.transaction_ref, sp.note, sp.months, sp.created_at, ph.name as pharmacy, ph.phone, ph.paid_until as current_until, pl.name as plan
      from public.subscription_payments sp join public.pharmacies ph on ph.id = sp.pharmacy_id join public.plans pl on pl.id = sp.plan_id
      where sp.status = 'pending') t),
    'history', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]') from (
      select sp.id, sp.amount, sp.status, sp.method, sp.transaction_ref, sp.review_note, sp.paid_until, sp.created_at, ph.name as pharmacy, pl.name as plan
      from public.subscription_payments sp join public.pharmacies ph on ph.id = sp.pharmacy_id join public.plans pl on pl.id = sp.plan_id
      where sp.status <> 'pending' order by sp.created_at desc limit 40) t),
    'methods', (select coalesce(jsonb_agg(m order by m.sort_order), '[]') from public.payment_methods m));
end $$;

do $$
declare f text;
begin
  foreach f in array array['submit_payment(uuid,text,text,text)', 'super_review_payment(uuid,boolean,text)', 'super_save_method(uuid,text,text,boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
