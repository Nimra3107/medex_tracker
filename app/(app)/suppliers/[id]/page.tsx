import { en } from '@/lib/messages'
import { notFound, redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { paySupplier, returnToSupplier } from '@/app/actions-business'
import { Submit } from '@/app/ui'
import { dateTime, rs } from '@/lib/format'

type Item = { id: string; quantity: number; bonus: number; amount: number; batches: { batch_no: string; quantity: number; medicines: { name: string } } }

export default async function Supplier({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { supabase, isAdmin } = await requireUser()
  if (!isAdmin) redirect('/dashboard')
  const { id } = await params
  const { error } = await searchParams
  const { data: supplier } = await supabase.from('supplier_balances').select('*').eq('id', id).maybeSingle()
  if (!supplier) notFound()
  const [purchases, entries] = await Promise.all([
    supabase.from('purchases').select('*, purchase_items(id, quantity, bonus, amount, batches(batch_no, quantity, medicines(name)))').eq('supplier_id', id).order('created_at', { ascending: false }).limit(50),
    supabase.from('supplier_entries').select('*').eq('supplier_id', id).order('created_at', { ascending: false }).limit(100),
  ])
  if (purchases.error || entries.error) throw new Error((purchases.error ?? entries.error)!.message)
  return (
    <>
      <h1>{supplier.name}</h1>
      <p className="big">We owe: {rs(supplier.balance)}</p>
      {error && <p className="error">{error}</p>}
      <form action={paySupplier} className="card grid">
        <input type="hidden" name="supplier_id" value={id} />
        <label>Payment (Rs)<input name="amount" type="number" min="0.01" step="0.01" required /></label>
        <label>Payment method<select name="method"><option value="cash">Cash</option><option value="bank">Bank</option></select></label>
        <label>Note<input name="note" /></label>
        <Submit>Save payment</Submit>
      </form>
      <div className="card scroll">
        <h2>Payments and returns</h2>
        <table><tbody>{entries.data.map(e => <tr key={e.id}><td>{dateTime(e.created_at)}</td><td>{e.kind === 'payment' ? `Payment (${e.method})` : 'Return'}</td><td>{e.note && en(e.note)}</td><td>{rs(e.amount)}</td></tr>)}</tbody></table>
      </div>
      {purchases.data.map(p => (
        <div key={p.id} className="card">
          <h2>{dateTime(p.created_at)} · Bill {p.bill_no ?? '-'} · {rs(p.total)}</h2>
          {(p.purchase_items as unknown as Item[]).map(i => (
            <form key={`${i.id}-${i.batches.quantity}`} action={returnToSupplier} className="result">
              <input type="hidden" name="supplier_id" value={id} /><input type="hidden" name="item_id" value={i.id} />
              <span>{i.batches.medicines.name} · batch {i.batches.batch_no} · {i.quantity} + {i.bonus} bonus · {rs(i.amount)} · stock {i.batches.quantity}</span>
              {i.batches.quantity > 0 && <span className="inline"><input name="qty" type="number" min="1" max={i.batches.quantity} required placeholder="Tablets" /><Submit className="danger" confirm="Return to supplier?">Return</Submit></span>}
            </form>
          ))}
        </div>
      ))}
    </>
  )
}
