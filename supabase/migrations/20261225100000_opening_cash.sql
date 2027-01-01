-- Opening cash: money already in the drawer when the day starts (change, float).
-- expected_cash() stays "cash taken in the day"; the closing adds the opening cash on top.
alter table public.cash_closings add column opening numeric(12,2) not null default 0 check (opening >= 0);

drop function public.close_cash(date, numeric, text);
create function public.close_cash(p_day date, p_counted numeric, p_note text default null, p_opening numeric default 0) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Only an admin can do this'; end if;
  if p_counted is null or p_counted < 0 or coalesce(p_opening, 0) < 0 then raise exception 'The cash amount is wrong'; end if;
  insert into public.cash_closings (pharmacy_id, day, opening, expected, counted, note)
    values (private.pharmacy_id(), p_day, coalesce(p_opening, 0), public.expected_cash(p_day) + coalesce(p_opening, 0), p_counted, p_note)
  on conflict (pharmacy_id, day) do update set opening = excluded.opening, expected = excluded.expected, counted = excluded.counted, note = excluded.note;
end $$;
revoke all on function public.close_cash(date, numeric, text, numeric) from public, anon;
grant execute on function public.close_cash(date, numeric, text, numeric) to authenticated;
