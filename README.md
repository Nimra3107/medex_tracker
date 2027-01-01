
# MedExTracker (Phases 1 to 4)

Next.js 16 + Supabase. So far: login, staff permissions, inventory, expiry and low-stock alerts, POS (FEFO), invoices, returns, invoice settings, suppliers, purchases, customers and credit, prescriptions, refill reminders, expenses, profit and loss, cash closing, reports.

## How to run
1. Create a project on supabase.com.
2. In the SQL Editor, run the files in `supabase/migrations/` one by one in name order. Do not run again the ones you have already run.
3. Copy `.env.example` to `.env.local` and fill in the Project URL, publishable key and secret key.
4. Run `npm install`, then `npm run dev`, and open http://localhost:3000.
5. Create the first account (the admin) with **Create account**.

To turn off email confirmation while testing: Authentication > Sign In / Providers > Email.

## Security
- Every table has Row Level Security; each pharmacy sees only its own data.
- Purchase prices are in a separate table (`batch_costs`) that only the admin can read.
- Keep `SUPABASE_SECRET_KEY` on the server only.
- `npm test` checks the security rules.

## Note
When staff add stock, the purchase price stays empty; the admin fills it in later.


## POS
F2 search, F4 hold, F9 complete. In the print dialog choose a thermal printer (80mm) or PDF. Held bills stay in that browser.

## SaaS / Super admin
1. Create your account from the app (or Supabase > Authentication). Do NOT register a pharmacy.
2. In the SQL Editor, with your email:
   `insert into platform_admins select id from auth.users where email = 'you@example.com';`
3. Log in and `/super` opens. Set the plan prices first.

A new pharmacy gets no free trial: access starts after it buys a plan. To give free days, the super admin enters "Free access (days)" when adding the pharmacy from Super Admin. When the period ends or the pharmacy is suspended, data is not deleted; only access stops.

## Payments and admin approval (Phase 5)
1. Run `supabase/migrations/20261224000000_phase5_payment_review.sql`.
2. Create the platform admin: `node --env-file=.env scripts/create-admin.mjs you@example.com "strong-password"`. Log in at `/login` and you land on `/super`.
3. In `/super` set the plan prices (Monthly, Yearly) and open **Payment methods** to enter your bank / JazzCash / Easypaisa details and tick Active.
4. A pharmacy owner opens `/billing`, picks Monthly or Yearly, pays, and submits the transaction ID. It appears under **Payments to approve** in `/super`. Approve adds the plan period on top of the remaining days. Reject needs a reason, which the pharmacy sees.

## Backup
Supabase Pro, Team and Enterprise plans back up daily on their own. On a free project, back up yourself: `DB_URL=... ./scripts/backup.sh`
The database backup does not include prescription photos (Storage); download those separately.
=======
# medex_tracker
