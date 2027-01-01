// Runs the migration on an in-memory Postgres and checks who can see and do what
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const db = new PGlite()
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public bool, file_size_limit int, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(n text) returns text[] language sql as $$ select (string_to_array(n, '/'))[1:array_length(string_to_array(n, '/'),1)-1] $$;
  grant usage on schema storage to authenticated;
  grant select, insert on storage.objects to authenticated;
`)
const dir = new URL('../supabase/migrations/', import.meta.url)
for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'))
// a new pharmacy starts with access already ended (no free trial); the tests below need live pharmacies
const [{ column_default: dflt }] = (await db.query(`select column_default from information_schema.columns where table_name = 'pharmacies' and column_name = 'paid_until'`)).rows
assert.match(dflt, /- 1/, 'new pharmacies must start expired')
await db.exec(`alter table public.pharmacies alter column paid_until set default ((now() at time zone 'Asia/Karachi')::date + 14)`)

const [admin, staff, other] = [1, 2, 3].map(n => `00000000-0000-0000-0000-00000000000${n}`)
await db.exec(`insert into auth.users values ('${admin}'),('${staff}'),('${other}')`)
const as = async uid => { await db.exec(`reset role; select set_config('test.uid','${uid}',false); set role authenticated`) }
const q = async (sql, p) => (await db.query(sql, p)).rows
let passed = 0
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name) }

await as(admin)
const [{ create_pharmacy: pid }] = await q(`select create_pharmacy('A Pharmacy','Admin')`)
await db.exec(`reset role; insert into profiles (id,pharmacy_id,full_name,role) values ('${staff}','${pid}','Staff','staff')`)
await as(admin)
const [{ id: med }] = await q(`insert into medicines (name, low_stock_limit) values ('Panadol', 10) returning id`)
await q(`select add_batch($1,'B1', current_date + 30, 5, 3.5, 2)`, [med])

await as(staff)
await check('staff adds stock without a cost', () => q(`select add_batch($1,'B2', current_date + 400, 100, 3.5)`, [med]))
await check('staff cannot read purchase price', async () => assert.equal((await q('select * from batch_costs')).length, 0))
await check('staff cannot write purchase price', () => assert.rejects(q(`select add_batch($1,'B3', current_date + 400, 1, 3, 1)`, [med])))
await check('staff cannot edit price without tick', async () => { await q('update batches set sale_price = 1'); assert.equal((await q('select * from batches where sale_price = 1')).length, 0) })
await check('staff cannot delete without tick', async () => { await q('delete from batches'); assert.equal((await q('select * from batches')).length, 2) })
await check('staff cannot give themselves permissions', async () => {
  await q(`update profiles set permissions = '{delete}'`)
  assert.ok(!(await q('select permissions from profiles'))[0].permissions.includes('delete'))
})
await check('staff cannot make themselves admin', () => assert.rejects(q(`update profiles set role = 'admin'`)))

await as(admin)
await check('admin ticks price_edit for staff', () => q(`update profiles set permissions = permissions || '{price_edit}' where id = $1`, [staff]))
await as(staff)
await check('tick takes effect', async () => { await q('update batches set sale_price = 4'); assert.equal((await q('select * from batches where sale_price = 4')).length, 2) })

await as(other)
await q(`select create_pharmacy('B Pharmacy','Other')`)
await check('another pharmacy sees nothing of the first', async () => {
  for (const t of ['medicines','batches','batch_costs','medicine_stock','expiring_batches','low_stock']) assert.equal((await q(`select * from ${t}`)).length, 0, t)
  assert.equal((await q('select * from profiles')).length, 1)
})
await check('another pharmacy cannot add stock to this medicine', () => assert.rejects(q(`select add_batch($1,'X', current_date + 10, 1, 1)`, [med])))

await as(admin)
await check('expiry and stock views', async () => {
  assert.equal((await q('select * from expiring_batches')).length, 1)
  assert.equal((await q('select stock from medicine_stock'))[0].stock, 105)
})
await q('update profiles set is_active = false where id = $1', [staff])
await as(staff)
await check('blocked staff sees no data', async () => assert.equal((await q('select * from medicines')).length, 0))

// ---- Phase 2: sales and returns ----
await as(admin)
await q('update profiles set is_active = true, permissions = $1 where id = $2', ['{sale}', staff])
const [{ id: m2 }] = await q(`insert into medicines (name) values ('Brufen') returning id`)
await q(`select add_batch($1,'LATE', current_date + 500, 50, 10, 6)`, [m2])
await q(`select add_batch($1,'SOON', current_date + 60, 4, 8, 5)`, [m2])
await q(`select add_batch($1,'OLD', current_date - 1, 99, 1, 1)`, [m2])
const uuid = n => `10000000-0000-0000-0000-00000000000${n}`
const sell = (n, qty, total, discount = 0, id = m2) =>
  q(`select create_sale($1,$2,'cash',$3,$4) as id`, [uuid(n), JSON.stringify([{ medicine_id: id, qty }]), total, discount])
const stock = async () => Object.fromEntries((await q('select batch_no, quantity from batches where medicine_id = $1', [m2])).map(b => [b.batch_no, b.quantity]))

await as(staff)
await check('discount needs the tick', () => assert.rejects(sell(1, 1, 7, 1), /Discount/))
await check('expired stock is never sold', () => assert.rejects(sell(1, 55, 0), /Stock kam/))
await check('wrong total is rejected and nothing changes', async () => {
  await assert.rejects(sell(1, 6, 1), /badal/)
  assert.deepEqual(await stock(), { LATE: 50, SOON: 4, OLD: 99 })
})
let sale
await check('FEFO: earliest expiry goes first', async () => {
  sale = (await sell(1, 6, 52))[0].id   // 4 x 8 + 2 x 10
  assert.deepEqual(await stock(), { LATE: 48, SOON: 0, OLD: 99 })
})
await check('same request twice makes one bill', async () => {
  assert.equal((await sell(1, 6, 52))[0].id, sale)
  assert.equal((await q('select * from sales')).length, 1)
})
await check('staff cannot see sale costs', async () => assert.equal((await q('select * from sale_item_costs')).length, 0))
await check('staff cannot edit sales directly', () => assert.rejects(q('update sales set total = 0')))
const items = await q('select * from sale_items where sale_id = $1 order by unit_price', [sale])
await check('return needs the tick', () => assert.rejects(q('select return_item($1,1)', [items[0].id]), /Return ki ijazat/))

await as(admin)
await check('cost is saved for profit', async () => assert.equal((await q('select * from sale_item_costs')).length, 2))
await check('return restocks and refunds', async () => {
  assert.equal(Number((await q('select return_item($1,1) as r', [items[0].id]))[0].r), 8)
  assert.equal((await stock()).SOON, 1)
})
await check('cannot return more than sold', () => assert.rejects(q('select return_item($1,4)', [items[0].id])))
await check('full return with discount refunds exactly the total', async () => {
  const id = (await sell(2, 3, 24, 4))[0].id   // 1 x 8 + 2 x 10 - 4
  let sum = 0
  for (const it of await q('select * from sale_items where sale_id = $1', [id]))
    for (let i = 0; i < it.quantity; i++) sum += Math.round(Number((await q('select return_item($1,1) as r', [it.id]))[0].r) * 100)
  assert.equal(sum, 2400)
})
await check('a sold batch cannot be deleted', () => assert.rejects(q(`delete from batches where batch_no = 'LATE'`), /foreign key/))
await check('today totals', async () => assert.equal((await q('select bills from today_sales'))[0].bills, 2))
await as(other)
await check('another pharmacy cannot see or sell', async () => {
  for (const t of ['sales','sale_items','returns','sale_item_costs']) assert.equal((await q(`select * from ${t}`)).length, 0, t)
  await assert.rejects(sell(3, 1, 8), /Stock kam/)
  await assert.rejects(q('select return_item($1,1)', [items[0].id]), /nahi mila/)
})

// ---- Phase 3 ----
await as(other)
const [{ d: today }] = await q(`select (now() at time zone 'Asia/Karachi')::date::text as d`)
const pl = async () => (await q('select profit_loss($1,$1) as p', [today]))[0].p
const [{ id: sup }] = await q(`insert into suppliers (name) values ('Distributor') returning id`)
const [{ id: m3 }] = await q(`insert into medicines (name, company) values ('Disprin','Bayer') returning id`)
await q(`select create_purchase($1,'INV-1',$2,300,'cash')`, [sup, JSON.stringify([{ medicine_id: m3, batch_no: 'P1', expiry_date: '2030-01-01', quantity: 100, bonus: 25, price: 5, discount: 0, sale_price: 8 }])])
const balance = async () => Number((await q('select balance from supplier_balances'))[0].balance)
await check('purchase adds stock, bonus lowers cost, supplier udhaar', async () => {
  assert.equal((await q('select quantity from batches'))[0].quantity, 125)
  assert.equal(Number((await q('select purchase_price from batch_costs'))[0].purchase_price), 4)
  assert.equal(await balance(), 200)
})
await check('supplier return lowers stock and udhaar', async () => {
  const [{ id }] = await q('select id from purchase_items')
  await q('select return_to_supplier($1,5)', [id]); assert.equal(await balance(), 180)
})
const [{ id: cust }] = await q(`insert into customers (name, phone) values ('Ali','03001234567') returning id`)
const credit = (n, c) => q(`select create_sale($1,$2,'credit',80,0,null,null,$3) as id`, [uuid(n), JSON.stringify([{ medicine_id: m3, qty: 10 }]), c])
await check('udhaar needs a customer', () => assert.rejects(credit(4, null), /customer/i))
await credit(5, cust)
const owed = async () => Number((await q('select balance from customer_balances'))[0].balance)
await check('udhaar balance and payment', async () => {
  assert.equal(await owed(), 80)
  await assert.rejects(q(`select receive_payment($1,81,'cash')`, [cust]))
  await q(`select receive_payment($1,30,'cash')`, [cust]); assert.equal(await owed(), 50)
})
await q(`insert into expenses (category, amount) values ('Bijli', 10)`)
const [{ id: bid }] = await q('select id from batches')
await q(`select write_off($1,3,'Toot gayi')`, [bid])
await check('profit = sales - cost - expenses - stock loss', async () => {
  const p = await pl()   // 80 - 40 - 10 - 12
  assert.equal(Number(p.profit), 18); assert.equal(Number(p.units_without_cost), 0)
})
await check('cash closing', async () => assert.equal(Number((await q('select expected_cash($1) as c', [today]))[0].c), 30 - 10 - 300))
await check('reports run', async () => { for (const t of ['sales','items','company','staff','expenses','stock','expiry','purchases']) await q('select report($1,$2,$2)', [t, today]) })
await check('admin cannot change stock quantity directly', () => assert.rejects(q('update batches set quantity = 999')))

await as(admin)
await q(`update profiles set permissions = '{sale,expense_add,reports}' where id = $1`, [staff])
await as(staff)
await check('staff cannot reach profit, purchases or supplier data', async () => {
  await assert.rejects(pl(), /Sirf admin/)
  await assert.rejects(q(`select report('purchases',$1,$1)`, [today]), /Sirf admin/)
  await assert.rejects(q(`insert into suppliers (name) values ('x')`))
  for (const t of ['suppliers','purchases','purchase_items','supplier_entries','write_offs','cash_closings']) assert.equal((await q(`select * from ${t}`)).length, 0, t)
})
await check('staff sees only own expenses', async () => {
  await q(`insert into expenses (category, amount) values ('Chai', 5)`)
  assert.equal((await q('select * from expenses')).length, 1)
})
await check('another pharmacy customers are hidden', async () => {
  assert.equal((await q('select * from customer_balances')).length, 0)
  await assert.rejects(q(`select receive_payment($1,1,'cash')`, [cust]), /nahi mila/)
})
await check('prescription files stay inside own pharmacy folder', () => assert.rejects(q(`insert into storage.objects values ('prescriptions','other-pharmacy/x.jpg')`)))

// ---- Phase 4 ----
const boss = '00000000-0000-0000-0000-000000000009'
await db.exec(`reset role; insert into auth.users values ('${boss}'); insert into platform_admins values ('${boss}')`)
await as(admin)
await check('pharmacy owner cannot use super admin functions or extend own plan', async () => {
  await assert.rejects(q('select super_overview()'), /super admin/)
  await assert.rejects(q(`update pharmacies set paid_until = '2099-01-01'`))
  await assert.rejects(q(`select super_set_status($1,'active')`, [pid]), /super admin/)
  await assert.rejects(q(`insert into platform_admins values ('${admin}')`))
})
await as(boss)
await check('super admin sees accounts but no business data', async () => {
  assert.equal((await q('select super_overview() as o'))[0].o.pharmacies.length, 2)
  for (const t of ['medicines','sales','customers','expenses']) assert.equal((await q(`select * from ${t}`)).length, 0, t)
})
await q(`select super_set_status($1,'suspended')`, [pid])
await as(admin)
await check('suspended pharmacy is locked out but can ask for support', async () => {
  for (const t of ['medicines','sales','batch_costs','customer_balances']) assert.equal((await q(`select * from ${t}`)).length, 0, t)
  await assert.rejects(sell(6, 1, 10), /ijazat/)
  await assert.rejects(pl())
  await assert.rejects(q(`select close_cash(current_date, 1)`))
  assert.equal((await q('select my_subscription() as s'))[0].s.live, false)
  await q(`insert into tickets (pharmacy_id, subject, message) values ($1,'Payment','Bhej di')`, [pid])
})
await as(boss)
await q(`select super_set_status($1,'active')`, [pid])
await db.exec(`reset role; update pharmacies set paid_until = current_date - 2 where id = '${pid}'`)
await as(admin)
await check('expired pharmacy is locked out', async () => assert.equal((await q('select * from medicines')).length, 0))
await as(boss)
const [{ id: plan }] = await q(`select id from plans where name = 'Monthly'`)
await check('payment reactivates', async () => {
  await q('select super_record_payment($1,$2,1000)', [pid, plan])
  await as(admin)
  assert.ok((await q('select * from medicines')).length > 0)
  assert.equal((await q('select * from subscription_payments')).length, 1)
})
await as(boss)
await q(`select super_save_plan($1,'Monthly',1000,1,0,true)`, [plan])
await as(admin)
await q('update profiles set is_active = false where id = $1', [staff])
await check('plan staff limit applies', () => assert.rejects(q('update profiles set is_active = true where id = $1', [staff]), /limit/))
await as(boss)
await q(`select super_save_plan($1,'Monthly',1000,1,null,true)`, [plan])
await as(admin)
await q('update profiles set is_active = true where id = $1', [staff])
await as(staff)
await check('staff cannot read billing or tickets', async () => {
  assert.equal((await q('select * from tickets')).length, 0)
  assert.equal((await q('select * from subscription_payments')).length, 0)
})

// ---- Phase 5: payment submit and admin review ----
await as(boss)
const [{ id: jazz }] = await q(`select id from payment_methods where label = 'JazzCash'`)
await q(`select super_save_method($1, 'JazzCash', 'Title: Test', true)`, [jazz])
await db.exec(`reset role; update pharmacies set paid_until = current_date + 3 where id = '${pid}'`)
await as(staff)
await check('staff cannot submit a payment', () => assert.rejects(q(`select submit_payment($1,'JazzCash','T1')`, [plan]), /owner/))
await as(admin)
await check('owner submits a payment; one pending at a time; transaction ID is unique', async () => {
  await assert.rejects(q(`select submit_payment($1,'Cash','T1')`, [plan]), /payment method/)
  await assert.rejects(q(`select submit_payment($1,'JazzCash','  ')`, [plan]), /transaction ID/)
  await q(`select submit_payment($1,'JazzCash','TX-100','from Ali')`, [plan])
  await assert.rejects(q(`select submit_payment($1,'JazzCash','TX-101')`, [plan]), /under review/)
  const [p] = await q(`select status, amount, months from subscription_payments where status = 'pending'`)
  assert.equal(p.months, 1)
})
await check('pending payment does not extend access and owner cannot approve it', async () => {
  assert.equal((await q('select my_subscription() as s'))[0].s.days_left, 3)
  const [{ id }] = await q(`select id from subscription_payments where status = 'pending'`)
  await assert.rejects(q(`select super_review_payment($1,true)`, [id]), /super admin/)
  await assert.rejects(q(`update subscription_payments set status = 'approved'`))
})
await as(boss)
await check('admin rejects with a reason, owner can submit again; approve adds the period', async () => {
  const pend = (await q('select super_overview() as o'))[0].o.pending
  assert.equal(pend.length, 1); assert.equal(pend[0].transaction_ref, 'TX-100')
  await assert.rejects(q(`select super_review_payment($1,false)`, [pend[0].id]), /reason/)
  await q(`select super_review_payment($1,false,'Amount not received')`, [pend[0].id])
  await as(admin)
  await q(`select submit_payment($1,'JazzCash','TX-102')`, [plan])
  await as(boss)
  const [{ id }] = (await q('select super_overview() as o'))[0].o.pending
  await q(`select super_review_payment($1,true,'ok')`, [id])
  await as(admin)
  assert.ok((await q('select my_subscription() as s'))[0].s.days_left >= 3 + 28)
  assert.deepEqual((await q(`select status from subscription_payments`)).map(r => r.status).sort(), ['approved', 'approved', 'rejected'])
})
console.log(`${passed} checks passed`)

// ---- Purchase permission for staff ----
await as(admin)
const [{ id: psup }] = await q(`insert into suppliers (name) values ('Staff Supplier') returning id`)
await q('update profiles set is_active = true, permissions = $1 where id = $2', ['{sale}', staff])
const purchaseItems = JSON.stringify([{ medicine_id: med, batch_no: 'SP1', expiry_date: '2030-01-01', quantity: 10, bonus: 0, price: 2, discount: 0, sale_price: 3 }])
await as(staff)
await check('staff without the purchase tick cannot add a purchase', () => assert.rejects(q(`select create_purchase($1,'S-1',$2,0,'cash')`, [psup, purchaseItems]), /permission/))
await as(admin)
await q(`update profiles set permissions = permissions || '{purchase}' where id = $1`, [staff])
await as(staff)
await check('staff with the purchase tick sees suppliers and can add a purchase', async () => {
  assert.ok((await q('select * from suppliers where id = $1', [psup])).length === 1)
  await q(`select create_purchase($1,'S-2',$2,0,'cash')`, [psup, purchaseItems])
})
await check('staff with purchase tick still cannot read purchase prices or the ledger', async () => {
  assert.equal((await q('select * from batch_costs')).length, 0)
  assert.equal((await q('select * from purchases')).length, 0)
})
console.log(`${passed} checks passed (incl. purchase permission)`)

// ---- Opening cash ----
await as(admin)
await check('closing adds the opening cash to the expected cash', async () => {
  await q(`select close_cash($1, 120, null, 50)`, [today])
  const r = (await q('select * from cash_closings where day = $1', [today]))[0]
  assert.equal(Number(r.opening), 50)
  assert.equal(Number(r.expected), Number((await q('select expected_cash($1) as c', [today]))[0].c) + 50)
})

// ---- Bank / funds ----
await as(admin)
await check('bank balance: funds in, supplier bank payment out', async () => {
  const base = Number((await q('select bank_summary() as s'))[0].s.balance)
  await q(`select bank_add('deposit', 1000, 'Own money')`); await q(`select bank_add('card_sale', 200, 'x')`)
  await q(`select pay_supplier($1, 100, 'bank')`, [psup])
  assert.equal(Number((await q('select bank_summary() as s'))[0].s.balance), base + 1100)
  await assert.rejects(q(`select bank_add('deposit', 0, 'x')`))
})
await as(staff)
await check('staff cannot see or change the bank', async () => {
  assert.equal((await q('select * from bank_entries')).length, 0)
  await assert.rejects(q(`select bank_add('deposit', 5, 'x')`))
  await assert.rejects(q('select bank_summary()'))
})

// ---- Super admin payment history ----
await as(boss)
await check('payment history: totals, edit, refund with take-back, delete', async () => {
  const before = (await q('select super_payments() as p'))[0].p
  assert.ok(Number(before.collected) > 0 && before.rows.length >= 2)
  const ap = before.rows.find(r => r.status === 'approved')
  await q(`select super_update_payment($1, 777, 'Bank', 'TX-FIX', 'fixed')`, [ap.id])
  const after = (await q('select super_payments() as p'))[0].p
  assert.equal(Number(after.collected), Number(before.collected) - Number(ap.amount) + 777)
  const until = async () => { await db.exec('reset role'); const r = (await q('select paid_until::text as p from pharmacies where id = $1', [ap.pharmacy_id]))[0].p; await as(boss); return r }
  const pu0 = await until()
  await q(`select super_refund_payment($1, true, 'left')`, [ap.id])
  const pu1 = await until()
  assert.ok(pu1 < pu0)
  const r2 = (await q('select super_payments() as p'))[0].p
  assert.equal(Number(r2.collected), Number(after.collected) - 777); assert.equal(Number(r2.refunded), 777)
  await assert.rejects(q(`select super_refund_payment($1, false)`, [ap.id]), /approved/)
  await q(`select super_delete_payment($1)`, [ap.id])
  assert.ok(!(await q('select super_payments() as p'))[0].p.rows.some(r => r.id === ap.id))
})
await as(admin)
await check('a pharmacy cannot use the payment history functions', async () => {
  await assert.rejects(q('select super_payments()'), /super admin/)
  await assert.rejects(q(`select super_delete_payment($1)`, [uuid(9)]), /super admin/)
})

// ---- Optional prices ----
await as(admin)
const [{ id: m9 }] = await q(`insert into medicines (name) values ('Bulk Syrup') returning id`)
const uu = n => `20000000-0000-0000-0000-00000000000${n}`
const sale9 = (n, item, total) => q(`select create_sale($1,$2,'cash',$3) as id`, [uu(n), JSON.stringify([{ medicine_id: m9, qty: 2, ...item }]), total])
await check('stock without prices: batch has no sale price and no cost', async () => {
  await q(`select add_batch($1,'NP1', current_date + 300, 10, null, null)`, [m9])
  assert.equal((await q('select sale_price from batches where batch_no = $1', ['NP1']))[0].sale_price, null)
  assert.equal((await q(`select * from batch_costs c join batches b on b.id = c.batch_id where b.batch_no = 'NP1'`)).length, 0)
})
await check('selling without a price is refused', () => assert.rejects(sale9(1, {}, 0), /Enter the price/))
await check('price typed at the counter is used and can be saved on the batch', async () => {
  await sale9(2, { price: 12.5 }, 25)
  assert.equal((await q('select sale_price from batches where batch_no = $1', ['NP1']))[0].sale_price, null)
  await sale9(3, { price: 12.5, save_price: true }, 25)
  assert.equal(Number((await q('select sale_price from batches where batch_no = $1', ['NP1']))[0].sale_price), 12.5)
  await sale9(4, {}, 25)   // now the batch price is used
})
await check('purchase without prices adds stock but no cost or supplier bill', async () => {
  const [{ id: s9 }] = await q(`insert into suppliers (name) values ('Bulk Supplier') returning id`)
  await q(`select create_purchase($1,'B-1',$2,0,'cash')`, [s9, JSON.stringify([{ medicine_id: m9, batch_no: 'NP2', expiry_date: '2030-01-01', quantity: 20, bonus: 0, price: null, discount: 0, sale_price: null }])])
  assert.equal((await q(`select quantity from batches where batch_no = 'NP2'`))[0].quantity, 20)
  assert.equal(Number((await q('select total from purchases order by created_at desc limit 1'))[0].total), 0)
})
await check('"Medicine purchase" expenses are shown apart and not taken from profit', async () => {
  const day = (await q(`select (now() at time zone 'Asia/Karachi')::date::text as d`))[0].d
  const before = (await q('select profit_loss($1,$1) as p', [day]))[0].p
  await q(`insert into expenses (category, amount, method) values ('Medicine purchase', 5000, 'cash')`)
  await q(`insert into expenses (category, amount, method) values ('Rent', 100, 'cash')`)
  const after = (await q('select profit_loss($1,$1) as p', [day]))[0].p
  assert.equal(Number(after.purchases), 5000)
  assert.equal(Number(after.expenses), Number(before.expenses) + 100)
  assert.equal(Number(after.profit), Number(before.profit) - 100)
})


// ---------- customer reminders ----------
await as(admin)
await q(`update profiles set permissions = '{sale}' where id = $1`, [staff])
const remDay = (await q(`select (now() at time zone 'Asia/Karachi')::date::text as d`))[0].d
const rem = (med, off, phone = '0300 1234567') => q(`insert into reminders (customer_name, phone, medicine, remind_on) values ('Ali', $2, $1, (now() at time zone 'Asia/Karachi')::date + $3::int)`, [med, phone, off])
await check('a customer can have several medicines on the same and on different dates', async () => {
  await rem('Panadol', 2); await rem('Brufen', 2); await rem('Insulin', 30)
  assert.equal((await q(`select * from reminders where customer_name = 'Ali'`)).length, 3)
  assert.equal((await q(`select * from reminders where status = 'pending' and remind_on <= (now() at time zone 'Asia/Karachi')::date + 2`)).length, 2)
})
await check('a reminder needs a real phone number and a medicine', async () => {
  await assert.rejects(rem('Panadol', 1, '123'))
  await assert.rejects(q(`insert into reminders (customer_name, phone, medicine, remind_on) values ('Ali','03001234567','  ', current_date)`))
})
await as(staff)
await check('staff with the sale permission can see and finish reminders, not change who they are for', async () => {
  assert.equal((await q('select * from reminders')).length, 3)
  await q(`update reminders set status = 'done', done_at = now() where medicine = 'Panadol'`)
  assert.equal((await q(`select * from reminders where status = 'done'`)).length, 1)
  await assert.rejects(q(`update reminders set customer_name = 'X'`))
})
await as(admin)
await q(`update profiles set permissions = '{alerts_view}' where id = $1`, [staff])
await as(staff)
await check('staff without the sale permission sees no reminders', async () => assert.equal((await q('select * from reminders')).length, 0))
await as(other)
await check('another pharmacy cannot see or change reminders', async () => {
  assert.equal((await q('select * from reminders')).length, 0)
  await q(`update reminders set status = 'done'`); await q('delete from reminders')
})
await as(admin)
await check('admin can delete a reminder', async () => { await q(`delete from reminders where medicine = 'Insulin'`); assert.equal((await q('select * from reminders')).length, 2) })
