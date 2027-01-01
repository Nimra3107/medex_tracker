-- No automatic free trial: a new pharmacy starts with access already ended and has to buy a plan.
-- The platform admin can still give free days by adding the pharmacy from the Super Admin page.
alter table public.pharmacies alter column paid_until set default ((now() at time zone 'Asia/Karachi')::date - 1);
