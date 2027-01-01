import { signOut } from '@/app/actions'
import { Submit } from '@/app/ui'
import { TopNav } from '@/app/app-nav'
import { LogoMark } from '@/app/logo'
import { buildNav } from '@/lib/nav'
import type { Permission } from '@/lib/permissions'
import type { getSession } from '@/lib/auth'

type Session = Awaited<ReturnType<typeof getSession>>

/** The app navigation with every feature locked, for a pharmacy that has no active subscription yet */
export async function LockedNav({ supabase, profile, name }: { supabase: Session['supabase']; profile: NonNullable<Session['profile']>; name: string }) {
  const { data: isSuper } = await supabase.rpc('is_super')
  const isAdmin = profile.role === 'admin'
  const can = (p: Permission) => isAdmin || (profile.permissions as string[]).includes(p)
  const items = buildNav({ isAdmin, can, isSuper: isSuper === true })
  return (
    <TopNav locked items={items} name={profile.full_name} role={isAdmin ? 'Admin' : 'Staff'}
      brand={<><span className="brand-mark"><LogoMark tone="light" size={30} /></span><span className="brand-name">{name}</span></>}
      logout={<form action={signOut}><Submit className="secondary">Log out</Submit></form>} />
  )
}
