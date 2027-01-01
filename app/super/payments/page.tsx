import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { deletePayment, refundPayment, updatePayment } from '@/app/actions-saas'
import { Submit } from '@/app/ui'
import { dateTime, rs } from '@/lib/format'

type Row = { id: string; pharmacy: string; phone: string | null; plan: string; amount: number; status: string; method: string | null; transaction_ref: string | null; note: string | null; review_note: string | null; months: number; paid_until: string | null; created_at: string }
type Data = { collected: number; this_month: number; refunded: number; approved_count: number; pending_count: number; pharmacies_paid: number; filtered_total: number; rows: Row[] }

export default async function Payments({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; from?: string; to?: string; error?: string; ok?: string }> }) {
  const { supabase } = await getSession()
  const { data: isSuper } = await supabase.rpc('is_super')
  if (isSuper !== true) redirect('/dashboard')
  const { q = '', status = '', from = '', to = '', error, ok } = await searchParams
  const { data, error: loadError } = await supabase.rpc('super_payments', { p_search: q || null, p_status: status || null, p_from: from || null, p_to: to || null })
  if (loadError) throw new Error(loadError.message)
  const d = data as Data
  const stat = (label: string, value: string, sub?: string) => <div className="card"><div className="muted">{label}</div><div className="big">{value}</div>{sub && <small className="muted">{sub}</small>}</div>
  return (
    <main>
      <p><Link href="/super" className="btn secondary">← Back to Super Admin</Link></p>
      <h1>Payments and collected amount</h1>
      {error && <p className="error">{error}</p>}
      {ok && <p className="okbox">{ok}</p>}
      <div className="grid">
        {stat('Total collected', rs(Number(d.collected)), `${d.approved_count} approved payments from ${d.pharmacies_paid} pharmacies`)}
        {stat('This month', rs(Number(d.this_month)))}
        {stat('Refunded', rs(Number(d.refunded)), 'Not counted in the total')}
        {stat('Waiting for review', String(d.pending_count))}
      </div>
      <form className="card grid">
        <label>Search<input name="q" defaultValue={q} placeholder="Pharmacy, phone or transaction ID" /></label>
        <label>Status<select name="status" defaultValue={status}><option value="">All</option><option value="approved">Approved</option><option value="pending">Pending</option><option value="rejected">Rejected</option><option value="refunded">Refunded</option></select></label>
        <label>From<input type="date" name="from" defaultValue={from} /></label>
        <label>To<input type="date" name="to" defaultValue={to} /></label>
        <button>Show</button>
      </form>
      <div className="card">
        <p><b>{d.rows.length}</b> payments shown. Approved in this list: <b>{rs(Number(d.filtered_total))}</b></p>
        {d.rows.map(r => (
          <details key={r.id} className="result" style={{ display: 'block' }}>
            <summary style={{ display: 'flex', justifyContent: 'space-between', gap: 12, cursor: 'pointer' }}>
              <span><b>{r.pharmacy}</b> · {r.plan} · {r.method ?? 'Manual'}{r.transaction_ref && ` · ${r.transaction_ref}`} <small className="muted">· {dateTime(r.created_at)}</small></span>
              <span><span className={`pill pill-${r.status}`}>{r.status}</span> <b>{rs(Number(r.amount))}</b></span>
            </summary>
            <p className="muted">{r.phone && `${r.phone} · `}{r.months} {r.months === 1 ? 'month' : 'months'}{r.paid_until && ` · access until ${r.paid_until}`}{r.review_note && ` · ${r.review_note}`}</p>
            <form action={updatePayment} className="grid">
              <input type="hidden" name="id" value={r.id} />
              <label>Amount (Rs)<input name="amount" type="number" min="0" step="0.01" required defaultValue={r.amount} /></label>
              <label>Method<input name="method" defaultValue={r.method ?? ''} /></label>
              <label>Transaction ID<input name="ref" defaultValue={r.transaction_ref ?? ''} /></label>
              <label>Note<input name="note" defaultValue={r.note ?? ''} /></label>
              <Submit>Save changes</Submit>
            </form>
            <div className="grid" style={{ marginTop: 12 }}>
              {r.status === 'approved' && (
                <form action={refundPayment} className="stock-block">
                  <input type="hidden" name="id" value={r.id} />
                  <b>Refund or customer left</b>
                  <input name="note" placeholder="Reason (optional)" />
                  <label className="check"><input type="checkbox" name="take_back" defaultChecked />Also take back the {r.months} {r.months === 1 ? 'month' : 'months'} of access</label>
                  <Submit className="danger" confirm="Mark this payment as refunded?">Mark as refunded</Submit>
                </form>
              )}
              <form action={deletePayment} className="stock-block">
                <input type="hidden" name="id" value={r.id} />
                <b>Delete this record</b>
                {r.status === 'approved' && <label className="check"><input type="checkbox" name="take_back" />Also take back the {r.months} {r.months === 1 ? 'month' : 'months'} of access</label>}
                <Submit className="danger" confirm="Delete this payment record? This cannot be undone.">Delete</Submit>
              </form>
            </div>
          </details>
        ))}
        {!d.rows.length && <p className="muted">No payments found.</p>}
      </div>
    </main>
  )
}
