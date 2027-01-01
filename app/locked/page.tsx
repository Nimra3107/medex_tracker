import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { LockedNav } from '@/app/locked-shell'

const TILES = [
  ['New Sale', 'Fast FEFO billing with receipts'], ['Inventory', 'Medicines, batches and expiry'], ['Alerts', 'Expiry and low-stock warnings'],
  ['Customers', 'Credit ledger and refill reminders'], ['Suppliers', 'Purchases and supplier payments'], ['Reports', 'Sales, stock and expiry reports'],
  ['Profit', 'Real profit and cash closing'], ['Staff', 'Logins with permissions'],
]

export const metadata = { title: 'Get started · MedExTracker' }

export default async function Locked() {
  const { supabase, profile } = await getSession()
  if (!profile) redirect('/setup')
  const { data: sub, error } = await supabase.rpc('my_subscription')
  if (error) throw new Error(error.message)
  if (sub.live && profile.is_active) redirect('/dashboard')
  const owner = profile.role === 'admin' && profile.is_active
  return (
    <div className="shell">
      <LockedNav supabase={supabase} profile={profile} name={sub.name} />
      <main>
        <div className="locked-hero">
          <h1>Welcome, {profile.full_name.split(' ')[0]}!</h1>
          <p>{owner
            ? `Your pharmacy ${sub.name} is ready. Choose a plan to unlock every feature. It takes a minute, and your access starts as soon as the payment is verified.`
            : 'This pharmacy has no active subscription. Please ask the pharmacy owner to renew it.'}</p>
          {owner && <Link href="/billing" className="btn">Choose a plan</Link>}
        </div>
        <div className="locked-tiles">
          {TILES.map(([title, text]) => (
            <Link key={title} href={owner ? '/billing' : '#'} className="locked-tile">
              <svg className="lock-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
              <b>{title}</b><span>{text}</span>
            </Link>
          ))}
        </div>
      </main>
    </div>
  )
}
