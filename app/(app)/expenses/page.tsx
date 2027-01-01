import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { addExpense, deleteExpense } from '@/app/actions-business'
import { Submit } from '@/app/ui'
import { rs, todayPK } from '@/lib/format'

export default async function Expenses({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { supabase, isAdmin, can } = await requireUser()
  if (!can('expense_add')) redirect('/dashboard')
  const { error } = await searchParams
  const { data, error: loadError } = await supabase.from('expenses').select('*').order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(200)
  if (loadError) throw new Error(loadError.message)
  return (
    <>
      <h1>Expenses</h1>
      {error && <p className="error">{error}</p>}
      <form action={addExpense} className="card grid">
        <label>Category<input name="category" list="categories" required /></label>
        <datalist id="categories">{['Medicine purchase', 'Rent', 'Electricity', 'Salary', 'Tea', 'Transport', 'Other'].map(c => <option key={c} value={c} />)}</datalist>
        <label>Amount (Rs)<input name="amount" type="number" min="0.01" step="0.01" required /></label>
        <label>Payment method<select name="method"><option value="cash">Cash</option><option value="bank">Bank</option></select></label>
        <label>Date<input name="spent_on" type="date" defaultValue={todayPK()} /></label>
        <label>Note<input name="note" /></label>
        <p className="muted" style={{ gridColumn: '1/-1', margin: 0 }}>Bought medicine in bulk? Add the amount with the category <b>Medicine purchase</b>. It reduces your cash or bank balance, and appears on the profit page on its own line. It is not taken from profit a second time, because the cost is counted when the medicine is sold.</p>
        <Submit>Add expense</Submit>
      </form>
      <div className="card scroll">
        <table>
          <thead><tr><th>Date</th><th>Category</th><th>Note</th><th>Method</th><th>Amount</th><th /></tr></thead>
          <tbody>{data.map(e => (
            <tr key={e.id}><td>{e.spent_on}</td><td>{e.category}</td><td>{e.note}</td><td>{e.method}</td><td>{rs(e.amount)}</td>
              <td>{isAdmin && <form action={deleteExpense}><input type="hidden" name="id" value={e.id} /><Submit className="danger" confirm="Delete this expense?">Delete</Submit></form>}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </>
  )
}
