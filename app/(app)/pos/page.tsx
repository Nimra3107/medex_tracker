import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { todayPK } from '@/lib/format'
import Pos from './pos'

export default async function PosPage() {
  const { supabase, profile, can } = await requireUser()
  if (!can('sale')) redirect('/dashboard')
  const { data: customers, error } = await supabase.from('customers').select('id,name,phone').order('name')
  if (error) throw new Error(error.message)
  const { data: shop } = await supabase.from('pharmacies').select('name,address,phone,logo').single()
  return <Pos shop={shop} cashier={profile.full_name} customers={customers} pharmacyId={profile.pharmacy_id} canDiscount={can('discount')} today={todayPK()} />
}
