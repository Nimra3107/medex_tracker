'use client'

import { useState } from 'react'
import { cap, formOf } from '@/lib/forms'

/** Boxes / loose strips / loose pieces, with a live total so nobody has to do the maths */
export function StockQty({ category, perStrip, perBox }: { category: string | null | undefined; perStrip: number; perBox: number }) {
  const f = formOf(category)
  const [boxes, setBoxes] = useState('0')
  const [strips, setStrips] = useState('0')
  const [units, setUnits] = useState('0')
  const ps = f.strip ? Math.max(1, perStrip) : 1
  const pb = Math.max(1, perBox)
  const b = Math.max(0, Number(boxes) || 0), s = f.strip ? Math.max(0, Number(strips) || 0) : 0, u = Math.max(0, Number(units) || 0)
  const total = b * pb * ps + s * ps + u
  const parts = [b > 0 && `${b} box${b > 1 ? 'es' : ''} × ${pb * ps}`, s > 0 && `${s} strip${s > 1 ? 's' : ''} × ${ps}`, u > 0 && `${u} loose`].filter(Boolean).join(' + ')
  return (
    <>
      <label>Boxes<input name="boxes" type="number" min="0" value={boxes} onChange={e => setBoxes(e.target.value)} /></label>
      {f.strip && <label>Extra strips (outside boxes)<input name="strips" type="number" min="0" value={strips} onChange={e => setStrips(e.target.value)} /></label>}
      <label>Extra {f.units} (outside boxes)<input name="units" type="number" min="0" value={units} onChange={e => setUnits(e.target.value)} /></label>
      <p className="muted" style={{ gridColumn: '1/-1', margin: 0 }}>
        1 box = {pb * ps} {f.units}. <b>Total stock: {total} {total === 1 ? f.unit : f.units}</b>{parts && ` (${parts})`}
      </p>
    </>
  )
}
