'use client'

import { useState, useTransition } from 'react'
import { PriceField } from '@/app/price-field'
import { StockQty } from '@/app/stock-qty'
import { CategoryPicker } from '@/app/category-picker'
import { cap, formOf } from '@/lib/forms'

type Med = {
  id?: string; name?: string; generic_name?: string | null; company?: string | null; category?: string | null; strength?: string | null
  rack?: string | null; barcode?: string | null; units_per_strip?: number; strips_per_box?: number; low_stock_limit?: number
}

/** New / edit medicine form. The category decides which packaging and quantity fields are shown. */
export function MedicineForm({ action, med, withStock, isAdmin, submit }: {
  action: (f: FormData) => void | Promise<void>; med?: Med; withStock?: boolean; isAdmin?: boolean; submit: string
}) {
  const [category, setCategory] = useState(med ? (med.category ?? '') : 'Tablet')
  const [perStrip, setPerStrip] = useState(String(med?.units_per_strip ?? 1))
  const [perBox, setPerBox] = useState(String(med?.strips_per_box ?? 1))
  const [pending, start] = useTransition()
  const f = formOf(category)
  return (
    // submitted by hand: React resets a <form action> afterwards, which wiped batch and expiry after an error
    <form className="grid" onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); start(async () => { await action(data) }) }}>
      {med?.id && <input type="hidden" name="id" value={med.id} />}
      <label>Name<input name="name" required defaultValue={med?.name ?? ''} /></label>
      <CategoryPicker value={category} onChange={setCategory} />
      <input type="hidden" name="category" value={category} />
      <label>Generic / salt<input name="generic_name" defaultValue={med?.generic_name ?? ''} /></label>
      <label>Company<input name="company" defaultValue={med?.company ?? ''} /></label>
      <label>Strength<input name="strength" placeholder={f.strip ? '500mg' : '100ml'} defaultValue={med?.strength ?? ''} /></label>
      <label>Rack number<input name="rack" defaultValue={med?.rack ?? ''} /></label>
      <label>Barcode<input name="barcode" defaultValue={med?.barcode ?? ''} /></label>
      {f.strip ? (
        <>
          <label>{cap(f.units)} per strip<input name="units_per_strip" type="number" min="1" value={perStrip} onChange={e => setPerStrip(e.target.value)} /></label>
          <label>Strips per box<input name="strips_per_box" type="number" min="1" value={perBox} onChange={e => setPerBox(e.target.value)} /></label>
        </>
      ) : (
        <>
          <input type="hidden" name="units_per_strip" value="1" />
          <label>{cap(f.units)} per box<input name="strips_per_box" type="number" min="1" value={perBox} onChange={e => setPerBox(e.target.value)} /></label>
        </>
      )}
      <label>Low stock limit ({f.units})<input name="low_stock_limit" type="number" min="0" defaultValue={med?.low_stock_limit ?? 0} /></label>
      {withStock && (
        <div className="stock-block">
          <h3>Opening stock <span className="muted">(optional, you can also add it later)</span></h3>
          <p className="muted">Enter the quantity using the pack sizes above. Prices are optional: leave them empty if you do not know them yet (you can type the price when you sell). Type each price {f.strip ? 'per ' + f.unit + ', per strip' : 'per ' + f.unit} or per box, whichever you know. It is converted automatically.</p>
          <div className="grid">
            <label>Batch number<input name="batch_no" /></label>
            <label>Expiry date<input name="expiry_date" type="date" /></label>
            <StockQty category={category} perStrip={Number(perStrip)} perBox={Number(perBox)} />
            <PriceField name="sale_price" label="Sale price (optional)" remember="sale" />
            {isAdmin && <PriceField name="cost" label="Purchase price (optional)" step="0.0001" remember="cost" />}
          </div>
        </div>
      )}
      <button disabled={pending}>{pending ? 'Please wait...' : submit}</button>
    </form>
  )
}
