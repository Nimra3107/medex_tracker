import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { todayPK } from '@/lib/format'
import { SOON_DAYS, addDays, groupReminders, type Reminder } from '@/lib/reminders'
import { ReminderForm } from './reminder-form'
import { ReminderGroups } from './groups'

export default async function Reminders({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { supabase, can } = await requireUser()
  if (!can('sale')) redirect('/dashboard')
  const { error } = await searchParams
  const today = todayPK()
  const [pending, finished, shop] = await Promise.all([
    supabase.from('reminders').select('*').eq('status', 'pending').order('remind_on').limit(500),
    supabase.from('reminders').select('*').eq('status', 'done').order('done_at', { ascending: false }).limit(60),
    supabase.from('pharmacies').select('name').single(),
  ])
  const failed = pending.error ?? finished.error ?? shop.error
  if (failed) throw new Error(failed.message)
  const soonEnd = addDays(today, SOON_DAYS)
  const all = groupReminders(pending.data as Reminder[])
  const soon = all.filter(g => g.remind_on <= soonEnd)
  const later = all.filter(g => g.remind_on > soonEnd)
  const name = shop.data!.name
  return (
    <>
      <h1>Customer Reminders</h1>
      {error && <p className="error">{error}</p>}
      <p className="muted">Save the customer, their WhatsApp number and the medicines to remind about. A reminder shows here and on the Dashboard {SOON_DAYS} days before its date. Click the number to open WhatsApp with the message ready.</p>
      <ReminderForm today={today} />
      <div className="card">
        <h2>Due now{soon.length > 0 && ` (${soon.length})`}</h2>
        <p className="muted">Overdue, today and the next {SOON_DAYS} days.</p>
        {soon.length ? <ReminderGroups groups={soon} shop={name} today={today} /> : <p>Nothing is due. 🎉</p>}
      </div>
      {later.length > 0 && <div className="card"><h2>Upcoming ({later.length})</h2><ReminderGroups groups={later} shop={name} today={today} /></div>}
      {finished.data!.length > 0 && <details className="card"><summary><b>Done ({finished.data!.length})</b></summary><ReminderGroups groups={groupReminders(finished.data as Reminder[]).reverse()} shop={name} today={today} doneList /></details>}
    </>
  )
}
