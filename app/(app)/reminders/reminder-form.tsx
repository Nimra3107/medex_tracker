'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { addReminders } from '@/app/actions-business'
import { ReminderRows, type ReminderRow } from './reminder-rows'

export function ReminderForm({ today }: { today: string }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [rows, setRows] = useState<ReminderRow[]>([{ medicine: '', date: today }])
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [pending, start] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(''); setSaved('')
    start(async () => {
      const r = await addReminders({ customer_name: name, phone, note, items: rows.map(x => ({ medicine: x.medicine, remind_on: x.date })) })
      if ('error' in r) return setError(r.error)
      setSaved(`Reminder saved for ${name}`)
      setName(''); setPhone(''); setNote(''); setRows([{ medicine: '', date: today }])
      router.refresh()
    })
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>Add a reminder</h2>
      {error && <p className="error">{error}</p>}
      {saved && <p className="okbox">{saved}</p>}
      <div className="grid">
        <label>Customer name<input value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>WhatsApp number<input value={phone} inputMode="tel" placeholder="03XX XXXXXXX" onChange={e => setPhone(e.target.value)} required /></label>
        <label>Note (optional)<input value={note} onChange={e => setNote(e.target.value)} /></label>
      </div>
      <ReminderRows rows={rows} setRows={setRows} today={today} />
      <button disabled={pending}>{pending ? 'Please wait...' : 'Save reminder'}</button>
    </form>
  )
}
