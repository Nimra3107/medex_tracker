import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { addBatch, updatePrice, setCost, deleteBatch, updateMedicine, deleteMedicine, updateBatch } from '@/app/actions'
import { writeOff } from '@/app/actions-business'
import { Submit } from '@/app/ui'
import { EditPrice, PriceField } from '@/app/price-field'
import { StockQty } from '@/app/stock-qty'
import { MedicineForm } from '@/app/medicine-form'
import { cap, formOf } from '@/lib/forms'

export default async function Medicine({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string; edit?: string }> }) {
  const { id } = await params
  const { error, ok, edit } = await searchParams
  const { supabase, isAdmin, can } = await requireUser()
  const { data: med } = await supabase.from('medicines').select('*').eq('id', id).maybeSingle()
  if (!med) notFound()
  const { data: batches, error: loadError } = await supabase.from('batches').select('*').eq('medicine_id', id).order('expiry_date')
  if (loadError) throw new Error(loadError.message)
  // This query never runs for staff, and the database blocks it as well
  const costs = new Map<string, number>()
  if (isAdmin && batches.length) {
    const { data } = await supabase.from('batch_costs').select('*').in('batch_id', batches.map(b => b.id))
    data?.forEach(c => costs.set(c.batch_id, c.purchase_price))
  }
  const form = formOf(med.category)
  const sizes = { perStrip: med.units_per_strip, stripsPerBox: med.strips_per_box }
  const hidden = (batchId: string) => (<><input type="hidden" name="id" value={batchId} /><input type="hidden" name="medicine_id" value={id} /></>)
  return (
    <>
      <p><Link href="/inventory" className="btn secondary">← Back to inventory</Link></p>
      <h1>{med.name} {med.strength}</h1>
      <p>{form.strip ? `1 box = ${med.strips_per_box} strips, 1 strip = ${med.units_per_strip} ${form.units}.` : `1 box = ${med.strips_per_box * med.units_per_strip} ${form.units}.`} Prices are stored per {form.unit}. When you type a price you can choose the unit.</p>
      {batches.some(b => b.quantity > 0 && b.sale_price === null) && <p className="error">Some batches have no sale price yet. Type it at billing, or set it in the table below.</p>}
      {error && <p className="error">{error}</p>}
      {ok && <p className="okbox">{ok}</p>}
      {(can('price_edit') || can('delete')) && (
        <details className="card" open={edit === '1'}>
          <summary><b>Edit or delete this medicine</b></summary>
          {can('price_edit') && (
            <MedicineForm action={updateMedicine} med={med} submit="Save changes" />
          )}
          {can('delete') && (
            <form action={deleteMedicine}>
              <input type="hidden" name="id" value={id} />
              <p className="muted">Deleting removes this medicine and its batches. It is blocked if the medicine already has sales or purchases.</p>
              <Submit className="danger" confirm={`Delete ${med.name}? This cannot be undone.`}>Delete medicine</Submit>
            </form>
          )}
        </details>
      )}
      {can('inventory_add') && (
        <form action={addBatch} className="card grid">
          <input type="hidden" name="medicine_id" value={id} />
          <label>Batch number<input name="batch_no" required /></label>
          <label>Expiry date<input name="expiry_date" type="date" required /></label>
          <StockQty category={med.category} perStrip={med.units_per_strip} perBox={med.strips_per_box} />
          <PriceField name="sale_price" label="Sale price (optional)" sizes={sizes} category={med.category} remember="sale" />
          {isAdmin && <PriceField name="cost" label="Purchase price (optional)" step="0.0001" sizes={sizes} category={med.category} remember="cost" />}
          <Submit>Add stock</Submit>
        </form>
      )}
      <div className="card scroll">
        <table>
          <thead><tr><th>Batch</th><th>Expiry</th><th>{cap(form.units)}</th><th>Sale price</th>{isAdmin && <th>Purchase price</th>}{isAdmin && <th>Damaged / expired</th>}<th /></tr></thead>
          <tbody>
            {batches.map(b => (
              <tr key={b.id}>
                {can('price_edit') ? (
                  <td colSpan={2}>
                    <form id={`batch-${b.id}`} action={updateBatch} className="inline">{hidden(b.id)}
                      <input name="batch_no" required defaultValue={b.batch_no} style={{ width: 110 }} aria-label="Batch number" />
                      <input name="expiry_date" type="date" required defaultValue={b.expiry_date} aria-label="Expiry date" />
                      <Submit>Save</Submit>
                    </form>
                  </td>
                ) : <><td>{b.batch_no}</td><td>{b.expiry_date}</td></>}<td>{b.quantity}</td>
                <td>{can('price_edit') ? (
                  <form action={updatePrice} className="inline">{hidden(b.id)}<EditPrice category={med.category} name="sale_price" perTablet={b.sale_price === null ? null : Number(b.sale_price)} perStrip={med.units_per_strip} stripsPerBox={med.strips_per_box} /><Submit>Save</Submit></form>
                ) : b.sale_price === null ? <span className="red">Price not set</span> : `${Number(b.sale_price).toFixed(2)} per ${form.unit}`}</td>
                {isAdmin && <td><form action={setCost} className="inline">{hidden(b.id)}<EditPrice category={med.category} name="cost" step="0.0001" required placeholder="Not set" perTablet={costs.get(b.id) ?? null} perStrip={med.units_per_strip} stripsPerBox={med.strips_per_box} /><Submit>Save</Submit></form></td>}
                {isAdmin && <td>{b.quantity > 0 && <form action={writeOff} className="inline">{hidden(b.id)}<input name="qty" type="number" min="1" max={b.quantity} required placeholder={cap(form.units)} /><input name="reason" required placeholder="Reason" /><Submit className="danger" confirm="Remove from stock?">Write off</Submit></form>}</td>}
                <td>{can('delete') && <form action={deleteBatch}>{hidden(b.id)}<Submit className="danger" confirm="Delete this batch?">Delete</Submit></form>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!batches.length && <p>No stock yet.</p>}
      </div>
      <p><Link href="/inventory" className="btn secondary">← Back to inventory</Link></p>
    </>
  )
}
