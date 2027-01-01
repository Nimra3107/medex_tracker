import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { addBankEntry, deleteBankEntry } from '@/app/actions-business'
import { Submit } from '@/app/ui'
import { rs, todayPK } from '@/lib/format'
import { BANK_KINDS } from '@/lib/bank'

const SOURCES = ['Own money', 'Last month profit', 'Investment', 'Loan', 'Savings', 'Other']

export default async function Bank({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { supabase, isAdmin } = await requireUser()
  if (!isAdmin) redirect('/dashboard')
  const { error, ok } = await searchParams
  const [summary, entries] = await Promise.all([
    supabase.rpc('bank_summary'),
    supabase.from('bank_entries').select('*').order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(100),
  ])
  const failed = summary.error ?? entries.error
  if (failed) throw new Error(failed.message)
  const s = summary.data as Record<string, number>
  const rows: [string, number][] = [
    ['Funds you added', s.added], ['Card / wallet sales', s.card_sales], ['Customer payments by card / wallet', s.customer_payments],
    ['Withdrawn by you', -s.withdrawn], ['Paid to suppliers (bank)', -s.supplier_paid], ['Expenses paid by bank', -s.expenses], ['Refunds on card / wallet sales', -s.refunds],
  ]
  const kindOf = (id: string) => BANK_KINDS.find(k => k.id === id)
  return (
    <>
      <h1>Bank / Funds</h1>
      <p>Record money you put into the business, such as your own savings, last month's profit or a loan. Payments to suppliers and expenses paid by "bank", and card or wallet sales, move the balance automatically. Cash in the drawer is not included here. Use the other types only for bank money that is not already recorded in the app, or it will be counted twice.</p>
      {error && <p className="error">{error}</p>}
      {ok && <p className="okbox">{ok}</p>}
      <div className="card">
        <div className="big">Balance: <span className={s.balance < 0 ? 'red' : ''}>{rs(s.balance)}</span></div>
        <table><tbody>
          {rows.map(([label, v]) => <tr key={label}><td>{label}</td><td>{v === 0 ? '-' : rs(v)}</td></tr>)}
        </tbody></table>
      </div>
      <form action={addBankEntry} className="card grid">
        <label>Type<select name="kind">
          <optgroup label="Money in">{BANK_KINDS.filter(k => k.dir === 'in').map(k => <option key={k.id} value={k.id}>{k.label}</option>)}</optgroup>
          <optgroup label="Money out">{BANK_KINDS.filter(k => k.dir === 'out').map(k => <option key={k.id} value={k.id}>{k.label}</option>)}</optgroup>
        </select></label>
        <label>Amount (Rs)<input name="amount" type="number" min="0.01" step="0.01" required /></label>
        <label>Where is it from? <span className="muted">(optional)</span><input name="source" list="sources" placeholder="e.g. Own money" /></label>
        <datalist id="sources">{SOURCES.map(x => <option key={x} value={x} />)}</datalist>
        <label>Date<input name="entry_date" type="date" defaultValue={todayPK()} /></label>
        <label>Note<input name="note" /></label>
        <Submit>Save</Submit>
      </form>
      <div className="card scroll">
        <table>
          <thead><tr><th>Date</th><th>Type</th><th>Source</th><th>Note</th><th>Amount</th><th /></tr></thead>
          <tbody>
            {entries.data!.map(e => (
              <tr key={e.id}>
                <td>{e.entry_date}</td><td>{kindOf(e.kind)?.label ?? e.kind}</td><td>{e.source}</td><td>{e.note}</td>
                <td className={kindOf(e.kind)?.dir === 'out' ? 'red' : ''}>{kindOf(e.kind)?.dir === 'out' ? '-' : ''}{rs(e.amount)}</td>
                <td><form action={deleteBankEntry}><input type="hidden" name="id" value={e.id} /><Submit className="danger" confirm="Delete this entry?">Delete</Submit></form></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!entries.data!.length && <p>No entries yet.</p>}
      </div>
    </>
  )
}
