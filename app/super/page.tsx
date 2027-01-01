import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { signOut } from '@/app/actions'
import { addPharmacy, announce, recordPayment, replyTicket, reviewPayment, saveMethod, savePlan, setStatus } from '@/app/actions-saas'
import { Submit } from '@/app/ui'
import { dateTime, rs } from '@/lib/format'

type Shop = { id: string; name: string; phone: string | null; status: string; paid_until: string; plan: string | null; live: boolean; users: number }
type Ticket = { id: string; pharmacy: string; subject: string; message: string }
type Pending = { id: string; amount: number; method: string; transaction_ref: string; note: string | null; months: number; created_at: string; pharmacy: string; phone: string | null; current_until: string; plan: string }
type History = { id: string; amount: number; status: string; method: string | null; transaction_ref: string | null; review_note: string | null; paid_until: string | null; created_at: string; pharmacy: string; plan: string }
type Method = { id: string; label: string; instructions: string; is_active: boolean }
type Plan = { id: string; name: string; price: number; months: number; staff_limit: number | null; is_active: boolean }

export default async function Super({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { supabase } = await getSession()
  const { data: isSuper } = await supabase.rpc('is_super')
  if (isSuper !== true) redirect('/dashboard')
  const { error } = await searchParams
  const [overview, plans] = await Promise.all([supabase.rpc('super_overview'), supabase.from('plans').select('*').order('months')])
  if (overview.error || plans.error) throw new Error((overview.error ?? plans.error)!.message)
  const { pharmacies, tickets, pending, history, methods } = overview.data as { pharmacies: Shop[]; tickets: Ticket[]; pending: Pending[]; history: History[]; methods: Method[] }
  const planFields = (p?: Plan) => (
    <form key={p?.id ?? 'new'} action={savePlan} className="grid">
      <input type="hidden" name="id" value={p?.id ?? ''} />
      <label>Plan name<input name="name" required defaultValue={p?.name} /></label>
      <label>Price (Rs)<input name="price" type="number" min="0" required defaultValue={p?.price} /></label>
      <label>Months<input name="months" type="number" min="1" required defaultValue={p?.months} /></label>
      <label>Staff limit (empty = unlimited)<input name="staff_limit" type="number" min="0" defaultValue={p?.staff_limit ?? ''} /></label>
      <label className="check"><input name="active" type="checkbox" defaultChecked={p?.is_active ?? true} />Active</label>
      <Submit>{p ? 'Save' : 'New plan'}</Submit>
    </form>
  )
  return (
    <main>
      <h1>Super Admin</h1>
      <p><Link href="/super/payments" className="btn">All payments and collected amount →</Link></p>
      {error && <p className="error">{error}</p>}
      <div className="card">
        <h2>Payments to approve {pending.length > 0 && <span className="pill pill-pending">{pending.length}</span>}</h2>
        {pending.map(p => (
          <div key={p.id} className="review">
            <div>
              <p><b>{p.pharmacy}</b> {p.phone && <span className="muted">· {p.phone}</span>}</p>
              <p>{p.plan} ({p.months} {p.months === 1 ? 'month' : 'months'}) · <b>{rs(p.amount)}</b> via <b>{p.method}</b></p>
              <p>Transaction ID: <b>{p.transaction_ref}</b> · sent {dateTime(p.created_at)}</p>
              {p.note && <p className="muted">Note: {p.note}</p>}
              <p className="muted">Current access ends {p.current_until}. Approving adds {p.months} {p.months === 1 ? 'month' : 'months'} on top.</p>
            </div>
            <form action={reviewPayment} className="review-actions">
              <input type="hidden" name="id" value={p.id} />
              <input name="note" placeholder="Note (required to reject)" />
              <span className="inline">
                <button name="decision" value="approve">Approve</button>
                <button name="decision" value="reject" className="danger" formNoValidate>Reject</button>
              </span>
            </form>
          </div>
        ))}
        {!pending.length && <p className="muted">Nothing waiting for review.</p>}
        {history.length > 0 && (
          <details><summary>Recent payments</summary>
            {history.map(h => (
              <div key={h.id} className="result">
                <span>{dateTime(h.created_at)} · <b>{h.pharmacy}</b> · {h.plan} · {h.method ?? 'Manual'} {h.transaction_ref && `· ${h.transaction_ref}`}{h.review_note && <small className="muted"> ({h.review_note})</small>}</span>
                <span><span className={`pill pill-${h.status}`}>{h.status}</span> <b>{rs(h.amount)}</b></span>
              </div>
            ))}
          </details>
        )}
      </div>
      <details className="card"><summary><b>Payment methods shown to pharmacies</b></summary>
        <p className="muted">Fill in the account details and tick Active to show a method on the pharmacy billing page.</p>
        {[...methods, undefined].map(m => (
          <form key={m?.id ?? 'new'} action={saveMethod} className="method-edit">
            <input type="hidden" name="id" value={m?.id ?? ''} />
            <label>Method<input name="label" required defaultValue={m?.label} placeholder="e.g. JazzCash" /></label>
            <label>Details (account title, number)<textarea name="instructions" rows={2} defaultValue={m?.instructions} placeholder="Title: ...&#10;Account: ..." /></label>
            <label className="check"><input name="active" type="checkbox" defaultChecked={m?.is_active ?? true} />Active</label>
            <Submit>{m ? 'Save' : 'Add method'}</Submit>
          </form>
        ))}
      </details>
      <form action={announce} className="card inline"><input name="message" placeholder="Announcement for all pharmacies (leave empty to remove it)" style={{ width: '100%' }} /><Submit>Publish</Submit></form>
      <details className="card"><summary><b>+ New pharmacy (you can give free days)</b></summary>
        <form action={addPharmacy} className="grid">
          <label>Pharmacy<input name="pharmacy" required /></label><label>Phone<input name="phone" /></label>
          <label>Free access (days)<input name="days" type="number" min="0" max="365" defaultValue="14" /></label>
          <label>Owner name<input name="name" required /></label><label>Email<input name="email" type="email" required /></label>
          <label>Temporary password<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
          <Submit>Create</Submit>
        </form>
      </details>
      {pharmacies.map(s => (
        <div key={`${s.id}-${s.paid_until}-${s.status}`} className="card">
          <div className="result">
            <span><b>{s.name}</b> · {s.phone} · {s.users} users · {s.plan ?? 'No plan'} · valid until {s.paid_until} · <span className={s.live ? '' : 'red'}>{s.status === 'suspended' ? 'Suspended' : s.live ? 'Active' : 'Expired'}</span></span>
            <form action={setStatus}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="status" value={s.status === 'active' ? 'suspended' : 'active'} />
              <Submit className={s.status === 'active' ? 'danger' : ''} confirm={`${s.name}: are you sure?`}>{s.status === 'active' ? 'Suspend' : 'Activate'}</Submit></form>
          </div>
          <details><summary>Record a manual payment</summary>
            <form action={recordPayment} className="grid">
              <input type="hidden" name="id" value={s.id} />
              <label>Plan<select name="plan">{(plans.data as Plan[]).filter(p => p.is_active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <label>Amount (Rs)<input name="amount" type="number" min="0" required /></label>
              <label>Reference<input name="reference" placeholder="Transaction ID" /></label>
              <Submit confirm="Save this payment? The plan period will be extended.">Save</Submit>
            </form>
          </details>
        </div>
      ))}
      <div className="card"><h2>Plans</h2>{(plans.data as Plan[]).map(planFields)}{planFields()}</div>
      <div className="card"><h2>Open tickets</h2>
        {tickets.map(t => (
          <form key={t.id} action={replyTicket}>
            <p><b>{t.pharmacy}: {t.subject}</b><br />{t.message}</p>
            <input type="hidden" name="id" value={t.id} />
            <span className="inline"><input name="reply" required placeholder="Reply" style={{ width: '100%' }} /><Submit>Send</Submit></span>
          </form>
        ))}
        {!tickets.length && <p>No open tickets.</p>}
      </div>
      <form action={signOut}><Submit className="secondary">Logout</Submit></form>
    </main>
  )
}
