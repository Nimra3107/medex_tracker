'use server'
import { formOf } from '@/lib/forms'
import { en } from '@/lib/messages'
import { isUnit, pricePerTablet, type PriceUnit } from '@/lib/units'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireUser } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/permissions'
import { fefo, type PosMedicine } from '@/lib/fefo'
import { todayPK } from '@/lib/format'

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const num = (f: FormData, k: string) => Number(text(f, k) || 0)
// a price typed per tablet, strip or box, returned per tablet
const round2 = (n: number) => Math.round(n * 100) / 100
const round4 = (n: number) => Math.round(n * 10000) / 10000
const price = (f: FormData, k: string, perStrip: number, stripsPerBox: number) => {
  const unit = f.get(`${k}_unit`)
  return pricePerTablet(num(f, k), isUnit(unit) ? (unit as PriceUnit) : 'tablet', perStrip, stripsPerBox)
}
// an empty price box means "no price" (null), not 0
const optPrice = (f: FormData, k: string, perStrip: number, stripsPerBox: number, round: (n: number) => number) =>
  text(f, k) === '' ? null : round(price(f, k, perStrip, stripsPerBox))
const fail = (path: string, msg: string): never => redirect(`${path}?error=${encodeURIComponent(en(msg))}`)

export async function signIn(f: FormData) {
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email: text(f, 'email'), password: String(f.get('password')) })
  if (error) fail('/login', error.name === 'AuthRetryableFetchError'
    ? 'Cannot reach the server. Check your internet connection and try again.'
    : 'Incorrect email or password')
  const { data: isSuper } = await supabase.rpc('is_super')
  redirect(isSuper === true ? '/super' : '/dashboard')
}

export async function signUp(f: FormData) {
  const back = (msg: string): never => redirect(`/login?mode=signup&error=${encodeURIComponent(en(msg))}`)
  const email = text(f, 'email').toLowerCase(), password = String(f.get('password') ?? '')
  if (!text(f, 'name')) back('Enter your full name')
  if (!email) back('Enter your email')
  if (password.length < 8) back('The password must be at least 8 characters')
  // The account is created already confirmed, so nobody has to open an email before logging in
  const { error } = await createAdminClient().auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: text(f, 'name'), phone: text(f, 'phone') },
  })
  if (error) back(/already|registered|exists/i.test(error.message) ? 'This email is already registered. Please log in.' : error.message)
  const supabase = await createClient()
  const login = await supabase.auth.signInWithPassword({ email, password })
  if (login.error) fail('/login', 'Account created. Please log in.')
  redirect('/setup')
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function createPharmacy(f: FormData) {
  const supabase = await createClient()
  const { data: pharmacyId, error } = await supabase.rpc('create_pharmacy', { p_name: text(f, 'pharmacy'), p_full_name: text(f, 'name') })
  if (error) fail('/setup', error.message)
  // The phone given at sign-up becomes the pharmacy's invoice phone (best effort; editable later in Settings)
  const { data: { user } } = await supabase.auth.getUser()
  const phone = user?.user_metadata?.phone
  if (pharmacyId && typeof phone === 'string' && phone) await supabase.from('pharmacies').update({ phone }).eq('id', pharmacyId)
  redirect('/dashboard')
}

export async function addStaff(f: FormData) {
  const { profile, isAdmin } = await requireUser()
  if (!isAdmin) fail('/dashboard', 'Only the admin can do this')
  const admin = createAdminClient()
  const { data, error } = await admin.auth.admin.createUser({
    email: text(f, 'email'), password: String(f.get('password')), email_confirm: true,
  })
  if (error || !data.user) return fail('/staff', error?.message ?? 'Could not create the staff account')
  const { error: e2 } = await admin.from('profiles').insert({
    id: data.user.id, pharmacy_id: profile.pharmacy_id, full_name: text(f, 'name'), role: 'staff',
  })
  if (e2) {
    await admin.auth.admin.deleteUser(data.user.id)
    fail('/staff', e2.message)
  }
  revalidatePath('/staff')
  redirect(`/staff?ok=${encodeURIComponent('Staff added. They can log in with this email and password.')}`)
}

const okTo = (path: string, msg: string): never => redirect(`${path}?ok=${encodeURIComponent(msg)}`)

