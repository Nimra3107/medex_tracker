// Customer reminders: one row per medicine; rows of the same customer and date are shown (and messaged) together.
export const SOON_DAYS = 2 // a reminder shows up this many days before its date

export type Reminder = {
  id: string; customer_name: string; phone: string; medicine: string; remind_on: string
  note: string | null; status: 'pending' | 'done'; sale_id: string | null
}
export type ReminderGroup = { key: string; customer_name: string; phone: string; remind_on: string; items: Reminder[] }

export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
export const niceDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export function groupReminders(rows: Reminder[]): ReminderGroup[] {
  const map = new Map<string, ReminderGroup>()
  for (const r of rows) {
    const key = `${r.phone.replace(/\D/g, '')}|${r.customer_name.trim().toLowerCase()}|${r.remind_on}`
    const g = map.get(key) ?? { key, customer_name: r.customer_name, phone: r.phone, remind_on: r.remind_on, items: [] }
    g.items.push(r)
    map.set(key, g)
  }
  return [...map.values()].sort((a, b) => a.remind_on.localeCompare(b.remind_on) || a.customer_name.localeCompare(b.customer_name))
}

/** "Today", "Tomorrow", "In 2 days" or "3 days overdue" */
export function whenLabel(date: string, today: string) {
  const n = daysBetween(today, date)
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n > 1) return `In ${n} days`
  return `${-n} day${n === -1 ? '' : 's'} overdue`
}

const list = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`

export function reminderMessage(shop: string, g: Pick<ReminderGroup, 'customer_name' | 'remind_on' | 'items'>) {
  const meds = g.items.map(i => i.medicine)
  return `Hello ${g.customer_name}, this is a reminder from ${shop}. Your ${list(meds)} ${meds.length > 1 ? 'are' : 'is'} due on ${niceDate(g.remind_on)}. Please visit us to get ${meds.length > 1 ? 'them' : 'it'}. Thank you!`
}
