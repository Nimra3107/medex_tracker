'use client'

export default function Export({ rows, name }: { rows: Record<string, unknown>[]; name: string }) {
  function download() {
    const keys = Object.keys(rows[0])
    const cell = (v: unknown) => {
      let s = String(v ?? '')
      if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}` // protect against Excel formula injection
      return `"${s.replace(/"/g, '""')}"`
    }
    const csv = [keys.join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `${name}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <span className="inline no-print">
      <button type="button" disabled={!rows.length} onClick={download}>Excel (CSV)</button>
      <button type="button" onClick={() => window.print()}>Print / PDF</button>
    </span>
  )
}
