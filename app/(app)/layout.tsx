import { getSession, requireUser } from '@/lib/auth'
import { signOut } from '@/app/actions'
import { Submit } from '@/app/ui'
import { TopNav } from '@/app/app-nav'
import { buildNav } from '@/lib/nav'
import { LogoMark } from '@/app/logo'
import Link from 'next/link'
import { todayPK } from '@/lib/format'
import { SOON_DAYS, addDays } from '@/lib/reminders'

export async function generateMetadata() {
  const { supabase, profile } = await getSession()
  const { data } = profile ? await supabase.from('pharmacies').select('name').eq('id', profile.pharmacy_id).maybeSingle() : { data: null }
  return { title: data?.name || 'MedExTracker' }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile, isAdmin, can } = await requireUser()
  const [{ data: news }, { data: isSuper }, { data: shop }, soon] = await Promise.all([
    supabase.from('announcements').select('message').eq('is_active', true).limit(1),
    supabase.rpc('is_super'),
    supabase.from('pharmacies').select('name,logo').eq('id', profile.pharmacy_id).maybeSingle(),
    can('sale') ? supabase.from('reminders').select('id', { count: 'exact', head: true }).eq('status', 'pending').lte('remind_on', addDays(todayPK(), SOON_DAYS)) : Promise.resolve({ count: 0 }),
  ])
  const items = buildNav({ isAdmin, can, isSuper: isSuper === true })
  return (
    <div className="shell">
      <TopNav brand={<>{shop?.logo ? <span className="brand-logo"><img src={shop.logo} alt="" /></span> : <span className="brand-mark"><LogoMark tone="light" size={30} /></span>}<span className="brand-name">{shop?.name || 'MedExTracker'}</span></>} items={items} name={profile.full_name} role={isAdmin ? 'Admin' : 'Staff'} logout={<form action={signOut}><Submit className="secondary">Log out</Submit></form>} />
      <main>
        {(soon.count ?? 0) > 0 && <p className="notice no-print">🔔 {soon.count} customer reminder{soon.count === 1 ? '' : 's'} due within {SOON_DAYS} days. <Link href="/reminders">View and message on WhatsApp</Link></p>}
        {news?.[0] && <p className="notice no-print">📢 {news[0].message}</p>}
        {children}
      </main>
    </div>
  )
}