/** The admin's own name and email. Email changes take effect immediately (no confirmation mail). */
export async function saveAccount(f: FormData) {
  const { supabase, profile, isAdmin } = await requireUser()
  if (!isAdmin) fail('/dashboard', 'Only the admin can do this')
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return fail('/login', 'Please log in again')
  const name = text(f, 'name'), email = text(f, 'email').toLowerCase()
  if (!name) fail('/settings', 'Enter your name')
  if (!email) fail('/settings', 'Enter your email')
  const { error } = await supabase.from('profiles').update({ full_name: name }).eq('id', profile.id)
  if (error) fail('/settings', error.message)
  if (email !== user.email) {
    const { error: e2 } = await createAdminClient().auth.admin.updateUserById(user.id, { email, email_confirm: true })
    if (e2) fail('/settings', e2.message)
  }
  revalidatePath('/', 'layout')
  okTo('/settings', 'Account saved')
}

export async function changeMyPassword(f: FormData) {
  const { supabase, isAdmin } = await requireUser()
  if (!isAdmin) fail('/dashboard', 'Only the admin can do this')
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return fail('/login', 'Please log in again')
  const next = String(f.get('new_password') ?? '')
  if (next.length < 8) fail('/settings', 'The new password must be at least 8 characters')
  if (next !== String(f.get('confirm_password') ?? '')) fail('/settings', 'The two new passwords do not match')
  // the current password must be right before it can be replaced
  const check = await (await createClient()).auth.signInWithPassword({ email: user.email, password: String(f.get('current_password') ?? '') })
  if (check.error) fail('/settings', 'The current password is wrong')
  const { error } = await createAdminClient().auth.admin.updateUserById(user.id, { password: next })
  if (error) fail('/settings', error.message)
  okTo('/settings', 'Password changed')
}

/** Only staff of the admin's own pharmacy: the profile is read through the admin's own (RLS) session first */
async function ownStaff(id: string) {
  const { supabase, isAdmin } = await requireUser()
  if (!isAdmin) fail('/dashboard', 'Only the admin can do this')
  const { data } = await supabase.from('profiles').select('id').eq('id', id).eq('role', 'staff').maybeSingle()
  if (!data) fail('/staff', 'Staff member not found')
  return { supabase }
}

export async function saveStaffLogin(f: FormData) {
  const id = text(f, 'id')
  const { supabase } = await ownStaff(id)
  const name = text(f, 'name'), email = text(f, 'email').toLowerCase()
  if (!name || !email) fail('/staff', 'Enter the name and email')
  const { error } = await supabase.from('profiles').update({ full_name: name }).eq('id', id)
  if (error) fail('/staff', error.message)
  const admin = createAdminClient()
  const { data: current } = await admin.auth.admin.getUserById(id)
  if (current.user?.email !== email) {
    const { error: e2 } = await admin.auth.admin.updateUserById(id, { email, email_confirm: true })
    if (e2) fail('/staff', e2.message)
  }
  revalidatePath('/staff')
  okTo('/staff', `${name} saved`)
}

export async function resetStaffPassword(f: FormData) {
  const id = text(f, 'id')
  await ownStaff(id)
  const password = String(f.get('password') ?? '')
  if (password.length < 8) fail('/staff', 'The password must be at least 8 characters')
  const { error } = await createAdminClient().auth.admin.updateUserById(id, { password })
  if (error) fail('/staff', error.message)
  okTo('/staff', 'Password changed. Tell the staff member the new password.')
}

export async function updateStaff(f: FormData) {
  const { supabase, isAdmin } = await requireUser()
  if (!isAdmin) fail('/dashboard', 'Only the admin can do this')
  const permissions = f.getAll('permissions').map(String).filter(p => p in PERMISSIONS)
  const { error } = await supabase.from('profiles')
    .update({ permissions, is_active: f.get('is_active') === 'on' }).eq('id', text(f, 'id'))
  if (error) fail('/staff', error.message)
  revalidatePath('/staff')
  redirect(`/staff?ok=${encodeURIComponent('Permissions saved')}`)
}

