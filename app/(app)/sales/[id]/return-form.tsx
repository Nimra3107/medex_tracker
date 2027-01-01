'use client'

import { useState, useTransition } from 'react'
import { rs } from '@/lib/format'
import { cap, formOf } from '@/lib/forms'

export type ReturnItem = {
  id: string; name: string; batch: string; sold: number; returned: number; price: number
  perStrip: number; perBox: number; category: string | null
}

type Row = { qty: string; unit: 'tablet' | 'strip' | 'box'; cond: 'stock' | 'loss' }

/** Pick what comes back, in tablets / strips / boxes, and whether it goes back on the shelf. One button returns everything. */
export function ReturnForm({ saleId, items, factor, action }: {
  saleId: string; items: ReturnItem[]; factor: number; action: (f: FormData) => void | Promise<void>
}) {
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(items.map(i => [i.id, { qty: '', unit: 'tablet', cond: 'stock' }])))
  const [pending, start] = useTransition()
  const set = (id: string, patch: Partial<Row>) => setRows(r => ({ ...r, [id]: { ...r[id], ...patch } }))
  const size = (i: ReturnItem, u: Row['unit']) => (u === 'box' ? i.perBox : u === 'strip' ? i.perStrip : 1)
  const tablets = (i: ReturnItem) => Math.floor(Number(rows[i.id].qty) || 0) * size(i, rows[i.id].unit)
  const left = (i: ReturnItem) => i.sold - i.returned
  const total = items.reduce((n, i) => n + (tablets(i) <= left(i) ? tablets(i) * i.price * factor : 0), 0)
  const bad = items.some(i => tablets(i) > left(i))
  const any = items.some(i => tablets(i) > 0)

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!window.confirm(`Process this return? Refund about ${rs(total)}.`)) return
    const f = new FormData()
    f.set('sale_id', saleId)
    items.forEach(i => { if (tablets(i) > 0) { f.set(`tablets_${i.id}`, String(tablets(i))); f.set(`cond_${i.id}`, rows[i.id].cond) } })
    start(async () => { await action(f) })
  }

  return (
    <form onSubmit={submit}>
      <div className="scroll">
        <table>
          <thead><tr><th>Medicine</th><th>Sold</th><th>How much is coming back?</th><th>What happens to it?</th><th>Refund</th></tr></thead>
          <tbody>
            {items.map(i => {
              const f = formOf(i.category), r = rows[i.id], t = tablets(i)
              return (
                <tr key={i.id}>
                  <td><b>{i.name}</b><small style={{ display: 'block' }} className="muted">Batch {i.batch}</small></td>
                  <td>{i.sold} {f.units}{i.returned > 0 && <small style={{ display: 'block' }} className="muted">{i.returned} already returned, {left(i)} left</small>}</td>
                  <td>
                    <span className="price-row">
                      <input type="number" min="0" step="1" value={r.qty} placeholder="0" onChange={e => set(i.id, { qty: e.target.value })} aria-label={`Quantity of ${i.name}`} />
                      <select value={r.unit} onChange={e => set(i.id, { unit: e.target.value as Row['unit'] })}>
                        <option value="tablet">{cap(f.unit)}</option>
                        {f.strip && i.perStrip > 1 && <option value="strip">Strip ({i.perStrip})</option>}
                        {i.perBox > 1 && <option value="box">Box ({i.perBox})</option>}
                      </select>
                    </span>
                    {t > left(i) && <small className="red" style={{ display: 'block' }}>Only {left(i)} {f.units} can be returned</small>}
                    {t > 0 && r.unit !== 'tablet' && t <= left(i) && <small className="muted" style={{ display: 'block' }}>= {t} {f.units}</small>}
                  </td>
                  <td>
                    <select value={r.cond} onChange={e => set(i.id, { cond: e.target.value as Row['cond'] })}>
                      <option value="stock">Good: put back in stock</option>
                      <option value="loss">Damaged / expired: do not put back</option>
                    </select>
                  </td>
                  <td>{t > 0 && t <= left(i) ? rs(t * i.price * factor) : '-'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="inline" style={{ marginTop: 14 }}>
        <b className="big">Refund: {rs(total)}</b>
        <button className="return-go" style={{ color: '#fff' }} disabled={pending || !any || bad}>{pending ? 'Please wait...' : 'Return selected items'}</button>
      </p>
    </form>
  )
}
