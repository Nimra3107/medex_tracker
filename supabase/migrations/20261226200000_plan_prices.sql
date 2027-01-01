-- Starting prices: Monthly Rs 4,000 and Yearly Rs 48,000. Only plans still at price 0 are set; prices you changed are kept.
update public.plans set price = 4000 where months = 1 and price = 0;
update public.plans set price = 48000 where months = 12 and price = 0;