export async function addMedicine(f: FormData) {
  const { supabase, isAdmin } = await requireUser()
  const optional = (k: string) => text(f, k) || null
  const perStrip = formOf(text(f, 'category')).strip ? num(f, 'units_per_strip') || 1 : 1
  const perBox = num(f, 'strips_per_box') || 1
  // Optional opening stock, stored in tablets (units). Checked before anything is saved.
  const qty = num(f, 'boxes') * perBox * perStrip + num(f, 'strips') * perStrip + num(f, 'units')
  if (qty > 0) {
    const missing = [['batch_no', 'batch number'], ['expiry_date', 'expiry date']].filter(([k]) => !text(f, k)).map(([, l]) => l)
    if (missing.length) fail('/inventory', `Opening stock of ${qty} was entered, but the ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} missing. Fill ${missing.length > 1 ? 'them' : 'it'} in, or set the quantity to 0.`)
  }
  const { data: med, error } = await supabase.from('medicines').insert({
    name: text(f, 'name'), generic_name: optional('generic_name'), company: optional('company'),
    category: optional('category'), strength: optional('strength'), rack: optional('rack'), barcode: optional('barcode'),
    units_per_strip: perStrip, strips_per_box: perBox, low_stock_limit: num(f, 'low_stock_limit'),
  }).select('id').single()
  if (error || !med) return fail('/inventory', error?.message ?? 'Could not save the medicine')
  if (qty > 0) {
    const { error: stockError } = await supabase.rpc('add_batch', {
      p_medicine: med.id, p_batch_no: text(f, 'batch_no'), p_expiry: text(f, 'expiry_date'), p_qty: qty,
      p_sale_price: optPrice(f, 'sale_price', perStrip, perBox, round2), p_cost: isAdmin ? optPrice(f, 'cost', perStrip, perBox, round4) : null,
    })
    // the medicine is saved; send the user to its page so the stock can be added again
    if (stockError) fail(`/inventory/${med.id}`, `Medicine saved, but the stock was not added: ${stockError.message}`)
  }
  revalidatePath('/inventory')
  // clears any old error from the address bar and confirms the save
  redirect(`/inventory?ok=${encodeURIComponent(qty > 0 ? `${text(f, 'name')} saved with ${qty} in stock` : `${text(f, 'name')} saved`)}`)
}

/** Creates a medicine from the purchase screen (no stock yet; the purchase adds it) */
export async function addMedicineQuick(input: { name: string; category: string; strength: string; generic_name: string; units_per_strip: number; strips_per_box: number }) {
  const { supabase, can } = await requireUser()
  if (!can('inventory_add')) return { id: null, error: 'You do not have permission to add medicines' }
  const name = input.name.trim()
  if (!name) return { id: null, error: 'Enter the name of the new medicine' }
  const strip = formOf(input.category).strip
  const { data, error } = await supabase.from('medicines').insert({
    name, category: input.category || null, strength: input.strength.trim() || null, generic_name: input.generic_name.trim() || null,
    units_per_strip: strip ? Math.max(1, Math.floor(input.units_per_strip) || 1) : 1, strips_per_box: Math.max(1, Math.floor(input.strips_per_box) || 1),
  }).select('id').single()
  if (error || !data) return { id: null, error: en(error?.message ?? 'Could not save the medicine') }
  revalidatePath('/inventory')
  return { id: data.id as string, error: null }
}

export async function updateMedicine(f: FormData) {
  const { supabase, can } = await requireUser()
  const id = text(f, 'id')
  const path = `/inventory/${id}`
  if (!can('price_edit')) fail(path, 'You do not have permission to edit medicines')
  const optional = (k: string) => text(f, k) || null
  const { error } = await supabase.from('medicines').update({
    name: text(f, 'name'), generic_name: optional('generic_name'), company: optional('company'),
    category: optional('category'), strength: optional('strength'), rack: optional('rack'), barcode: optional('barcode'),
    units_per_strip: formOf(text(f, 'category')).strip ? num(f, 'units_per_strip') || 1 : 1, strips_per_box: num(f, 'strips_per_box') || 1, low_stock_limit: num(f, 'low_stock_limit'),
  }).eq('id', id)
  if (error) fail(path, error.message)
  revalidatePath('/inventory')
  redirect(`/inventory?ok=${encodeURIComponent(`${text(f, 'name')} updated`)}`)
}

export async function deleteMedicine(f: FormData) {
  const { supabase, can } = await requireUser()
  const id = text(f, 'id')
  if (!can('delete')) fail('/inventory', 'You do not have permission to delete')
  const { error } = await supabase.from('medicines').delete().eq('id', id)
  if (error) fail(`/inventory/${id}`, error.code === '23503' ? 'This medicine has sales or purchase history and cannot be deleted' : error.message)
  revalidatePath('/inventory')
  redirect(`/inventory?ok=${encodeURIComponent('Medicine deleted')}`)
}

