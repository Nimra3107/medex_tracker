import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { rs, todayPK } from '@/lib/format'
import { expiryDays } from '@/lib/expiry'
import { SOON_DAYS, addDays, groupReminders, type Reminder } from '@/lib/reminders'
import { ReminderGroups } from '../reminders/groups'

export default async function Dashboard() {
  const { supabase, can, isAdmin } = await requireUser()
  const count = async (table: string) => {
    const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true })
    if (error) throw new Error(error.message)
    return count ?? 0
  }
  const cards = [{ label: 'Medicines', value: await count('medicines'), href: '/inventory' }]
  if (can('alerts_view')) {
    const days = await expiryDays()
    const expiring = await supabase.from('batches').select('*', { count: 'exact', head: true }).gt('quantity', 0).lte('expiry_date', addDays(todayPK(), days))
    if (expiring.error) throw new Error(expiring.error.message)
    cards.push(
      { label: 'Low stock', value: await count('low_stock'), href: '/alerts' },
      { label: `Expiring (${days} days) and expired`, value: expiring.count ?? 0, href: '/alerts' },
    )
  }
  let today: { bills: number; sales: number; refunds: number } | null = null
  if (can('sale') || can('reports')) {
    const { data, error } = await supabase.from('today_sales').select('*').single()
    if (error) throw new Error(error.message)
    today = data
  }
  const date = todayPK()
  const month = `${date.slice(0, 8)}01`
  let income: number | null = null
  if (isAdmin) {
    const { data, error } = await supabase.rpc('profit_loss', { p_from: month, p_to: date })
    if (error) throw new Error(error.message)
    const { sales, refunds } = data as { sales: number; refunds: number }
    income = sales - refunds
  }
  let top: { medicine: string; tablets: number }[] = []
  let daily: { date: string; sales: number }[] = []
  if (can('reports')) {
    const [a, b] = await Promise.all([
      supabase.rpc('report', { p_type: 'items', p_from: month, p_to: date }),
      supabase.rpc('report', { p_type: 'sales', p_from: month, p_to: date }),
    ])
    if (a.error || b.error) throw new Error((a.error ?? b.error)!.message)
    top = a.data.slice(0, 5); daily = b.data
  }
  let dueReminders: ReturnType<typeof groupReminders> = []
  let shopName = ''
  if (can('sale')) {
    const [r, s] = await Promise.all([
      supabase.from('reminders').select('*').eq('status', 'pending').lte('remind_on', addDays(date, SOON_DAYS)).order('remind_on').limit(100),
      supabase.from('pharmacies').select('name').single(),
    ])
    if (r.error || s.error) throw new Error((r.error ?? s.error)!.message)
    dueReminders = groupReminders(r.data as Reminder[]); shopName = s.data!.name
  }
  const max = Math.max(1, ...daily.map(d => d.sales))
  return (
    <>
      <h1>Dashboard</h1>
      {can('sale') && <p><Link href="/pos"><button>+ New Sale</button></Link></p>}
      {dueReminders.length > 0 && (
        <div className="card"><h2>🔔 Customer reminders ({dueReminders.length})</h2>
          <p className="muted">Due within {SOON_DAYS} days. Click a number to message the customer on WhatsApp.</p>
          <ReminderGroups groups={dueReminders.slice(0, 6)} shop={shopName} today={date} compact />
          {dueReminders.length > 6 && <p><Link href="/reminders">See all {dueReminders.length} reminders</Link></p>}
        </div>
      )}
      {today && (
        <div className="grid">
          <div className="card"><div className="big">{rs(today.sales - today.refunds)}</div>Today's sales (after returns)</div>
          <div className="card"><div className="big">{today.bills}</div>Today's bills</div>
        </div>
      )}
      <div className="grid">
        {cards.map(c => (
          <Link key={c.label} href={c.href} className="card"><div className="big">{c.value}</div>{c.label}</Link>
        ))}
        {income !== null && <Link href="/reports" className="card"><div className="big">{rs(income)}</div>This month's income (after returns)</Link>}
      </div>
      {daily.length > 0 && (
        <div className="card"><h2>This month's sales</h2>
          {daily.map(d => <div key={d.date} className="bar"><span>{d.date.slice(5)}</span><div style={{ width: `${(d.sales / max) * 60}%` }} />{rs(d.sales)}</div>)}
        </div>
      )}
      {top.length > 0 && (
        <div className="card"><h2>Top selling medicines</h2>
          {top.map(t => <div key={t.medicine} className="result"><span>{t.medicine}</span><b>{t.tablets} tablets</b></div>)}
        </div>
      )}
    </>
  )
}
