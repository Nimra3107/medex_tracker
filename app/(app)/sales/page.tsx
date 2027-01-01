import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { dateTime, rs } from '@/lib/format'

export default async function Sales({ searchParams }: { searchParams: Promise<{ no?: string; q?: string }> }) {
  const { supabase, can } = await requireUser()
  if (!can('sale') && !can('return') && !can('reports')) redirect('/dashboard')
  const { no = '', q = '' } = await searchParams
  const term = (q || no).replace(/[,()%*\\"]/g, ' ').trim()
  let query = supabase.from('sales').select('*, returns(refund)').order('created_at', { ascending: false }).limit(100)
  if (/^\d{1,9}$/.test(term)) query = query.or(`invoice_no.eq.${Number(term)},customer_phone.ilike.%${term}%`)
  else if (term) query = query.or(`customer_name.ilike.%${term}%,customer_phone.ilike.%${term}%`)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return (
    <>
      <h1>Bills</h1>
      <p>To return something, find the customer's bill and press <b>Return</b>.</p>
      <form className="card inline"><input name="q" defaultValue={term} placeholder="Invoice number, customer name or phone" style={{ width: '100%' }} /><button>Search</button></form>
      <div className="card scroll">
        <table>
          <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Staff</th><th>Total</th><th>Returned</th><th>Net</th><th /></tr></thead>
          <tbody>
            {data.map(s => {
              const back = (s.returns as { refund: number }[]).reduce((n, r) => n + Number(r.refund), 0)
              return (
              <tr key={s.id}>
                <td><Link href={`/sales/${s.id}`}>#{s.invoice_no}</Link></td>
                <td>{dateTime(s.created_at)}</td><td>{s.customer_name}</td><td>{s.cashier_name}</td><td>{rs(s.total)}</td>
                <td className={back > 0 ? 'red' : 'muted'}>{back > 0 ? `-${rs(back)}` : '-'}</td>
                <td><b>{rs(s.total - back)}</b></td>
                <td>{can('return') && <Link href={`/sales/${s.id}#return`} className="btn secondary">Return</Link>}</td>
              </tr>
            )})}
          </tbody>
        </table>
        {!data.length && <p>No bills found.</p>}
      </div>
    </>
  )
}
