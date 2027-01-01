import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { addMedicine, deleteMedicine } from '@/app/actions'
import { Submit } from '@/app/ui'
import { formOf } from '@/lib/forms'
import { MedicineForm } from '@/app/medicine-form'

export default async function Inventory({ searchParams }: { searchParams: Promise<{ q?: string; error?: string; ok?: string }> }) {
  const { supabase, can, isAdmin } = await requireUser()
  const { q = '', error, ok } = await searchParams
  let query = supabase.from('medicine_stock').select('*').order('name').limit(100)
  const term = q.replace(/[,()%*\\"]/g, ' ').trim()
  if (term) query = query.or(`name.ilike.%${term}%,generic_name.ilike.%${term}%,barcode.eq.${term}`)
  const { data, error: loadError } = await query
  if (loadError) throw new Error(loadError.message)
  // batch numbers of the medicines shown (earliest expiry first)
  const batchesOf = new Map<string, { batch_no: string; expiry_date: string; sale_price: number | null }[]>()
  if (data.length) {
    const { data: rows } = await supabase.from('batches').select('medicine_id,batch_no,expiry_date,sale_price').in('medicine_id', data.map(m => m.id)).gt('quantity', 0).order('expiry_date')
    rows?.forEach(b => batchesOf.set(b.medicine_id, [...(batchesOf.get(b.medicine_id) ?? []), b]))
  }
  return (
    <>
      <h1>Inventory</h1>
      {error && <p className="error">{error}</p>}
      {ok && <p className="okbox">{ok}</p>}
      {can('inventory_add') && (
        <details className="card">
          <summary><b>+ New medicine</b></summary>
          <MedicineForm action={addMedicine} withStock isAdmin={isAdmin} submit="Save medicine" />
        </details>
      )}
      <form className="card inline"><input name="q" defaultValue={q} placeholder="Name, salt or barcode" style={{ width: '100%' }} /><button>Search</button></form>
      <div className="card scroll">
        <table>
          <thead><tr><th>Medicine</th><th>Category</th><th>Batch</th><th>Salt</th><th>Rack</th><th>Stock</th><th /></tr></thead>
          <tbody>
            {data.map(m => (
              <tr key={m.id}>
                <td><Link href={`/inventory/${m.id}`}>{m.name} {m.strength}</Link></td>
                <td>{m.category}</td><td>{(batchesOf.get(m.id) ?? []).map(b => <div key={b.batch_no + b.expiry_date}>{b.batch_no} <span className="muted">· exp {b.expiry_date.slice(0, 7)}</span>{b.sale_price === null && <span className="red"> · no price</span>}</div>)}</td><td>{m.generic_name}</td><td>{m.rack}</td>
                <td className={m.stock <= m.low_stock_limit ? 'red' : ''}>{m.stock} <span className="muted">{formOf(m.category).units}</span></td>
                <td>
                  <span className="row-actions">
                    {can('price_edit') && <Link href={`/inventory/${m.id}?edit=1`} className="btn secondary">Edit</Link>}
                    {can('delete') && (
                      <form action={deleteMedicine}><input type="hidden" name="id" value={m.id} />
                        <Submit className="danger" confirm={`Delete ${m.name}? This cannot be undone.`}>Delete</Submit></form>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.length && <p>No medicines found.</p>}
      </div>
    </>
  )
}
