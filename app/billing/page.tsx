import { LockedNav } from '@/app/locked-shell'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { signOut } from '@/app/actions'
import { addTicket, submitPayment } from '@/app/actions-saas'
import { Submit } from '@/app/ui'
import { dateTime, rs } from '@/lib/format'

type Plan = { id: string; name: string; price: number; months: number; staff_limit: number | null }
type Method = { id: string; label: string; instructions: string }
type Pay = { id: string; created_at: string; amount: number; method: string | null; transaction_ref: string | null; status: string; review_note: string | null; paid_until: string | null; reference: string | null }

const badge = (s: string) => <span className={`pill pill-${s}`}>{s === 'pending' ? 'Under review' : s === 'approved' ? 'Approved' : 'Rejected'}</span>

export default async function Billing({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { supabase, profile } = await getSession()
  if (!profile) redirect('/setup')
  const { error, ok } = await searchParams
  const { data: sub, error: loadError } = await supabase.rpc('my_subscription')
  if (loadError) throw new Error(loadError.message)
  const owner = profile.role === 'admin' && profile.is_active
  const [plans, methods, payments, tickets] = await Promise.all([
    supabase.from('plans').select('*').eq('is_active', true).order('months'),
    supabase.from('payment_methods').select('id,label,instructions').eq('is_active', true).order('sort_order'),
    supabase.from('subscription_payments').select('*').order('created_at', { ascending: false }),
    supabase.from('tickets').select('*').order('created_at', { ascending: false }).limit(20),
  ])
  const planList = (plans.data ?? []) as Plan[]
  const methodList = (methods.data ?? []) as Method[]
  const payList = (payments.data ?? []) as Pay[]
  const pending = payList.find(p => p.status === 'pending')
  const base = planList.find(p => p.months === 1 && p.price > 0)
  const state = sub.status === 'suspended' ? 'Suspended' : !sub.live ? 'Expired' : sub.plan ? 'Active' : 'Free access'
  return (
    <div className="shell">
    {!sub.live && <LockedNav supabase={supabase} profile={profile} name={sub.name} />}
    <main>
      <div className="bill-head">
        <div>
          <h1>{sub.name}: Subscription</h1>
          <p className="muted">Choose a plan and pay. Your access is activated once we verify the payment.</p>
        </div>
        <form action={signOut}><Submit className="secondary">Logout</Submit></form>
      </div>
      {error && <p className="error">{error}</p>}
      {ok && <p className="okbox">{ok}</p>}

      <div className="card bill-state">
        <div>
          <p className={sub.live ? 'big' : 'big red'}>{state}</p>
          <p>{sub.plan ?? 'No plan yet'} · valid until <b>{sub.paid_until}</b>{sub.live && ` (${sub.days_left} days left)`}</p>
          {!sub.live && <p className="muted">Your data is safe. {owner ? 'Choose a plan and pay below. Your access starts as soon as the payment is approved.' : 'Please contact your pharmacy owner.'}</p>}
        </div>
        {sub.live && <Link href="/dashboard"><button>Open dashboard</button></Link>}
      </div>

      {owner && (
        <>
          {pending ? (
            <div className="card waiting">
              <h2>Payment under review</h2>
              <p>We received <b>{rs(pending.amount)}</b> via {pending.method} (ID <b>{pending.transaction_ref}</b>) on {dateTime(pending.created_at)}. Your plan starts as soon as an admin approves it.</p>
            </div>
          ) : (
            <form action={submitPayment} className="card">
              <h2>1. Choose your plan</h2>
              <div className="plans">
                {planList.map((p, i) => {
                  const save = base && p.months > 1 && p.price > 0 ? Math.round((1 - p.price / p.months / base.price) * 100) : 0
                  return (
                    <label key={p.id} className="plan">
                      <input type="radio" name="plan" value={p.id} defaultChecked={i === 0} required disabled={p.price <= 0} />
                      <span className="plan-in">
                        <b>{p.name}</b>
                        {save > 0 && <em>Save {save}%</em>}
                        <strong>{p.price > 0 ? rs(p.price) : 'Contact us'}</strong>
                        <small>{p.months === 1 ? 'per month' : `for ${p.months} months`} · {p.staff_limit ?? 'Unlimited'} staff</small>
                      </span>
                    </label>
                  )
                })}
              </div>

              <h2>2. Pay with</h2>
              {methodList.length ? (
                <div className="methods">
                  {methodList.map((m, i) => (
                    <label key={m.id} className="method">
                      <input type="radio" name="method" value={m.label} defaultChecked={i === 0} required />
                      <span className="plan-in"><b>{m.label}</b><small style={{ whiteSpace: 'pre-line' }}>{m.instructions || 'Ask support for the details.'}</small></span>
                    </label>
                  ))}
                </div>
              ) : <p className="muted">No payment method is available yet. Please contact support below.</p>}

              <h2>3. Confirm the payment</h2>
              <p className="muted">Send the amount using the details above, then enter the transaction ID from your receipt or SMS.</p>
              <div className="grid">
                <label>Transaction ID<input name="reference" required placeholder="e.g. 4821937465" /></label>
                <label>Note (optional)<input name="note" maxLength={1000} placeholder="Sender name or number" /></label>
              </div>
              <p><Submit>Submit payment for approval</Submit></p>
            </form>
          )}

          <div className="card"><h2>Payment history</h2>
            {payList.length ? payList.map(p => (
              <div key={p.id} className="result">
                <span>{dateTime(p.created_at)} · {p.method ?? 'Manual'} {p.transaction_ref && `· ${p.transaction_ref}`} {p.paid_until && `· valid until ${p.paid_until}`}
                  {p.review_note && <><br /><small className="muted">{p.status === 'rejected' ? 'Reason: ' : 'Note: '}{p.review_note}</small></>}</span>
                <span>{badge(p.status)} <b>{rs(p.amount)}</b></span>
              </div>
            )) : <p className="muted">No payments yet.</p>}
          </div>

          <form action={addTicket} className="card">
            <h2>Support</h2>
            <label>Subject<input name="subject" required /></label>
            <label>Message<textarea name="message" required maxLength={4000} rows={4} /></label>
            <p><Submit>Send</Submit></p>
          </form>
          {tickets.data?.map(t => <div key={t.id} className="card"><b>{t.subject}</b> ({t.status === 'open' ? 'open' : 'answered'})<p>{t.message}</p>{t.reply && <p><b>Reply:</b> {t.reply}</p>}</div>)}
        </>
      )}
    </main>
    </div>
  )
}
