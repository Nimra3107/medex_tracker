import { reminderStatus, reminderDelete } from '@/app/actions-business'
import { Submit } from '@/app/ui'
import { waLink } from '@/lib/format'
import { niceDate, reminderMessage, whenLabel, type ReminderGroup } from '@/lib/reminders'

/** Reminder cards. The phone number and the button both open WhatsApp with the reminder message already typed. */
export function ReminderGroups({ groups, shop, today, doneList = false, compact = false }: { groups: ReminderGroup[]; shop: string; today: string; doneList?: boolean; compact?: boolean }) {
  return (
    <>
      {groups.map(g => {
        const ids = g.items.map(i => i.id).join(',')
        const link = waLink(g.phone, reminderMessage(shop, g))
        const late = !doneList && g.remind_on < today
        return (
          <div key={g.key} className={`rem-card${late ? ' late' : ''}`}>
            <div className="rem-main">
              <b>{g.customer_name}</b>{' · '}
              <a href={link} target="_blank" rel="noopener noreferrer" title="Open WhatsApp with the reminder message">{g.phone}</a>
              <div className="rem-meds">{g.items.map(i => <span key={i.id} className="chip">{i.medicine}</span>)}</div>
              {g.items.some(i => i.note) && <div className="muted">{g.items.find(i => i.note)!.note}</div>}
            </div>
            <div className="rem-side">
              <span className={`rem-when${late ? ' red' : ''}`}>{doneList ? niceDate(g.remind_on) : `${whenLabel(g.remind_on, today)} · ${niceDate(g.remind_on)}`}</span>
              <span className="inline">
                {!doneList && <a className="btn wa-btn" href={link} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                <form action={reminderStatus}><input type="hidden" name="ids" value={ids} /><input type="hidden" name="status" value={doneList ? 'pending' : 'done'} /><Submit className="secondary">{doneList ? 'Reopen' : 'Done'}</Submit></form>
                {!compact && <form action={reminderDelete}><input type="hidden" name="ids" value={ids} /><Submit className="danger" confirm="Delete this reminder?">Delete</Submit></form>}
              </span>
            </div>
          </div>
        )
      })}
    </>
  )
}
