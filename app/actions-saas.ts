'use server'
import { en } from '@/lib/messages'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { getSession } from '@/lib/auth'
import { todayPK } from '@/lib/format'
import { createAdminClient } from '@/lib/supabase/admin'

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const fail = (path: string, msg: string): never => redirect(`${path}?error=${encodeURIComponent(en(msg))}`)
const done = (path: string, error: { message: string } | null) => {
  if (error) fail(path, error.message)
  revalidatePath(path)
}

export async function addTicket(f: FormData) {
  const { supabase, profile } = await getSession()
  if (!profile) redirect('/setup')
  done('/billing', (await supabase.from('tickets').insert({ pharmacy_id: profile.pharmacy_id, subject: text(f, 'subject'), message: text(f, 'message') })).error)
}

export async function submitPayment(f: FormData) {
  const { supabase, profile } = await getSession()
  if (!profile) redirect('/setup')
  const { error } = await supabase.rpc('submit_payment', {
    p_plan: text(f, 'plan'), p_method: text(f, 'method'), p_reference: text(f, 'reference'), p_note: text(f, 'note') || null,
  })
  if (error) fail('/billing', error.message)
  revalidatePath('/billing')
  redirect('/billing?ok=' + encodeURIComponent('Payment submitted. We will verify it and activate your plan shortly.'))
}

// the super_* database functions check that the user is a super admin
async function rpc(name: string, args: Record<string, unknown>) {
  const { supabase } = await getSession()
  done('/super', (await supabase.rpc(name, args)).error)
}
export async function setStatus(f: FormData) { await rpc('super_set_status', { p_pharmacy: text(f, 'id'), p_status: text(f, 'status') }) }
export async function recordPayment(f: FormData) {
  await rpc('super_record_payment', { p_pharmacy: text(f, 'id'), p_plan: text(f, 'plan'), p_amount: Number(text(f, 'amount')), p_reference: text(f, 'reference') || null })
}
export async function savePlan(f: FormData) {
  await rpc('super_save_plan', {
    p_id: text(f, 'id') || null, p_name: text(f, 'name'), p_price: Number(text(f, 'price')), p_months: Number(text(f, 'months')),
    p_staff_limit: text(f, 'staff_limit') === '' ? null : Number(text(f, 'staff_limit')), p_active: f.get('active') === 'on',
  })
}
export async function reviewPayment(f: FormData) {
  await rpc('super_review_payment', { p_payment: text(f, 'id'), p_approve: text(f, 'decision') === 'approve', p_note: text(f, 'note') || null })
}
export async function saveMethod(f: FormData) {
  await rpc('super_save_method', { p_id: text(f, 'id') || null, p_label: text(f, 'label'), p_instructions: text(f, 'instructions'), p_active: f.get('active') === 'on' })
}
export async function replyTicket(f: FormData) { await rpc('super_reply_ticket', { p_ticket: text(f, 'id'), p_reply: text(f, 'reply') }) }
export async function announce(f: FormData) { await rpc('super_announce', { p_message: text(f, 'message') }) }

// 0 free days = no access until the pharmacy pays; N days = free access for N days from today
const freeUntil = (days: number) => {
  const d = new Date(`${todayPK()}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + Math.max(-1, Math.min(365, Math.floor(days)) || -1))
  return d.toISOString().slice(0, 10)
}

export async function addPharmacy(f: FormData) {
  const { supabase } = await getSession()
  // The super admin check is required before using the secret key
  const { data: isSuper } = await supabase.rpc('is_super')
  if (isSuper !== true) redirect('/dashboard')
  const admin = createAdminClient()
  const { data, error } = await admin.auth.admin.createUser({ email: text(f, 'email'), password: String(f.get('password')), email_confirm: true })
  if (error || !data.user) return fail('/super', error?.message ?? 'Could not create the user')
  const shop = await admin.from('pharmacies').insert({ name: text(f, 'pharmacy'), phone: text(f, 'phone') || null, paid_until: freeUntil(Number(text(f, 'days')) || 0) }).select('id').single()
  const profile = shop.data && await admin.from('profiles').insert({ id: data.user.id, pharmacy_id: shop.data.id, full_name: text(f, 'name'), role: 'admin' })
  const problem = shop.error ?? profile?.error
  if (problem) {
    if (shop.data) await admin.from('pharmacies').delete().eq('id', shop.data.id)
    await admin.auth.admin.deleteUser(data.user.id)
    fail('/super', problem.message)
  }
  revalidatePath('/super')
}

// ---- payment history (super admin) ----
async function payRpc(name: string, args: Record<string, unknown>, ok: string) {
  const { supabase } = await getSession()
  const { error } = await supabase.rpc(name, args)
  if (error) fail('/super/payments', error.message)
  revalidatePath('/super/payments'); revalidatePath('/super')
  redirect(`/super/payments?ok=${encodeURIComponent(ok)}`)
}
export async function updatePayment(f: FormData) {
  await payRpc('super_update_payment', { p_id: text(f, 'id'), p_amount: Number(text(f, 'amount')), p_method: text(f, 'method'), p_ref: text(f, 'ref'), p_note: text(f, 'note') }, 'Payment updated')
}
export async function refundPayment(f: FormData) {
  await payRpc('super_refund_payment', { p_id: text(f, 'id'), p_take_back: f.get('take_back') === 'on', p_note: text(f, 'note') || null }, 'Payment marked as refunded')
}
export async function deletePayment(f: FormData) {
  await payRpc('super_delete_payment', { p_id: text(f, 'id'), p_take_back: f.get('take_back') === 'on' }, 'Payment deleted')
}
