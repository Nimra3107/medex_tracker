'use client'

import { useState } from 'react'
import { Submit } from '@/app/ui'
import { rs } from '@/lib/format'

/** Cash closing with the opening cash and a live difference */
export function ClosingForm({ action, day, taken, opening: saved, counted: savedCounted }: {
  action: (f: FormData) => void | Promise<void>; day: string; taken: number; opening?: number; counted?: number
}) {
  const [opening, setOpening] = useState(saved ? String(saved) : '')
  const [counted, setCounted] = useState(savedCounted !== undefined ? String(savedCounted) : '')
  const expected = taken + (Number(opening) || 0)
  const diff = Number(counted) - expected
  return (
    <form action={action} className="card grid">
      <input type="hidden" name="day" value={day} />
      <div className="stock-block">
        <b>Cash closing ({day})</b>
        <p className="muted">Expected cash in the drawer = opening cash + cash taken today.</p>
        <p style={{ margin: 0 }}>Cash taken today (sales, customer payments, minus refunds, expenses and supplier payments): <b>{rs(taken)}</b></p>
        <p style={{ margin: '4px 0 0' }}>Expected in the drawer: <b>{rs(expected)}</b></p>
      </div>
      <label>Opening cash (already in the drawer this morning)<input name="opening" type="number" min="0" step="0.01" value={opening} onChange={e => setOpening(e.target.value)} placeholder="0" /></label>
      <label>Cash counted in the drawer now<input name="counted" type="number" min="0" step="0.01" required value={counted} onChange={e => setCounted(e.target.value)} /></label>
      {counted !== '' && <p className={diff < 0 ? 'red' : 'muted'} style={{ gridColumn: '1/-1', margin: 0 }}>
        {diff === 0 ? 'Matches exactly.' : diff < 0 ? `Short by ${rs(-diff)}` : `Over by ${rs(diff)}`}
      </p>}
      <label>Note<input name="note" /></label>
      <Submit>Save closing</Submit>
    </form>
  )
}