export async function addBatch(f: FormData) {
  const { supabase, isAdmin } = await requireUser()
  const id = text(f, 'medicine_id')
  const path = `/inventory/${id}`
  const { data: med } = await supabase.from('medicines').select('units_per_strip, strips_per_box').eq('id', id).single()
  if (!med) return fail('/inventory', 'Medicine not found')
  // Everything is stored in tablets (units)
  const qty = num(f, 'boxes') * med.strips_per_box * med.units_per_strip + num(f, 'strips') * med.units_per_strip + num(f, 'units')
  const { error } = await supabase.rpc('add_batch', {
    p_medicine: id, p_batch_no: text(f, 'batch_no'), p_expiry: text(f, 'expiry_date'), p_qty: qty,
    p_sale_price: optPrice(f, 'sale_price', med.units_per_strip, med.strips_per_box, round2), p_cost: isAdmin ? optPrice(f, 'cost', med.units_per_strip, med.strips_per_box, round4) : null,
  })
  if (error) fail(path, error.message)
  revalidatePath(path)
  redirect(`/inventory?ok=${encodeURIComponent(`Stock added: ${qty}`)}`)
}

export async function updatePrice(f: FormData) {
  const { supabase, can } = await requireUser()
  const path = `/inventory/${text(f, 'medicine_id')}`
  if (!can('price_edit')) fail(path, 'You do not have permission to edit prices')
  const { data: med } = await supabase.from('medicines').select('units_per_strip, strips_per_box').eq('id', text(f, 'medicine_id')).single()
  if (!med) return fail('/inventory', 'Medicine not found')
  const { error } = await supabase.from('batches').update({ sale_price: optPrice(f, 'sale_price', med.units_per_strip, med.strips_per_box, round2) }).eq('id', text(f, 'id'))
  if (error) fail(path, error.message)
  revalidatePath(path)
  revalidatePath('/inventory')
  redirect(`/inventory?ok=${encodeURIComponent('Sale price saved')}`)
}

export async function updateBatch(f: FormData) {
  const { supabase, can } = await requireUser()
  const path = `/inventory/${text(f, 'medicine_id')}`
  if (!can('price_edit')) fail(path, 'You do not have permission to edit batches')
  if (!text(f, 'batch_no') || !text(f, 'expiry_date')) fail(path, 'Batch number and expiry date cannot be empty')
  const { error } = await supabase.from('batches').update({ batch_no: text(f, 'batch_no'), expiry_date: text(f, 'expiry_date') }).eq('id', text(f, 'id'))
  if (error) fail(path, error.message)
  revalidatePath('/inventory')
  redirect(`/inventory?ok=${encodeURIComponent('Batch updated')}`)
}

export async function setCost(f: FormData) {
  const { supabase, isAdmin } = await requireUser()
  const path = `/inventory/${text(f, 'medicine_id')}`
  if (!isAdmin) fail(path, 'Only the admin can do this')
  const { data: med } = await supabase.from('medicines').select('units_per_strip, strips_per_box').eq('id', text(f, 'medicine_id')).single()
  if (!med) return fail('/inventory', 'Medicine not found')
  const { error } = await supabase.from('batch_costs').upsert({ batch_id: text(f, 'id'), purchase_price: round4(price(f, 'cost', med.units_per_strip, med.strips_per_box)) })
  if (error) fail(path, error.message)
  revalidatePath(path)
  revalidatePath('/inventory')
  redirect(`/inventory?ok=${encodeURIComponent('Purchase price saved')}`)
}

export async function deleteBatch(f: FormData) {
  const { supabase, can } = await requireUser()
  const path = `/inventory/${text(f, 'medicine_id')}`
  if (!can('delete')) fail(path, 'You do not have permission to delete')
  const { error } = await supabase.from('batches').delete().eq('id', text(f, 'id'))
  if (error) fail(path, error.code === '23503' ? 'This batch has sales or purchases and cannot be deleted' : error.message)
  revalidatePath(path)
}

