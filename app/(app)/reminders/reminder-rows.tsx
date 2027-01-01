'use client'
import { useId } from 'react'

export type ReminderRow = { medicine: string; date: string }

/** Medicine + date rows. Each medicine has its own date (a new row starts with the previous row's date, so one date for all is one click). */
export function ReminderRows({ rows, setRows, today, suggestions = [] }: { rows: ReminderRow[]; setRows: (r: ReminderRow[]) => void; today: string; suggestions?: string[] }) {
  const listId = useId()
  const set = (i: number, patch: Partial<ReminderRow>) => setRows(rows.map((r, n) => n === i ? { ...r, ...patch } : r))
  return (
    <div className="rem-rows">
      {suggestions.length > 0 && <datalist id={listId}>{suggestions.map(s => <option key={s} value={s} />)}</datalist>}
      {rows.map((r, i) => (
        <div key={i} className="rem-row">
          <label>Medicine<input value={r.medicine} list={suggestions.length ? listId : undefined} placeholder="Medicine name" onChange={e => set(i, { medicine: e.target.value })} /></label>
          <label>Remind on<input type="date" min={today} value={r.date} onChange={e => set(i, { date: e.target.value })} /></label>
          {rows.length > 1 && <button type="button" className="danger" onClick={() => setRows(rows.filter((_, n) => n !== i))}>Remove</button>}
        </div>
      ))}
      <span className="inline">
        <button type="button" className="secondary" onClick={() => setRows([...rows, { medicine: '', date: rows[rows.length - 1]?.date || today }])}>+ Add another medicine</button>
        {suggestions.filter(s => !rows.some(r => r.medicine === s)).slice(0, 6).map(s => (
          <button key={s} type="button" className="secondary" onClick={() => {
            const empty = rows.findIndex(r => !r.medicine.trim())
            if (empty >= 0) set(empty, { medicine: s })
            else setRows([...rows, { medicine: s, date: rows[rows.length - 1]?.date || today }])
          }}>+ {s}</button>
        ))}
      </span>
    </div>
  )
}
