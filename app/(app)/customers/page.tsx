import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { addCustomer, refillDone } from '@/app/actions-business'
import { Submit } from '@/app/ui'
import { rs, todayPK, waLink } from '@/lib/format'

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; error?: string }> }) {
  const { supabase, can } = await requireUser()
  if (!can('sale') && !can('reports')) redirect('/dashboard')
  const { q = '', error } = await searchParams
  let query = supabase.from('customer_balances').select('*').order('name').limit(200)
  const term = q.replace(/[,()%*\\"]/g, ' ').trim()
  if (term) query = query.or(`name.ilike.%${term}%,phone.ilike.%${term}%`)
  const [list, due, owing] = await Promise.all([
    query,
    supabase.from('customers').select('*').lte('refill_date', todayPK()).order('refill_date'),
    supabase.from('customer_balances').select('*').gt('balance', 0).order('balance', { ascending: false }),
  ])
  const failed = list.error ?? due.error ?? owing.error
  if (failed) throw new Error(failed.message)
  const { data: shop } = await supabase.from('pharmacies').select('name').single()
  return (
    <>
      <h1>Customers</h1>
      {error && <p className="error">{error}</p>}
      {can('sale') && (
        <form action={addCustomer} className="card grid">
          <label>Name<input name="name" required /></label><label>Phone<input name="phone" inputMode="tel" /></label><Submit>Add customer</Submit>
        </form>
      )}
      {due.data!.length > 0 && (
        <div className="card"><h2>Refill reminders</h2>
          {due.data!.map(c => (
            <div key={c.id} className="result">
              <span><Link href={`/customers/${c.id}`}>{c.name}</Link> · {c.refill_note} · {c.refill_date}</span>
              <span className="inline">
                <a href={waLink(c.phone, `Hello ${c.name}, your medicine refill is due. ${shop?.name}`)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                {can('sale') && <form action={refillDone}><input type="hidden" name="customer_id" value={c.id} /><Submit>Done (+30 days)</Submit></form>}
              </span>
            </div>
          ))}
        </div>
      )}
      {owing.data!.length > 0 && (
        <div className="card"><h2>Credit reminders</h2>
          {owing.data!.map(c => (
            <div key={c.id} className="result">
              <span><Link href={`/customers/${c.id}`}>{c.name}</Link> · <b className="red">{rs(c.balance)}</b></span>
              <a href={waLink(c.phone, `Hello ${c.name}, you have an outstanding balance of ${rs(c.balance)}. Thank you. ${shop?.name}`)} target="_blank" rel="noopener noreferrer">WhatsApp reminder</a>
            </div>
          ))}
        </div>
      )}
      <form className="card inline"><input name="q" defaultValue={q} placeholder="Name or phone" style={{ width: '100%' }} /><button>Search</button></form>
      <div className="card scroll">
        <table>
          <thead><tr><th>Name</th><th>Phone</th><th>Credit</th></tr></thead>
          <tbody>{list.data!.map(c => <tr key={c.id}><td><Link href={`/customers/${c.id}`}>{c.name}</Link></td><td>{c.phone}</td><td>{rs(c.balance)}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  )
}
