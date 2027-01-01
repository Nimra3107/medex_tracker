import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { Permission } from '@/lib/permissions'

export const getSession = cache(async () => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const userId = data?.claims.sub
  if (!userId) redirect('/login')
  const { data: profile, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw new Error(error.message)
  return { supabase, profile }
})

export async function requireUser() {
  const { supabase, profile } = await getSession()
  if (!profile) redirect('/setup')
  if (!profile.is_active) redirect('/login?error=Your account is blocked')
  const { data: sub, error } = await supabase.rpc('my_subscription')
  if (error) throw new Error(error.message)
  if (!sub.live) redirect('/locked')
  const isAdmin = profile.role === 'admin'
  const can = (p: Permission) => isAdmin || (profile.permissions as string[]).includes(p)
  return { supabase, profile, isAdmin, can }
}
