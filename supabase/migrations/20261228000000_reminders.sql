-- Customer medicine reminders: customer name + WhatsApp number + one medicine + the date to remind.
-- One row per medicine, so a customer can have several medicines on the same date or on different dates.
-- Anyone who can make sales (or the admin) can add, see, finish and delete reminders of their own pharmacy.
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null default private.pharmacy_id() references public.pharmacies(id) on delete cascade,
  customer_name text not null check (length(trim(customer_name)) > 0),
  phone text not null check (length(regexp_replace(phone, '\D', '', 'g')) >= 10),
  medicine text not null check (length(trim(medicine)) > 0),
  remind_on date not null,
  note text,
  status text not null default 'pending' check (status in ('pending', 'done')),
  sale_id uuid references public.sales(id) on delete set null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index on public.reminders (pharmacy_id, status, remind_on);
alter table public.reminders enable row level security;
revoke all on public.reminders from anon, authenticated;
grant select, insert, update, delete on public.reminders to authenticated;
grant all on public.reminders to service_role;

create policy rem_read on public.reminders for select to authenticated
  using (pharmacy_id = private.pharmacy_id() and private.can('sale'));
create policy rem_add on public.reminders for insert to authenticated
  with check (pharmacy_id = private.pharmacy_id() and private.can('sale'));
create policy rem_edit on public.reminders for update to authenticated
  using (pharmacy_id = private.pharmacy_id() and private.can('sale'))
  with check (pharmacy_id = private.pharmacy_id());
create policy rem_delete on public.reminders for delete to authenticated
  using (pharmacy_id = private.pharmacy_id() and private.can('sale'));

-- staff cannot change who the reminder is for after it is saved, only its date, note and status
revoke update on public.reminders from authenticated;
grant update (remind_on, note, status, done_at) on public.reminders to authenticated;
