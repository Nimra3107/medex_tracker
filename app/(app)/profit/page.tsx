import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { closeCash } from '@/app/actions-business'
import { ClosingForm } from './closing-form'
import { day, rs, todayPK } from '@/lib/format'

export default async function Profit({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; error?: string }> }) {
  const { supabase, isAdmin } = await requireUser()
  if (!isAdmin) redirect('/dashboard')
  const params = await searchParams
  const today = todayPK()
  const from = day(params.from, `${today.slice(0, 8)}01`), to = day(params.to, today)
  const [pl, cash, closings] = await Promise.all([
    supabase.rpc('profit_loss', { p_from: from, p_to: to }),
    supabase.rpc('expected_cash', { p_day: today }),
    supabase.from('cash_closings').select('*').order('day', { ascending: false }).limit(31),
  ])
  const failed = pl.error ?? cash.error ?? closings.error
  if (failed) throw new Error(failed.message)
  const p = pl.data as Record<string, number>
  const year = today.slice(0, 4)
  const todays = closings.data!.find(c => c.day === today)
  return (
    <>
      <h1>Profit / Loss</h1>
      {params.error && <p className="error">{params.error}</p>}
      <p className="inline no-print"><a href={`?from=${today}&to=${today}`}>Today</a> <a href={`?from=${today.slice(0, 8)}01&to=${today}`}>This month</a> <a href={`?from=${year}-01-01&to=${today}`}>This year</a></p>
      <form className="card grid no-print">
        <label>From<input type="date" name="from" defaultValue={from} /></label>
        <label>To<input type="date" name="to" defaultValue={to} /></label>
        <button>Show</button>
      </form>
      {p.units_without_cost > 0 && <p className="error">The purchase price is missing for {p.units_without_cost} tablets, so profit looks higher than it really is. Enter the prices in Inventory.</p>}
      <div className="card">
        <table><tbody>
          {[['Sales', p.sales], ['Returns', -p.refunds], ['Cost of medicines sold', -p.cost], ['Expenses', -p.expenses], ['Expired / damaged stock', -p.stock_loss]].map(([label, v]) => <tr key={label}><td>{label}</td><td>{rs(Number(v))}</td></tr>)}
          <tr><td><b>{p.profit >= 0 ? 'Profit' : 'Loss'}</b></td><td className={p.profit >= 0 ? 'big' : 'big red'}>{rs(p.profit)}</td></tr>
        </tbody></table>
      </div>
      {Number(p.purchases) > 0 && <p className="okbox">Medicine purchases recorded as expenses in this period: <b>{rs(Number(p.purchases))}</b>. This is not taken from profit again: the cost of medicine is counted when it is sold. Enter the purchase price of those batches (Inventory) so the profit is accurate.</p>}
      <ClosingForm action={closeCash} day={today} taken={Number(cash.data)} opening={todays ? Number(todays.opening) : undefined} counted={todays ? Number(todays.counted) : undefined} />
      <div className="card scroll">
        <table>
          <thead><tr><th>Day</th><th>Opening</th><th>Expected</th><th>Counted</th><th>Difference</th><th>Note</th></tr></thead>
          <tbody>{closings.data!.map(c => <tr key={c.day}><td>{c.day}</td><td>{rs(c.opening)}</td><td>{rs(c.expected)}</td><td>{rs(c.counted)}</td><td className={c.counted - c.expected < 0 ? 'red' : ''}>{rs(c.counted - c.expected)}</td><td>{c.note}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  )
}
