import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { EXPIRY_OPTIONS, expiryDays } from '@/lib/expiry'
import { todayPK } from '@/lib/format'
import { formOf } from '@/lib/forms'
import { addDays } from '@/lib/reminders'
import { setExpiryDays } from './actions'

export default async function Alerts() {
  const { supabase, can } = await requireUser()
  if (!can('alerts_view')) redirect('/dashboard')
  const days = await expiryDays()
  const today = todayPK()
  const [expiring, low] = await Promise.all([
    supabase.from('batches').select('id, medicine_id, batch_no, expiry_date, quantity, medicines(name, strength, generic_name, category, company, rack)')
      .gt('quantity', 0).lte('expiry_date', addDays(today, days)).order('expiry_date'),
    supabase.from('low_stock').select('*').order('name'),
  ])
  if (expiring.error || low.error) throw new Error((expiring.error ?? low.error)!.message)
  type Med = { name: string; strength: string | null; generic_name: string | null; category: string | null; company: string | null; rack: string | null }
  const rows = (expiring.data as unknown as { id: string; medicine_id: string; batch_no: string; expiry_date: string; quantity: number; medicines: Med }[])
    .map(b => ({ ...b, left: Math.round((Date.parse(b.expiry_date) - Date.parse(today)) / 86400000) }))
  const expired = rows.filter(b => b.left <= 0).length
  const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`
  const status = (d: number) => d < 0 ? `Expired ${plural(-d)} ago` : d === 0 ? 'Expired today' : `${plural(d)} left`
  return (
    <>
      <h1>Alerts</h1>
      <div className="card scroll">
        <h2>Expiry</h2>
        <form action={setExpiryDays} className="row-actions">
          <span>Show medicines expiring within:</span>
          {EXPIRY_OPTIONS.map(o => <button key={o} name="days" value={o} className={o === days ? '' : 'secondary'} aria-pressed={o === days}>{o} days</button>)}
        </form>
        <p className="muted">{expired} expired · {rows.length - expired} expiring within {days} days</p>
        <table>
          <thead><tr><th>Medicine</th><th>Rack</th><th>Batch</th><th>Expiry date</th><th>Time left</th><th>Quantity</th></tr></thead>
          <tbody>
            {rows.map(b => (
              <tr key={b.id}>
                <td>
                  <Link href={`/inventory/${b.medicine_id}`}><b>{b.medicines.name} {b.medicines.strength}</b></Link>
                  <div className="muted">{[b.medicines.generic_name, b.medicines.category, b.medicines.company].filter(Boolean).join(' · ')}</div>
                </td>
                <td>{b.medicines.rack ? <b>{b.medicines.rack}</b> : <span className="muted">Not set</span>}</td>
                <td>{b.batch_no}</td><td>{b.expiry_date}</td>
                <td className={b.left <= 30 ? 'red' : 'yellow'}>{status(b.left)}</td>
                <td>{b.quantity} {formOf(b.medicines.category).units}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>No medicine is expired or expiring within {days} days.</p>}
      </div>
      <div className="card scroll">
        <h2>Low stock</h2>
        <table>
          <thead><tr><th>Medicine</th><th>Stock</th><th>Limit</th></tr></thead>
          <tbody>
            {low.data.map(m => (
              <tr key={m.id}><td><Link href={`/inventory/${m.id}`}>{m.name}</Link></td><td className="red">{m.stock}</td><td>{m.low_stock_limit}</td></tr>
            ))}
          </tbody>
        </table>
        {!low.data.length && <p>Nothing is low on stock.</p>}
      </div>
    </>
  )
}