export async function findMedicines(input: { term?: string; ids?: string[] }) {
  const { supabase, can } = await requireUser()
  if (!can('sale')) return []
  let query = supabase.from('medicines')
    .select('id,name,generic_name,strength,category,rack,barcode,units_per_strip,strips_per_box,batches(id,quantity,sale_price,expiry_date,created_at)')
    .order('name')
  if (input.ids) query = query.in('id', input.ids)
  else {
    const term = (input.term ?? '').replace(/[,()%*\\"]/g, ' ').trim()
    if (!term) return []
    query = query.or(`name.ilike.%${term}%,generic_name.ilike.%${term}%,barcode.eq.${term}`).limit(20)
  }
  const { data, error } = await query
  if (error) throw new Error(error.message)
  const today = todayPK()
  return (data as PosMedicine[]).map(m => ({ ...m, batches: fefo(m.batches, today) }))
}

export async function createSale(sale: {
  requestId: string; items: { medicine_id: string; qty: number; price?: number; save_price?: boolean }[]; payment: string
  total: number; discount: number; name: string; phone: string; customerId: string
}) {
  const { supabase } = await requireUser()
  const { data, error } = await supabase.rpc('create_sale', {
    p_request_id: sale.requestId, p_items: sale.items, p_payment: sale.payment, p_expected_total: sale.total,
    p_discount: sale.discount, p_customer_name: sale.name, p_customer_phone: sale.phone, p_customer_id: sale.customerId || null,
  })
  return error ? { error: en(error.message) } : { id: data as string }
}

/** Returns several items of one bill at once. Quantities arrive in tablets (the form converts strips / boxes). */
export async function returnItems(f: FormData) {
  const { supabase } = await requireUser()
  const saleId = text(f, 'sale_id')
  const path = `/sales/${saleId}`
  const { data: items } = await supabase.from('sale_items').select('id,medicine_name,batch_id,batch_no,quantity,returned_qty').eq('sale_id', saleId)
  if (!items) return fail(path, 'Bill not found')
  const wanted = items.map(i => ({ i, qty: Math.floor(num(f, `tablets_${i.id}`)), restock: text(f, `cond_${i.id}`) !== 'loss' })).filter(x => x.qty > 0)
  if (!wanted.length) fail(path, 'Enter how much is coming back')
  const tooMuch = wanted.find(x => x.qty > x.i.quantity - x.i.returned_qty)
  if (tooMuch) fail(path, `${tooMuch.i.medicine_name}: only ${tooMuch.i.quantity - tooMuch.i.returned_qty} can be returned`)
  const lines: string[] = []
  let refund = 0
  for (const { i, qty, restock } of wanted) {
    const { data, error } = await supabase.rpc('return_item', { p_item: i.id, p_qty: qty, p_restock: restock })
    if (error) fail(path, `${lines.length ? `Done so far: ${lines.join('; ')}. ` : ''}${i.medicine_name}: ${error.message}`)
    refund += Number(data)
    let note = 'not put back in stock'
    if (restock) {
      const { data: b } = await supabase.from('batches').select('quantity').eq('id', i.batch_id).maybeSingle()
      note = `back in stock${b ? `, batch ${i.batch_no} now has ${b.quantity}` : ''}`
    }
    lines.push(`${i.medicine_name} x ${qty} (${note})`)
  }
  revalidatePath('/', 'layout')
  redirect(`${path}?ok=${encodeURIComponent(`Return done. Refund Rs ${refund.toFixed(2)}. ${lines.join('; ')}.`)}`)
}

export async function returnItem(f: FormData) {
  const { supabase } = await requireUser()
  const path = `/sales/${text(f, 'sale_id')}`
  const { error } = await supabase.rpc('return_item', {
    p_item: text(f, 'item_id'), p_qty: num(f, 'qty'), p_restock: f.get('restock') === 'on',
  })
  if (error) fail(path, error.message)
  revalidatePath(path)
}

export async function saveSettings(f: FormData) {
  const { supabase, profile, isAdmin } = await requireUser()
  if (!isAdmin) fail('/dashboard', 'Only the admin can do this')
  const update: Record<string, string | null> = {
    name: text(f, 'name'), address: text(f, 'address') || null, phone: text(f, 'phone') || null,
  }
  const logo = f.get('logo')
  if (logo instanceof File && logo.size > 0) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(logo.type) || logo.size > 200_000)
      fail('/settings', 'Logo must be PNG, JPG or WEBP and under 200 KB')
    update.logo = `data:${logo.type};base64,${Buffer.from(await (logo as File).arrayBuffer()).toString('base64')}`
  }
  const { error } = await supabase.from('pharmacies').update(update).eq('id', profile.pharmacy_id)
  if (error) fail('/settings', error.message)
  revalidatePath('/settings')
}
