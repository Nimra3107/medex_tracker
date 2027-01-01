import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { addPrescription, receivePayment, saveRefill } from '@/app/actions-business'
import { Submit } from '@/app/ui'
import { dateTime, rs } from '@/lib/format'

export default async function Customer({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { supabase, can } = await requireUser()
  if (!can('sale') && !can('reports')) redirect('/dashboard')
  const { id } = await params
  const { error } = await searchParams
  const { data: c } = await supabase.from('customer_balances').select('*').eq('id', id).maybeSingle()
  if (!c) notFound()
  const [sales, payments, rx] = await Promise.all([
    supabase.from('sales').select('*').eq('customer_id', id).order('created_at', { ascending: false }).limit(100),
    supabase.from('customer_payments').select('*').eq('customer_id', id).order('created_at', { ascending: false }).limit(100),
    supabase.from('prescriptions').select('*').eq('customer_id', id).order('created_at', { ascending: false }),
  ])
  const paths = (rx.data ?? []).flatMap(p => p.photo_path ? [p.photo_path as string] : [])
  const signed = paths.length ? (await supabase.storage.from('prescriptions').createSignedUrls(paths, 600)).data : []
  const url = (path: string) => signed?.find(s => s.path === path)?.signedUrl ?? undefined
  const hidden = <input type="hidden" name="customer_id" value={id} />
  return (
    <>
      <h1>{c.name}</h1>
      <p>{c.phone}</p>
      <p className="big">Credit: {rs(c.balance)}</p>
      {error && <p className="error">{error}</p>}
      {can('sale') && c.balance > 0 && (
        <form action={receivePayment} className="card grid">{hidden}
          <label>Payment received (Rs)<input name="amount" type="number" min="0.01" max={c.balance} step="0.01" required /></label>
          <label>Payment method<select name="method"><option value="cash">Cash</option><option value="card">Card</option><option value="wallet">Wallet</option></select></label>
          <Submit>Save</Submit>
        </form>
      )}
      {can('sale') && (
        <>
          <form action={saveRefill} className="card grid">{hidden}
            <label>Next refill date<input name="refill_date" type="date" defaultValue={c.refill_date ?? ''} /></label>
            <label>Medicine / note<input name="refill_note" defaultValue={c.refill_note ?? ''} /></label>
            <Submit>Save reminder</Submit>
          </form>
          <form action={addPrescription} className="card grid">{hidden}
            <label>Doctor name<input name="doctor_name" /></label>
            <label>Prescription photo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" /></label>
            <Submit>Save prescription</Submit>
          </form>
          {(rx.data?.length ?? 0) > 0 && (
            <div className="card"><h2>Prescriptions</h2>
              {rx.data!.map(p => <div key={p.id} className="result"><span>{dateTime(p.created_at)} · {p.doctor_name}</span>{p.photo_path && url(p.photo_path) && <a href={url(p.photo_path)} target="_blank" rel="noopener noreferrer">View photo</a>}</div>)}
            </div>
          )}
        </>
      )}
      <div className="card scroll"><h2>Purchase history</h2>
        <table><tbody>{sales.data?.map(s => <tr key={s.id}><td><Link href={`/sales/${s.id}`}>#{s.invoice_no}</Link></td><td>{dateTime(s.created_at)}</td><td>{s.payment_method === 'credit' ? 'Credit' : s.payment_method}</td><td>{rs(s.total)}</td></tr>)}</tbody></table>
      </div>
      <div className="card scroll"><h2>Payments</h2>
        <table><tbody>{payments.data?.map(p => <tr key={p.id}><td>{dateTime(p.created_at)}</td><td>{p.method}</td><td>{rs(p.amount)}</td></tr>)}</tbody></table>
      </div>
    </>
  )
}
