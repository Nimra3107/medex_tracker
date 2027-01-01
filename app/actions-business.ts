'use server'
import { en } from '@/lib/messages'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { day, todayPK } from '@/lib/format'
import { BANK_KINDS } from '@/lib/bank'

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const num = (f: FormData, k: string) => Number(text(f, k) || 0)
const fail = (path: string, msg: string): never => redirect(`${path}?error=${encodeURIComponent(en(msg))}`)
const done = (path: string, error: { message: string } | null) => {
  if (error) fail(path, error.message)
  revalidatePath(path)
}

// Permissions are checked in the database (RLS and functions)
export async function addSupplier(f: FormData) {
  const { supabase } = await requireUser()
  done('/suppliers', (await supabase.from('suppliers').insert({ name: text(f, 'name'), phone: text(f, 'phone') || null })).error)
}

export async function paySupplier(f: FormData) {
  const { supabase } = await requireUser()
  const id = text(f, 'supplier_id')
  done(`/suppliers/${id}`, (await supabase.rpc('pay_supplier', { p_supplier: id, p_amount: num(f, 'amount'), p_method: text(f, 'method'), p_note: text(f, 'note') || null })).error)
}

export async function returnToSupplier(f: FormData) {
  const { supabase } = await requireUser()
  done(`/suppliers/${text(f, 'supplier_id')}`, (await supabase.rpc('return_to_supplier', { p_purchase_item: text(f, 'item_id'), p_qty: num(f, 'qty') })).error)
}

export async function createPurchase(input: {
  supplier: string; billNo: string; paid: number; method: string
  items: { medicine_id: string; batch_no: string; expiry_date: string; quantity: number; bonus: number; price: number | null; discount: number; sale_price: number | null }[]
}) {
  const { supabase } = await requireUser()
  const { error } = await supabase.rpc('create_purchase', { p_supplier: input.supplier, p_bill_no: input.billNo, p_items: input.items, p_paid: input.paid, p_method: input.method })
  return { error: error ? en(error.message) : null }
}

export async function writeOff(f: FormData) {
  const { supabase } = await requireUser()
  done(`/inventory/${text(f, 'medicine_id')}`, (await supabase.rpc('write_off', { p_batch: text(f, 'id'), p_qty: num(f, 'qty'), p_reason: text(f, 'reason') })).error)
}

export async function addCustomer(f: FormData) {
  const { supabase } = await requireUser()
  done('/customers', (await supabase.from('customers').insert({ name: text(f, 'name'), phone: text(f, 'phone') || null })).error)
}

export async function saveRefill(f: FormData) {
  const { supabase } = await requireUser()
  const id = text(f, 'customer_id')
  done(`/customers/${id}`, (await supabase.from('customers').update({ refill_date: text(f, 'refill_date') || null, refill_note: text(f, 'refill_note') || null }).eq('id', id)).error)
}

