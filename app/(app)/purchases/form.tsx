'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createPurchase } from '@/app/actions-business'
import { addMedicineQuick } from '@/app/actions'
import { CategoryPicker } from '@/app/category-picker'
import { cap, formOf } from '@/lib/forms'
import { rs } from '@/lib/format'
import { PriceField } from '@/app/price-field'
import { pricePerTablet, type PriceUnit } from '@/lib/units'

type Med = { id: string; name: string; strength: string | null; units_per_strip: number; strips_per_box: number; category: string | null }
const NEW = '__new'
const blank = { newName: '', newCategory: 'Tablet', newStrength: '', newGeneric: '', newPerStrip: '1', newPerBox: '1', medicine_id: '', batch_no: '', expiry_date: '', boxes: '', bonus: '', cost: '', costUnit: 'box' as PriceUnit, discount: '', salePrice: '', saleUnit: 'tablet' as PriceUnit }
type Row = typeof blank

export default function Form({ isAdmin, suppliers, medicines: saved }: { isAdmin: boolean; suppliers: { id: string; name: string }[]; medicines: Med[] }) {
  const router = useRouter()
  // medicines created from this screen stay selectable even before the page data refreshes
  const [created, setCreated] = useState<Med[]>([])
  const medicines = [...saved, ...created.filter(c => !saved.some(m => m.id === c.id))]
  const [supplier, setSupplier] = useState('')
  const [billNo, setBillNo] = useState('')
  const [paid, setPaid] = useState('')
  const [method, setMethod] = useState('cash')
  const [rows, setRows] = useState<Row[]>([blank])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (i: number, key: keyof Row, value: string) => setRows(rs => rs.map((r, n) => n === i ? { ...r, [key]: value } : r))
  const isNew = (r: Row) => r.medicine_id === NEW
  const catOf = (r: Row) => isNew(r) ? r.newCategory : medicines.find(x => x.id === r.medicine_id)?.category
  const sizes = (r: Row) => {
    if (isNew(r)) return { perStrip: formOf(r.newCategory).strip ? Number(r.newPerStrip) || 1 : 1, stripsPerBox: Number(r.newPerBox) || 1 }
    const m = medicines.find(x => x.id === r.medicine_id)
    return { perStrip: m?.units_per_strip ?? 1, stripsPerBox: m?.strips_per_box ?? 1 }
  }
  // purchase price per tablet, from whatever unit the pharmacy typed it in
  const costTablet = (r: Row) => { const z = sizes(r); return pricePerTablet(Number(r.cost), r.costUnit, z.perStrip, z.stripsPerBox) }
  const total = rows.reduce((n, r) => { const z = sizes(r); return n + Number(r.boxes) * z.perStrip * z.stripsPerBox * costTablet(r) - Number(r.discount) }, 0)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMessage('')
    try {
      // new medicines are created first; the id is kept on the row so a retry never creates them twice
      const ready = [...rows]
      const extra: Med[] = []
      for (let i = 0; i < ready.length; i++) {
        if (!isNew(ready[i])) continue
        const n = ready[i]
        const made = await addMedicineQuick({ name: n.newName, category: n.newCategory, strength: n.newStrength, generic_name: n.newGeneric, units_per_strip: Number(n.newPerStrip), strips_per_box: Number(n.newPerBox) })
        if (made.error || !made.id) { setMessage(made.error ?? 'Could not save the medicine'); return }
        const z = sizes(n)
        extra.push({ id: made.id, name: n.newName, strength: n.newStrength || null, category: n.newCategory, units_per_strip: z.perStrip, strips_per_box: z.stripsPerBox })
        ready[i] = { ...n, medicine_id: made.id }
        setCreated(c => [...c, extra[extra.length - 1]])
        setRows(rs => rs.map((x, k) => k === i ? ready[i] : x))
      }
      const all = [...medicines, ...extra]
      const items = ready.map(r => {
        const m = all.find(x => x.id === r.medicine_id)
        if (!m) throw new Error('Select a medicine for every item')
        const perBox = m.units_per_strip * m.strips_per_box
        return {
          medicine_id: r.medicine_id, batch_no: r.batch_no, expiry_date: r.expiry_date,
          quantity: Number(r.boxes) * perBox, bonus: Number(r.bonus) * perBox,
          price: r.cost === '' ? null : Math.round(pricePerTablet(Number(r.cost), r.costUnit, m.units_per_strip, m.strips_per_box) * 10000) / 10000, discount: Number(r.discount),
          sale_price: r.salePrice === '' ? null : Math.round(pricePerTablet(Number(r.salePrice), r.saleUnit, m.units_per_strip, m.strips_per_box) * 100) / 100,
        }
      })
      const { error } = await createPurchase({ supplier, billNo, items, paid: Number(paid), method })
      if (!error) return router.push(isAdmin ? `/suppliers/${supplier}` : '/inventory?ok=Purchase%20saved')
      setMessage(error)
    } catch (err) {
      setMessage(err instanceof Error && err.message.startsWith('Select') ? err.message : 'No response from the server. Check Inventory and the supplier ledger before saving again.')
    } finally {
      setBusy(false)
    }
  }

  const field = (i: number, key: keyof Row, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) =>
    <label>{label}<input {...props} value={rows[i][key]} onChange={e => set(i, key, e.target.value)} /></label>

  return (
    <form onSubmit={save}>
      <h1>New purchase</h1>
      {message && <p className="error">{message}</p>}
      <div className="card grid">
        <label>Supplier<select required value={supplier} onChange={e => setSupplier(e.target.value)}><option value="">Select</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Supplier bill number<input value={billNo} onChange={e => setBillNo(e.target.value)} /></label>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="card grid">
          <label>Medicine<select required value={r.medicine_id} onChange={e => set(i, 'medicine_id', e.target.value)}><option value="">Select</option><option value={NEW}>+ New medicine (not in inventory yet)</option>{medicines.map(m => <option key={m.id} value={m.id}>{m.name} {m.strength}</option>)}</select></label>
          {isNew(r) && (
            <div className="stock-block">
              <h3>New medicine</h3>
              <div className="grid">
                {field(i, 'newName', 'Name', { required: true })}
                <CategoryPicker value={r.newCategory} onChange={v => set(i, 'newCategory', v)} />
                {field(i, 'newStrength', 'Strength', { placeholder: formOf(r.newCategory).strip ? '500mg' : '100ml' })}
                {field(i, 'newGeneric', 'Generic / salt', {})}
                {formOf(r.newCategory).strip
                  ? <>{field(i, 'newPerStrip', `${cap(formOf(r.newCategory).units)} per strip`, { type: 'number', min: 1, step: 1, required: true })}{field(i, 'newPerBox', 'Strips per box', { type: 'number', min: 1, step: 1, required: true })}</>
                  : field(i, 'newPerBox', `${cap(formOf(r.newCategory).units)} per box`, { type: 'number', min: 1, step: 1, required: true })}
              </div>
            </div>
          )}
          {field(i, 'batch_no', 'Batch', { required: true })}
          {field(i, 'expiry_date', 'Expiry', { required: true, type: 'date' })}
          {field(i, 'boxes', 'Boxes', { required: true, type: 'number', min: 1, step: 1 })}
          {field(i, 'bonus', 'Bonus boxes', { type: 'number', min: 0, step: 1 })}
          <PriceField category={catOf(r)} label="Purchase price (optional)" step="0.0001" sizes={sizes(r)} value={r.cost} unit={r.costUnit}
            onChange={(v, u) => setRows(rs => rs.map((x, n) => n === i ? { ...x, cost: v, costUnit: u } : x))} />
          {field(i, 'discount', 'Discount on this item (Rs)', { type: 'number', min: 0, step: '0.01' })}
          <PriceField category={catOf(r)} label="Sale price (optional)" sizes={sizes(r)} value={r.salePrice} unit={r.saleUnit}
            onChange={(v, u) => setRows(rs => rs.map((x, n) => n === i ? { ...x, salePrice: v, saleUnit: u } : x))} />
          {rows.length > 1 && <button type="button" className="danger" onClick={() => setRows(rs => rs.filter((_, n) => n !== i))}>Remove</button>}
        </div>
      ))}
      <p className="muted">Quantity is entered in boxes. Both prices are optional (for bulk buying): leave them empty and add the amount as an expense instead, or type the sale price at billing. Prices can be typed per piece (tablet, bottle...), per strip (tablets and capsules) or per box, and are saved per piece.</p>
      <p><button type="button" className="secondary" onClick={() => setRows(rs => [...rs, blank])}>+ Add another item</button></p>
      <div className="card grid">
        <div className="big">Total: {rs(total)}</div>
        <label>Paid now (Rs)<input type="number" min="0" step="0.01" value={paid} onChange={e => setPaid(e.target.value)} /></label>
        <label>Payment method<select value={method} onChange={e => setMethod(e.target.value)}><option value="cash">Cash</option><option value="bank">Bank</option></select></label>
        <button disabled={busy}>{busy ? 'Please wait...' : 'Save purchase'}</button>
      </div>
    </form>
  )
}
