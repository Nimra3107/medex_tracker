import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import Form from './form'

export default async function Purchases() {
  const { supabase, isAdmin, can } = await requireUser()
  if (!can('purchase')) redirect('/dashboard')
  const [suppliers, medicines] = await Promise.all([
    supabase.from('suppliers').select('id,name').order('name'),
    supabase.from('medicines').select('id,name,strength,category,units_per_strip,strips_per_box').order('name'),
  ])
  if (suppliers.error || medicines.error) throw new Error((suppliers.error ?? medicines.error)!.message)
  return <Form isAdmin={isAdmin} suppliers={suppliers.data} medicines={medicines.data} />
}
