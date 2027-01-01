import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { day, todayPK } from '@/lib/format'
import Export from './export'

export default async function Reports({ searchParams }: { searchParams: Promise<{ type?: string; from?: string; to?: string }> }) {
  const { supabase, isAdmin, can } = await requireUser()
  if (!can('reports')) redirect('/dashboard')
  const params = await searchParams
  const today = todayPK()
  const from = day(params.from, `${today.slice(0, 8)}01`), to = day(params.to, today)
  const types: Record<string, string> = {
    sales: 'Sales (daily)', items: 'Item wise sales', company: 'Company wise sales', staff: 'Staff wise sales',
    stock: 'Stock value (today)', expiry: 'Expiry', expenses: 'Expenses', ...(isAdmin ? { purchases: 'Purchases' } : {}),
  }
  const type = params.type && Object.hasOwn(types, params.type) ? params.type : 'sales'
  const { data, error } = await supabase.rpc('report', { p_type: type, p_from: from, p_to: to })
  if (error) throw new Error(error.message)
  const rows = data as Record<string, unknown>[]
  const keys = rows[0] ? Object.keys(rows[0]) : []
  return (
    <>
      <h1>{types[type]}</h1>
      <p>{from} to {to}{(type === 'items' || type === 'company') && ' · amounts are before the bill discount'}</p>
      <form className="card grid no-print">
        <label>Report<select name="type" defaultValue={type}>{Object.entries(types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>From<input type="date" name="from" defaultValue={from} /></label>
        <label>To<input type="date" name="to" defaultValue={to} /></label>
        <button>Show</button>
      </form>
      <p><Export rows={rows} name={`${type}-${from}-${to}`} /></p>
      <div className="card scroll">
        <table>
          <thead><tr>{keys.map(k => <th key={k}>{k.replaceAll('_', ' ')}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{keys.map(k => <td key={k}>{String(r[k] ?? '')}</td>)}</tr>)}</tbody>
        </table>
        {!rows.length && <p>No data for this period.</p>}
      </div>
    </>
  )
}
