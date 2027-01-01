'use client'
import { useCallback, useEffect, useState } from 'react'

const SIZES = [
  { id: '80', label: 'Thermal receipt 80 mm' },
  { id: '58', label: 'Thermal receipt 58 mm' },
  { id: 'a5', label: 'A5 invoice' },
  { id: 'a4', label: 'A4 invoice' },
] as const
type Size = (typeof SIZES)[number]['id']
const KEY = 'pharmacy.paper'

/** Writes the @page rule. Thermal rolls get the exact height of the receipt, so no blank paper is fed. */
function applyPage(size: Size) {
  let tag = document.getElementById('paper-style') as HTMLStyleElement | null
  if (!tag) { tag = document.createElement('style'); tag.id = 'paper-style'; document.head.appendChild(tag) }
  const receipt = document.querySelector('.receipt') as HTMLElement | null
  if (size === 'a4' || size === 'a5') { tag.textContent = `@page{size:${size.toUpperCase()};margin:10mm}`; return }
  const mm = receipt ? Math.ceil((receipt.scrollHeight * 25.4) / 96) + 8 : 200
  tag.textContent = `@page{size:${size}mm ${Math.max(mm, 60)}mm;margin:0}`
}

export default function Print({ auto }: { auto: boolean }) {
  const [size, setSize] = useState<Size>('80')

  const show = useCallback((s: Size) => {
    document.querySelector('.receipt')?.setAttribute('data-paper', s)
    applyPage(s)
  }, [])

  useEffect(() => {
    const saved = localStorage.getItem(KEY) as Size | null
    const s = SIZES.some(x => x.id === saved) ? (saved as Size) : '80'
    setSize(s); show(s)
    // Ctrl+P also gets the right page size
    const before = () => applyPage(s)
    window.addEventListener('beforeprint', before)
    if (!auto) return () => window.removeEventListener('beforeprint', before)
    const t = setTimeout(() => window.print(), 400)
    return () => { clearTimeout(t); window.removeEventListener('beforeprint', before) }
  }, [auto, show])

  const change = (s: Size) => { setSize(s); localStorage.setItem(KEY, s); show(s) }
  const print = () => { applyPage(size); window.print() }

  return (
    <span className="inline print-ctl">
      <label className="paper-pick">Paper size
        <select value={size} onChange={e => change(e.target.value as Size)}>
          {SIZES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <button onClick={print}>Print / PDF</button>
    </span>
  )
}
