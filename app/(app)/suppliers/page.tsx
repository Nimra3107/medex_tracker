import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { addSupplier } from '@/app/actions-business'
import { Submit } from '@/app/ui'
import { rs } from '@/lib/format'

export default async function Suppliers({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { supabase, isAdmin } = await requireUser()
  if (!isAdmin) redirect('/dashboard')
  const { error } = await searchParams
  const { data, error: loadError } = await supabase.from('supplier_balances').select('*').order('name')
  if (loadError) throw new Error(loadError.message)
  return (
    <>
      <h1>Suppliers</h1>
      {error && <p className="error">{error}</p>}
      <p><Link href="/purchases"><button>+ New purchase</button></Link></p>
      <form action={addSupplier} className="card grid">
        <label>Name<input name="name" required /></label><label>Phone<input name="phone" /></label><Submit>Add supplier</Submit>
      </form>
      <div className="card scroll">
        <table>
          <thead><tr><th>Supplier</th><th>Phone</th><th>We owe</th></tr></thead>
          <tbody>{data.map(s => <tr key={s.id}><td><Link href={`/suppliers/${s.id}`}>{s.name}</Link></td><td>{s.phone}</td><td className={s.balance > 0 ? 'red' : ''}>{rs(s.balance)}</td></tr>)}</tbody>
        </table>
        {!data.length && <p>No suppliers yet.</p>}
      </div>
    </>
  )
}
