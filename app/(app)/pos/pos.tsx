'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createSale, findMedicines } from '@/app/actions'
import { addReminders } from '@/app/actions-business'
import { ReminderRows, type ReminderRow } from '../reminders/reminder-rows'
import WhatsappBill from '../sales/[id]/whatsapp-bill'
import { priceInPaisa, type PosMedicine } from '@/lib/fefo'
import { rs } from '@/lib/format'
import { cap, formOf } from '@/lib/forms'

type Unit = 'tablet' | 'strip' | 'box'
type Line = { med: PosMedicine; qty: number; unit: Unit; custom: string; save: boolean }
type Held = { label: string; lines: { id: string; qty: number; unit: Unit }[] }

const factor = (m: PosMedicine, u: Unit) => u === 'tablet' ? 1 : u === 'strip' ? m.units_per_strip : m.units_per_strip * m.strips_per_box
const stockOf = (m: PosMedicine) => m.batches.reduce((n, b) => n + b.quantity, 0)
// crypto.randomUUID only works on https/localhost, so this
const newId = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
  (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16))

type Customer = { id: string; name: string; phone: string | null }

type Shop = { name: string; address: string | null; phone: string | null; logo: string | null } | null

export default function Pos({ pharmacyId, canDiscount, today, customers, shop, cashier }: { pharmacyId: string; canDiscount: boolean; today: string; customers: Customer[]; shop: Shop; cashier: string }) {
  const router = useRouter()
  const search = useRef<HTMLInputElement>(null)
  const latest = useRef(0)
  const requestId = useRef('')
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<PosMedicine[]>([])
  const [lines, setLines] = useState<Line[]>([])
  const [held, setHeld] = useState<Held[]>([])
  const [discount, setDiscount] = useState('')
  const [payment, setPayment] = useState('cash')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [busy, setBusy] = useState(false)
  const [remind, setRemind] = useState(false)
  const [preview, setPreview] = useState(false)
  const [remRows, setRemRows] = useState<ReminderRow[]>([{ medicine: '', date: today }])
  const key = `held-bills-${pharmacyId}`

  useEffect(() => { try { setHeld(JSON.parse(localStorage.getItem(key) ?? '[]')) } catch {} }, [key])
  useEffect(() => { requestId.current = '' }, [lines, discount, payment, name, phone, customerId])

  // a price typed for the line (per tablet / strip / box, as chosen) replaces the batch price; it is kept per tablet, in whole paisa
  const perTablet = (l: Line) => l.custom !== '' && Number(l.custom) >= 0 ? Math.round(Number(l.custom) / factor(l.med, l.unit) * 100) / 100 : undefined
  const prices = lines.map(l => l.qty > 0 ? priceInPaisa(l.med.batches, l.qty * factor(l.med, l.unit), perTablet(l)) : null)
  const missingPrice = (l: Line) => perTablet(l) === undefined && l.med.batches.some(b => b.quantity > 0 && b.sale_price === null)
  const subtotal = prices.reduce<number>((n, p) => n + (p ?? 0), 0)
  const off = Math.round(Number(discount || 0) * 100)
  const total = subtotal - off
  const saved = customers.find(c => c.id === customerId)
  const remName = saved ? saved.name : name
  const remPhone = saved ? saved.phone ?? '' : phone
  const ready = (payment !== 'credit' || customerId !== '') && lines.length > 0 && prices.every(p => p !== null) && off >= 0 && total >= 0

  async function runSearch(value: string, fromEnter = false) {
    setTerm(value)
    const run = ++latest.current
    const found = value.trim().length < 2 ? [] : await findMedicines({ term: value })
    if (run !== latest.current) return
    const scanned = fromEnter ? found.find(m => m.barcode === value.trim()) ?? (found.length === 1 ? found[0] : undefined) : undefined
    if (scanned) add(scanned)
    else setResults(found)
  }

  function add(med: PosMedicine) {
    if (!stockOf(med)) return setMessage(`${med.name}: is out of stock or has expired`)
    setMessage('')
    setLines(ls => ls.some(l => l.med.id === med.id)
      ? ls.map(l => l.med.id === med.id ? { ...l, med, qty: l.qty + 1 } : l)
      : [...ls, { med, qty: 1, unit: 'tablet', custom: '', save: false }])
    setTerm(''); setResults([]); search.current?.focus()
  }

  const change = (i: number, part: Partial<Line>) => setLines(ls => ls.map((l, n) => n === i ? { ...l, ...part } : l))
  const clear = () => { setLines([]); setDiscount(''); setName(''); setPhone(''); setPayment('cash'); setCustomerId('') }
  const saveHeld = (list: Held[]) => { setHeld(list); try { localStorage.setItem(key, JSON.stringify(list)) } catch {} }

  function hold() {
    if (!lines.length) return
    saveHeld([...held, { label: name || `Bill ${held.length + 1}`, lines: lines.map(l => ({ id: l.med.id, qty: l.qty, unit: l.unit })) }])
    clear()
  }

  async function resume(i: number) {
    if (lines.length) return setMessage('Complete or hold the current bill first')
    const bill = held[i]
    const meds = await findMedicines({ ids: bill.lines.map(l => l.id) })
    setLines(bill.lines.flatMap(l => {
      const med = meds.find(m => m.id === l.id)
      return med ? [{ med, qty: l.qty, unit: l.unit, custom: '', save: false }] : []
    }))
    saveHeld(held.filter((_, n) => n !== i))
  }

  // Step 1: look at the bill (and send it on WhatsApp). Nothing is saved yet.
  function review() {
    if (!ready || busy) return
    setMessage('')
    if (remind) {
      if (!remName.trim() || remPhone.replace(/\D/g, '').length < 10) return setMessage('To save a reminder, enter the customer name and a valid WhatsApp number (or turn the reminder off).')
      if (!remRows.some(r => r.medicine.trim())) return setMessage('To save a reminder, enter at least one medicine (or turn the reminder off).')
    }
    setPreview(true)
  }

  // Step 2: Done. Only now is the bill saved (stock, sales, profit and cash all change).
  async function complete() {
    if (!ready || busy) return
    setBusy(true); setMessage('')
    requestId.current ||= newId()
    try {
      const result = await createSale({
        requestId: requestId.current, payment, name, phone, customerId,
        items: lines.map(l => ({ medicine_id: l.med.id, qty: l.qty * factor(l.med, l.unit), price: perTablet(l), save_price: perTablet(l) !== undefined && l.save })),
        total: total / 100, discount: off / 100,
      })
      if ('id' in result) {
        if (remind) {
          const r = await addReminders({ customer_name: remName, phone: remPhone, sale_id: result.id, items: remRows.map(x => ({ medicine: x.medicine, remind_on: x.date })) })
          if ('error' in r) alert(`The bill is saved, but the reminder was not: ${r.error}. You can add it from the Reminders page.`)
        }
        return router.push(`/sales/${result.id}?print=1`)
      }
      setMessage(result.error!)
      setPreview(false)
      const meds = await findMedicines({ ids: lines.map(l => l.med.id) })
      setLines(ls => ls.map(l => ({ ...l, med: meds.find(m => m.id === l.med.id) ?? l.med })))
    } catch {
      setMessage('Connection or server problem. Press "Done" again.')
    }
    setBusy(false)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') { e.preventDefault(); search.current?.focus() }
      if (e.key === 'F4') { e.preventDefault(); hold() }
      if (e.key === 'F9') { e.preventDefault(); if (!preview) review() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (preview) {
    const paid = payment === 'credit' ? 'Credit' : payment
    return (
      <>
        <h1>Check the bill</h1>
        <p className="notice no-print">This bill is <b>not saved yet</b>. You can send it to the customer on WhatsApp first. Press <b>Done</b> to save it; if you leave without pressing Done, nothing is added.</p>
        {message && <p className="error">{message}</p>}
        <p className="inline no-print">
          <button type="button" className="secondary" disabled={busy} onClick={() => setPreview(false)}>← Edit bill</button>
          <WhatsappBill phone={remPhone || null} customer={remName || null} shop={shop?.name ?? ''} onPhone={saved ? undefined : setPhone} />
          <button type="button" className="done-btn" disabled={busy} onClick={complete}>{busy ? 'Please wait...' : 'Done - save bill'}</button>
        </p>
        <div className="receipt" data-paper="80">
          {shop?.logo && <img src={shop.logo} alt="" />}
          <h2>{shop?.name}</h2>
          {shop?.address && <div>{shop.address}</div>}
          {shop?.phone && <div>{shop.phone}</div>}
          <hr />
          <div>{new Date().toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' })}</div>
          <div>Staff: {cashier} · {paid}</div>
          {remName && <div>Customer: {remName}</div>}
          <hr />
          <table>
            <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td>{l.med.name} {l.med.strength}</td>
                  <td>{l.qty} {l.unit}</td>
                  <td>{((prices[i] ?? 0) / 100 / l.qty).toFixed(2)}</td>
                  <td>{((prices[i] ?? 0) / 100).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <hr />
          <div>Subtotal: {rs(subtotal / 100)}</div>
          {off > 0 && <div>Discount: {rs(off / 100)}</div>}
          <div><b>Total: {rs(Math.max(total, 0) / 100)}</b></div>
        </div>
      </>
    )
  }

  return (
    <>
      <h1>New Sale</h1>
      <p>F2 search · F4 bill hold · F9 preview bill</p>
      {message && <p className="error">{message}</p>}
      <div className="card">
        <input ref={search} autoFocus value={term} placeholder="Type a name or salt, or scan a barcode"
          onChange={e => runSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') runSearch(term, true) }} />
        {results.map(m => (
          <div key={m.id} className="result">
            <span><b>{m.name} {m.strength}</b> · {m.generic_name} · Rack {m.rack ?? '-'} · {stockOf(m)
              ? `${stockOf(m)} ${formOf(m.category).units} · ${m.batches[0].sale_price === null ? 'Price not set (enter it at billing)' : rs(m.batches[0].sale_price)}${m.batches[0].expiry_date.slice(0, 7) === today.slice(0, 7) ? ' · expires this month' : ''}`
              : <span className="red">Out of stock</span>}</span>
            <span className="inline">
              {m.generic_name && <button type="button" className="secondary" onClick={() => runSearch(m.generic_name!)}>Same salt</button>}
              <button type="button" disabled={!stockOf(m)} onClick={() => add(m)}>Add</button>
            </span>
          </div>
        ))}
      </div>
      <div className="card scroll">
        <table>
          <thead><tr><th>Medicine</th><th>Quantity</th><th>Unit</th><th>Price</th><th>Amount</th><th /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.med.id}>
                <td>{l.med.name} {l.med.strength}</td>
                <td><input type="number" min="1" step="1" value={l.qty || ''} style={{ width: 90 }} onChange={e => change(i, { qty: Math.floor(Number(e.target.value)) })} /></td>
                <td>
                  <select value={l.unit} onChange={e => change(i, { unit: e.target.value as Unit })}>
                    <option value="tablet">{cap(formOf(l.med.category).unit)}</option>{formOf(l.med.category).strip && <option value="strip">Strip</option>}<option value="box">Box</option>
                  </select>
                </td>
                <td>
                  <input type="number" min="0" step="0.01" value={l.custom} style={{ width: 110 }} aria-label={`Price of ${l.med.name}`}
                    placeholder={missingPrice(l) ? 'Enter price' : l.med.batches[0]?.sale_price != null ? String(Math.round(l.med.batches[0].sale_price * factor(l.med, l.unit) * 100) / 100) : ''}
                    onChange={e => change(i, { custom: e.target.value })} className={missingPrice(l) ? 'need-price' : ''} />
                  {l.custom !== '' && <label className="check"><small><input type="checkbox" checked={l.save} onChange={e => change(i, { save: e.target.checked })} />Save for this batch</small></label>}
                </td>
                <td>{prices[i] === null ? <span className="red">{l.qty <= 0 ? 'Enter the quantity' : missingPrice(l) ? 'Enter the price' : 'Not enough stock'}</span> : rs(prices[i]! / 100)}</td>
                <td><button type="button" className="danger" onClick={() => setLines(ls => ls.filter((_, n) => n !== i))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!lines.length && <p>The bill is empty. Search for a medicine above.</p>}
      </div>
      <div className="card">
        <div className="grid">
          <label>Saved customer<select value={customerId} onChange={e => setCustomerId(e.target.value)}><option value="">Walk-in</option>{customers.map(c => <option key={c.id} value={c.id}>{c.name} {c.phone}</option>)}</select></label>
          {!customerId && <label>Customer name (optional)<input value={name} onChange={e => setName(e.target.value)} /></label>}
          {!customerId && <label>WhatsApp number (optional)<input value={phone} inputMode="tel" onChange={e => setPhone(e.target.value)} /></label>}
          {canDiscount && <label>Discount (Rs)<input type="number" min="0" step="0.01" value={discount} onChange={e => setDiscount(e.target.value)} /></label>}
          <label>Payment<select value={payment} onChange={e => setPayment(e.target.value)}><option value="cash">Cash</option><option value="card">Card</option><option value="wallet">Wallet</option><option value="credit">Credit</option></select></label>
        </div>
        <label className="check" style={{ marginTop: 20 }}><input type="checkbox" checked={remind} onChange={e => setRemind(e.target.checked)} /> Remind this customer to buy again</label>
        {remind && (
          <div className="rem-box">
            <p className="muted">Reminder for <b>{remName || 'the customer'}</b> · {remPhone || 'enter the WhatsApp number above'}. It shows 2 days before the date, with a WhatsApp button.</p>
            <ReminderRows rows={remRows} setRows={setRemRows} today={today} suggestions={[...new Set(lines.map(l => l.med.name))]} />
          </div>
        )}
        <p className="big">Total: {rs(Math.max(total, 0) / 100)}</p>
        <span className="inline">
          <button type="button" disabled={!ready || busy} onClick={review}>Preview bill (F9)</button>
          <button type="button" className="secondary" disabled={!lines.length || busy} onClick={hold}>Hold (F4)</button>
        </span>
      </div>
      {held.length > 0 && (
        <div className="card"><b>Held bills: </b>
          {held.map((h, i) => <button key={i} type="button" className="secondary" style={{ margin: 4 }} onClick={() => resume(i)}>{h.label} ({h.lines.length})</button>)}
        </div>
      )}
    </>
  )
}
