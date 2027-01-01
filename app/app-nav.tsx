'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { I } from './landing'

const ICONS = {
  dashboard: I.chart, pos: I.receipt, bills: I.book, inventory: I.box, customers: I.users, suppliers: I.truck, expenses: I.wallet, bank: I.wallet,
  reports: I.chart, profit: I.trend, alerts: I.bell, reminders: I.bell, staff: I.users, settings: I.scan, billing: I.shield, super: I.shield,
}
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS }

const VISIBLE = 6

const Lock = () => (
  <svg className="lock-ic" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
)

/** Top navigation bar: main links inline, the rest under "More"; one menu on small screens */
export function TopNav({ items, name, role, logout, brand, locked = false }: { items: NavItem[]; name: string; role: string; logout: ReactNode; brand: ReactNode; locked?: boolean }) {
  const path = usePathname()
  const [menu, setMenu] = useState<'more' | 'user' | 'mobile' | null>(null)
  const ref = useRef<HTMLElement>(null)
  useEffect(() => setMenu(null), [path])
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(null) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  const on = (n: NavItem) => path === n.href || path.startsWith(n.href + '/')
  const visible = locked ? VISIBLE - 2 : VISIBLE
  const main = items.slice(0, visible), more = items.slice(visible)
  const link = (n: NavItem, cls: string) => {
    const Icon = ICONS[n.icon]
    // before a subscription is bought every feature is shown but locked; it leads to the subscription page
    if (locked && n.href !== '/billing') {
      return <Link key={n.href} href="/billing" className={`${cls} is-locked`} title="Choose a plan to unlock"><Icon />{n.label}<Lock /></Link>
    }
    return <Link key={n.href} href={n.href} className={cls} aria-current={on(n) ? 'page' : undefined}><Icon />{n.label}</Link>
  }
  const toggle = (m: 'more' | 'user' | 'mobile') => setMenu(v => (v === m ? null : m))
  return (
    <header className="topbar no-print" ref={ref}>
      <div className="topbar-in">
        <Link href="/dashboard" className="brand">{brand}</Link>
        <nav className="top-links" aria-label="Main">
          {main.map(n => link(n, 'top-link'))}
          {more.length > 0 && (
            <div className="drop-wrap">
              <button type="button" className={`top-link more-btn ${more.some(on) ? 'is-on' : ''}`} aria-expanded={menu === 'more'} onClick={() => toggle('more')}>
                More <span className="chev" />
              </button>
              {menu === 'more' && <div className="drop">{more.map(n => link(n, 'drop-link'))}</div>}
            </div>
          )}
        </nav>
        <div className="top-right">
          <div className="drop-wrap">
            <button type="button" className="user-btn" aria-expanded={menu === 'user'} onClick={() => toggle('user')}>
              <span className="avatar">{name.trim().charAt(0).toUpperCase()}</span>
              <span className="user-meta"><b>{name}</b><small>{role}</small></span>
              <span className="chev" />
            </button>
            {menu === 'user' && <div className="drop drop-right"><div className="drop-head"><b>{name}</b><small>{role}</small></div>{logout}</div>}
          </div>
          <button type="button" className="burger" aria-label="Menu" aria-expanded={menu === 'mobile'} onClick={() => toggle('mobile')}><I.menu /></button>
        </div>
      </div>
      {menu === 'mobile' && (
        <div className="mobile-menu">
          {items.map(n => link(n, 'drop-link'))}
          <div className="drop-head"><b>{name}</b><small>{role}</small></div>
          {logout}
        </div>
      )}
    </header>
  )
}
