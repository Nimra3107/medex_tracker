-- Platform admin: full payment history with totals, edit, refund (with or without taking the months back) and delete.
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.subscription_payments'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%status%' loop
    execute format('alter table public.subscription_payments drop constraint %I', c);
  end loop;
end $$;
alter table public.subscription_payments add constraint subscription_payments_status_check
  check (status in ('pending', 'approved', 'rejected', 'refunded'));

-- All payments (newest first) with totals. Totals ignore the filters; "filtered_total" follows them.
create function public.super_payments(p_search text default null, p_status text default null, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare res jsonb;
begin
  if not public.is_super() then raise exception 'Only a super admin can do this'; end if;
  select jsonb_build_object(
    'collected', coalesce(sum(amount) filter (where status = 'approved'), 0),
    'this_month', coalesce(sum(amount) filter (where status = 'approved' and date_trunc('month', created_at at time zone 'Asia/Karachi') = date_trunc('month', now() at time zone 'Asia/Karachi')), 0),
    'refunded', coalesce(sum(amount) filter (where status = 'refunded'), 0),
    'approved_count', count(*) filter (where status = 'approved'),
    'pending_count', count(*) filter (where status = 'pending'),
    'pharmacies_paid', count(distinct pharmacy_id) filter (where status = 'approved')
  ) into res from public.subscription_payments;
  return res || jsonb_build_object(
    'filtered_total', coalesce((select sum(sp.amount) from public.subscription_payments sp join public.pharmacies ph on ph.id = sp.pharmacy_id
      where sp.status = 'approved' and (p_status is null or p_status = '' or sp.status = p_status)
        and (coalesce(p_search, '') = '' or ph.name ilike '%' || p_search || '%' or sp.transaction_ref ilike '%' || p_search || '%' or ph.phone ilike '%' || p_search || '%')
        and (p_from is null or (sp.created_at at time zone 'Asia/Karachi')::date >= p_from) and (p_to is null or (sp.created_at at time zone 'Asia/Karachi')::date <= p_to)), 0),
    'rows', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]') from (
      select sp.id, sp.pharmacy_id, ph.name as pharmacy, ph.phone, pl.name as plan, sp.amount, sp.status, sp.method, sp.transaction_ref, sp.note, sp.review_note,
             coalesce(sp.months, pl.months) as months, sp.paid_until, sp.created_at
      from public.subscription_payments sp join public.pharmacies ph on ph.id = sp.pharmacy_id join public.plans pl on pl.id = sp.plan_id
      where (p_status is null or p_status = '' or sp.status = p_status)
        and (coalesce(p_search, '') = '' or ph.name ilike '%' || p_search || '%' or sp.transaction_ref ilike '%' || p_search || '%' or ph.phone ilike '%' || p_search || '%')
        and (p_from is null or (sp.created_at at time zone 'Asia/Karachi')::date >= p_from) and (p_to is null or (sp.created_at at time zone 'Asia/Karachi')::date <= p_to)
      order by sp.created_at desc limit 500) t));
end $$;

-- Fix a typo or a wrong amount. Access dates do not change.
create function public.super_update_payment(p_id uuid, p_amount numeric, p_method text, p_ref text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_super() then raise exception 'Only a super admin can do this'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'The amount is wrong'; end if;
  update public.subscription_payments set amount = p_amount, method = nullif(trim(p_method), ''), transaction_ref = nullif(trim(p_ref), ''),
    reference = coalesce(nullif(trim(p_method), '') || ' · ' || nullif(trim(p_ref), ''), nullif(trim(p_ref), ''), reference), note = nullif(trim(p_note), '')
    where id = p_id;
  if not found then raise exception 'Payment not found'; end if;
end $$;

-- Money given back or the customer left. The payment stays in the history as "refunded" and leaves the collected total.
-- p_take_back also removes the months it had added to the pharmacy's access.
create function public.super_refund_payment(p_id uuid, p_take_back boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pay record; m int;
begin
  if not public.is_super() then raise exception 'Only a super admin can do this'; end if;
  select sp.*, pl.months as plan_months into pay from public.subscription_payments sp join public.plans pl on pl.id = sp.plan_id where sp.id = p_id for update of sp;
  if not found then raise exception 'Payment not found'; end if;
  if pay.status <> 'approved' then raise exception 'Only an approved payment can be refunded'; end if;
  m := coalesce(pay.months, pay.plan_months);
  update public.subscription_payments set status = 'refunded', review_note = nullif(trim(p_note), ''), reviewed_at = now() where id = p_id;
  if p_take_back then
    update public.pharmacies set paid_until = (paid_until - make_interval(months => m))::date where id = pay.pharmacy_id;
  end if;
end $$;

create function public.super_delete_payment(p_id uuid, p_take_back boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare pay record; m int;
begin
  if not public.is_super() then raise exception 'Only a super admin can do this'; end if;
  select sp.*, pl.months as plan_months into pay from public.subscription_payments sp join public.plans pl on pl.id = sp.plan_id where sp.id = p_id for update of sp;
  if not found then raise exception 'Payment not found'; end if;
  if p_take_back and pay.status = 'approved' then
    m := coalesce(pay.months, pay.plan_months);
    update public.pharmacies set paid_until = (paid_until - make_interval(months => m))::date where id = pay.pharmacy_id;
  end if;
  delete from public.subscription_payments where id = p_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array['super_payments(text,text,date,date)', 'super_update_payment(uuid,numeric,text,text,text)', 'super_refund_payment(uuid,boolean,text)', 'super_delete_payment(uuid,boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