export async function refillDone(f: FormData) {
  const { supabase } = await requireUser()
  const next = new Date(`${todayPK()}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 30)
  done('/customers', (await supabase.from('customers').update({ refill_date: next.toISOString().slice(0, 10) }).eq('id', text(f, 'customer_id'))).error)
}

export async function receivePayment(f: FormData) {
  const { supabase } = await requireUser()
  const id = text(f, 'customer_id')
  done(`/customers/${id}`, (await supabase.rpc('receive_payment', { p_customer: id, p_amount: num(f, 'amount'), p_method: text(f, 'method') })).error)
}

export async function addPrescription(f: FormData) {
  const { supabase, profile } = await requireUser()
  const id = text(f, 'customer_id')
  const path = `/customers/${id}`
  const photo = f.get('photo')
  let photoPath: string | null = null
  if (photo instanceof File && photo.size > 0) {
    const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[photo.type]
    if (!ext || photo.size > 4 * 1024 * 1024) fail(path, 'Photo must be JPG, PNG or WEBP and under 4 MB')
    photoPath = `${profile.pharmacy_id}/${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage.from('prescriptions').upload(photoPath, photo, { contentType: photo.type })
    if (error) fail(path, error.message)
  }
  done(path, (await supabase.from('prescriptions').insert({ customer_id: id, doctor_name: text(f, 'doctor_name') || null, photo_path: photoPath })).error)
}

export async function addExpense(f: FormData) {
  const { supabase } = await requireUser()
  done('/expenses', (await supabase.from('expenses').insert({
    category: text(f, 'category'), amount: num(f, 'amount'), method: text(f, 'method'), spent_on: day(text(f, 'spent_on'), todayPK()), note: text(f, 'note') || null,
  })).error)
}

export async function deleteExpense(f: FormData) {
  const { supabase } = await requireUser()
  done('/expenses', (await supabase.from('expenses').delete().eq('id', text(f, 'id'))).error)
}

export async function closeCash(f: FormData) {
  const { supabase } = await requireUser()
  done('/profit', (await supabase.rpc('close_cash', { p_day: day(text(f, 'day'), todayPK()), p_counted: num(f, 'counted'), p_opening: num(f, 'opening'), p_note: text(f, 'note') || null })).error)
}

export async function addBankEntry(f: FormData) {
  const { supabase } = await requireUser()
  const kind = text(f, 'kind')
  const { error } = await supabase.rpc('bank_add', { p_kind: kind, p_amount: num(f, 'amount'), p_source: text(f, 'source') || BANK_KINDS.find(k => k.id === kind)?.label || 'Bank', p_note: text(f, 'note') || null, p_date: text(f, 'entry_date') || null })
  if (error) fail('/bank', error.message)
  revalidatePath('/bank')
  redirect(`/bank?ok=${encodeURIComponent('Saved')}`)
}

export async function deleteBankEntry(f: FormData) {
  const { supabase } = await requireUser()
  done('/bank', (await supabase.rpc('bank_delete', { p_id: text(f, 'id') })).error)
}

// ---------- customer reminders ----------
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Saves reminders for one customer: one row per medicine, each with its own date. Used by the Reminders page and by billing. */
export async function addReminders(input: {
  customer_name: string; phone: string; sale_id?: string; note?: string
  items: { medicine: string; remind_on: string }[]
}): Promise<{ ok: true } | { error: string }> {
  const { supabase } = await requireUser()
  const name = String(input.customer_name ?? '').trim()
  const phone = String(input.phone ?? '').trim()
  const items = (input.items ?? []).map(i => ({ medicine: String(i.medicine ?? '').trim(), remind_on: String(i.remind_on ?? '') })).filter(i => i.medicine)
  if (!name) return { error: 'Enter the customer name' }
  if (phone.replace(/\D/g, '').length < 10) return { error: 'Enter a valid WhatsApp number' }
  if (!items.length) return { error: 'Enter at least one medicine' }
  if (items.some(i => !DATE.test(i.remind_on))) return { error: 'Choose a reminder date for each medicine' }
  const { error } = await supabase.from('reminders').insert(items.map(i => ({
    customer_name: name, phone, medicine: i.medicine, remind_on: i.remind_on, note: input.note?.trim() || null, sale_id: input.sale_id || null,
  })))
  if (error) return { error: en(error.message) }
  revalidatePath('/reminders'); revalidatePath('/dashboard')
  return { ok: true }
}

export async function reminderStatus(f: FormData) {
  const { supabase } = await requireUser()
  const finished = text(f, 'status') === 'done'
  const ids = text(f, 'ids').split(',').filter(Boolean)
  const { error } = await supabase.from('reminders').update({ status: finished ? 'done' : 'pending', done_at: finished ? new Date().toISOString() : null }).in('id', ids)
  done('/reminders', error)
  revalidatePath('/dashboard')
}

export async function reminderDelete(f: FormData) {
  const { supabase } = await requireUser()
  const { error } = await supabase.from('reminders').delete().in('id', text(f, 'ids').split(',').filter(Boolean))
  done('/reminders', error)
  revalidatePath('/dashboard')
}
