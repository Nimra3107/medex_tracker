import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { createPharmacy, signOut } from '@/app/actions'
import { SetupCard } from '@/app/auth-ui'
import { fontVars } from '@/app/fonts'

export default async function Setup({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { supabase, profile } = await getSession()
  if (profile) redirect('/dashboard')
  const { data: isSuper } = await supabase.rpc('is_super')
  if (isSuper === true) redirect('/super')
  const { error } = await searchParams
  const { data: { user } } = await supabase.auth.getUser()
  const defaultName = typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : ''
  return (
    <div className={`au ${fontVars}`}>
      <SetupCard defaultName={defaultName} action={createPharmacy} signOut={signOut} error={error} />
    </div>
  )
}
