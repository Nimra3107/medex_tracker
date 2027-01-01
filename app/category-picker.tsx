'use client'

import { FORMS, OTHER, customOf, isOther } from '@/lib/forms'

/** Category dropdown. "Other" shows a box to type your own category, stored as "Other: <name>". */
export function CategoryPicker({ value, onChange, label = 'Category' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const other = isOther(value)
  const legacy = value && !other && !FORMS.some(x => x.id === value)
  return (
    <>
      <label>{label}
        <select value={other ? OTHER : value} onChange={e => onChange(e.target.value)}>
          {legacy && <option value={value}>{value}</option>}
          {!value && <option value="">Select</option>}
          {FORMS.map(x => <option key={x.id} value={x.id}>{x.id}</option>)}
        </select>
      </label>
      {other && (
        <label>Type the category
          <input value={customOf(value)} placeholder="e.g. Lotion, Gel, Soap" onChange={e => onChange(`${OTHER}: ${e.target.value}`)} />
        </label>
      )}
    </>
  )
}
