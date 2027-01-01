'use client'

import { useEffect, useRef, useState } from 'react'
import { isUnit, pricePerTablet, priceUnitsFor, type PriceUnit } from '@/lib/units'
import { formOf } from '@/lib/forms'

type Common = { category?: string | null; label: string; required?: boolean; defaultUnit?: PriceUnit; step?: string; remember?: string }
type Uncontrolled = Common & { name: string; sizes?: { perStrip: number; stripsPerBox: number }; value?: undefined }
type Controlled = Common & {
  name?: undefined; value: string; unit: PriceUnit; onChange: (value: string, unit: PriceUnit) => void
  sizes: { perStrip: number; stripsPerBox: number }
}

/** A price with a "per tablet / strip / box" choice and a live per-tablet preview. The server converts it to per tablet. */
export function PriceField(props: Uncontrolled | Controlled) {
  const { label, required, step = '0.01', remember } = props
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState<PriceUnit>(props.defaultUnit ?? 'tablet')
  const [formSizes, setFormSizes] = useState({ perStrip: 1, stripsPerBox: 1 })
  const [formCat, setFormCat] = useState<string | null>(null)
  const root = useRef<HTMLLabelElement>(null)
  const controlled = props.value !== undefined

  // remember the last unit the pharmacy used for this kind of price
  useEffect(() => {
    if (!remember || controlled) return
    const saved = localStorage.getItem(`pharmacy.unit.${remember}`)
    if (isUnit(saved)) setUnit(saved)
  }, [remember, controlled])

  // when no sizes are given, read them from the strip / box fields of the same form
  useEffect(() => {
    if (props.sizes) return
    const form = root.current?.closest('form')
    if (!form) return
    const read = () => setFormSizes({
      perStrip: Number((form.elements.namedItem('units_per_strip') as HTMLInputElement | null)?.value) || 1,
      stripsPerBox: Number((form.elements.namedItem('strips_per_box') as HTMLInputElement | null)?.value) || 1,
    })
    const readAll = () => { read(); setFormCat((form.elements.namedItem('category') as HTMLSelectElement | null)?.value ?? null) }
    readAll()
    // run after React has handled the same event, otherwise it resets the field being typed in
    let t: ReturnType<typeof setTimeout>
    const later = () => { clearTimeout(t); t = setTimeout(readAll, 0) }
    form.addEventListener('input', later)
    return () => { clearTimeout(t); form.removeEventListener('input', later) }
  }, [props.sizes])

  const form = formOf(props.category !== undefined ? props.category : formCat)
  const choices = priceUnitsFor(form)
  const value = controlled ? props.value! : amount
  const raw = controlled ? (props as Controlled).unit : unit
  const u: PriceUnit = form.strip || raw !== 'strip' ? raw : 'tablet'
  const sizes = props.sizes ?? formSizes
  const n = Number(value)
  const tablet = value !== '' && n >= 0 ? pricePerTablet(n, u, sizes.perStrip, sizes.stripsPerBox) : null

  const setAll = (v: string, nu: PriceUnit) => {
    if (controlled) (props as Controlled).onChange(v, nu)
    else { setAmount(v); setUnit(nu); if (remember) localStorage.setItem(`pharmacy.unit.${remember}`, nu) }
  }
  return (
    <label ref={root}>{label}
      <span className="price-row">
        <input name={props.name} type="number" min="0" step={step} required={required} value={value} onChange={e => setAll(e.target.value, u)} />
        <select name={props.name ? `${props.name}_unit` : undefined} value={u} aria-label={`${label} unit`} onChange={e => setAll(value, e.target.value as PriceUnit)}>
          {choices.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </span>
      {tablet !== null && u !== 'tablet' && <small className="muted">= Rs {tablet.toFixed(4).replace(/0{1,2}$/, '')} per {form.unit}</small>}
    </label>
  )
}

/** Inline editor for an existing price: shows it per tablet, strip or box and saves it back per tablet */
export function EditPrice({ category, name, perTablet, perStrip, stripsPerBox, step = '0.01', required, placeholder }: {
  category?: string | null; name: string; perTablet: number | null; perStrip: number; stripsPerBox: number; step?: string; required?: boolean; placeholder?: string
}) {
  const choices = priceUnitsFor(formOf(category))
  const [unit, setUnit] = useState<PriceUnit>('tablet')
  const size = (u: PriceUnit) => (u === 'box' ? perStrip * stripsPerBox : u === 'strip' ? perStrip : 1)
  const show = (u: PriceUnit) => (perTablet === null ? '' : String(Math.round(perTablet * size(u) * 10000) / 10000))
  const [value, setValue] = useState(show('tablet'))
  const pick = (u: PriceUnit) => { setUnit(u); setValue(show(u)) }
  return (
    <span className="price-row price-edit">
      <input name={name} type="number" min="0" step={step} required={required} placeholder={placeholder} value={value} onChange={e => setValue(e.target.value)} />
      <select name={`${name}_unit`} value={unit} aria-label="Price unit" onChange={e => pick(e.target.value as PriceUnit)}>
        {choices.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
      </select>
    </span>
  )
}
