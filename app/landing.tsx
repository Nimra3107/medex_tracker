import Link from 'next/link'
import type { ReactNode } from 'react'

import { LogoMark } from './logo'
export const BRAND = 'MedExTracker'

type P = { className?: string }
const svg = (d: ReactNode, size = 22) =>
  function Icon({ className }: P) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
        {d}
      </svg>
    )
  }

export const I = {
  check: svg(<path d="M20 6 9 17l-5-5" />, 16),
  arrow: svg(<path d="M5 12h14M13 6l6 6-6 6" />, 16),
  menu: svg(<path d="M4 7h16M4 12h16M4 17h16" />),
  cross: svg(<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" />, 20),
  clock: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  box: svg(<><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="m3 8 9 5 9-5M12 13v8" /></>),
  pill: svg(<><rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-35 12 12)" /><path d="m9 8 7 7" /></>),
  receipt: svg(<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>),
  book: svg(<><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 21V5M9 8h6" /></>),
  truck: svg(<><path d="M2 6h12v10H2zM14 10h4l4 3v3h-8" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>),
  users: svg(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.5 3.2-5.5 6.5-5.5s5.9 2 6.5 5.5M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .5 3.2 2.3 3.5 5" /></>),
  chart: svg(<><path d="M4 20V4M4 20h16" /><path d="m8 15 3-4 3 2 4-6" /></>),
  wallet: svg(<><path d="M3 7a2 2 0 0 1 2-2h13v4" /><rect x="3" y="7" width="18" height="13" rx="2" /><circle cx="16.5" cy="13.5" r="1" /></>),
  bell: svg(<><path d="M6 17V11a6 6 0 1 1 12 0v6l2 2H4z" /><path d="M10 21h4" /></>),
  shield: svg(<><path d="M12 3 4 6v6c0 4.5 3.3 8 8 9 4.7-1 8-4.5 8-9V6z" /><path d="m9 12 2 2 4-4" /></>, 24),
  warn: svg(<><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17.5v.01" /></>),
  repeat: svg(<><path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2" /><path d="M20 4v5h-5M4 20v-5h5" /></>),
  trend: svg(<><path d="m3 17 6-6 4 4 8-9" /><path d="M15 6h6v6" /></>),
  scan: svg(<><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10" /></>),
}

/* ------------------------------------------------------------------ chrome */

const NAV = [
  { href: '#tour', label: 'Product' },
  { href: '#features', label: 'Features' },
  { href: '#how', label: 'How it works' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
]

function Logo({ tone = 'color' }: { tone?: 'color' | 'light' }) {
  return (
    <Link href="/" className="lp-logo">
      <span className="lp-logo-mark"><LogoMark tone={tone} size={30} /></span>
      <span>{BRAND}</span>
    </Link>
  )
}

export function Header({ loggedIn }: { loggedIn: boolean }) {
  return (
    <header className="lp-header">
      <div className="lp-x lp-header-in">
        <Logo />
        <div className="lp-menu">
          {NAV.map(n => <a key={n.href} href={n.href}>{n.label}</a>)}
        </div>
        <div className="lp-actions">
          {!loggedIn && <Link href="/login" className="lp-textlink">Log in</Link>}
          <Link href={loggedIn ? '/dashboard' : '/login?mode=signup'} className="lp-btn lp-btn-sm">{loggedIn ? 'Open dashboard' : 'Get started'}</Link>
          <details className="lp-burger">
            <summary aria-label="Open menu"><I.menu /></summary>
            <div className="lp-drop">
              {NAV.map(n => <a key={n.href} href={n.href}>{n.label}</a>)}
              <Link href={loggedIn ? '/dashboard' : '/login'}>{loggedIn ? 'Open dashboard' : 'Log in / Get started'}</Link>
            </div>
          </details>
        </div>
      </div>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="lp-footer">
      <div className="lp-x lp-footer-in">
        <div>
          <Logo tone="light" />
          <p className="lp-muted" style={{ fontSize: '.9rem', maxWidth: 360, marginTop: 14 }}>
            Billing, stock, expiry tracking and profit reports for pharmacies, in one simple system.
          </p>
        </div>
        <div>
          <h4>Product</h4>
          <ul>
            <li><a href="#tour">Product tour</a></li>
            <li><a href="#features">Features</a></li>
            <li><a href="#pricing">Pricing</a></li>
            <li><a href="#faq">FAQ</a></li>
          </ul>
        </div>
        <div>
          <h4>Account</h4>
          <ul>
            <li><Link href="/login">Log in</Link></li>
            <li><Link href="/login">Register your pharmacy</Link></li>
          </ul>
        </div>
      </div>
      <div className="lp-copy">© {new Date().getFullYear()} {BRAND}. All rights reserved.</div>
    </footer>
  )
}

/* ------------------------------------------------------------------ hero mock (looping CSS animation) */

export function PosMock() {
  const lines = [
    ['Panadol 500mg × 2', 'Batch B2417 · exp 03/2027', '120'],
    ['Augmentin 625mg', 'Batch A9921 · exp 11/2026', '640'],
    ['ORS Sachet × 4', 'Batch O1180 · exp 08/2027', '100'],
  ]
  return (
    <div className="lp-stage">
      <div className="lp-pos">
        <div className="lp-bar"><i /><i /><i /><span>New sale · Counter 1</span><em className="lp-fefo">FEFO on</em></div>
        <div className="lp-pos-body">
          <div className="lp-cart">
            <div className="lp-search"><I.scan className="lp-s-ic" /><span className="lp-type">Search medicine or scan barcode…</span><kbd>F2</kbd></div>
            <div className="lp-lines">
              {lines.map((l, k) => (
                <div key={l[0]} className="lp-line" style={{ ['--i' as string]: k }}>
                  <span className="lp-pillico"><I.pill /></span>
                  <div><b>{l[0]}</b><small>{l[1]}</small></div>
                  <strong>Rs {l[2]}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="lp-sum">
            <h4>Bill summary</h4>
            <div className="lp-sum-row"><span>Items</span><b>7</b></div>
            <div className="lp-sum-row"><span>Discount</span><b>Rs 0</b></div>
            <div className="lp-pay"><span className="on">Cash</span><span>Credit</span></div>
            <div className="lp-total">
              <div><span>Total payable</span><strong>Rs 860</strong></div>
              <i className="lp-complete">Complete · F9</i>
            </div>
          </div>
        </div>
        <div className="lp-done"><I.check /> Sale complete · Invoice #1042</div>
      </div>
      <div className="lp-float lp-f1">
        <span className="ic"><I.warn /></span>
        <div><small>Expiring in 30 days</small><b>Amoxil 500mg · 12 strips</b></div>
      </div>
      <div className="lp-float lp-f2">
        <span className="ic"><I.trend /></span>
        <div><small>Today&apos;s profit</small><b>Rs 18,450</b></div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ tour panels */

export function TourSell() {
  const rows = [['Panadol 500mg × 2', 'B2417', '120'], ['Augmentin 625mg', 'A9921', '640'], ['ORS Sachet × 4', 'O1180', '100'], ['Brufen 400mg × 1', 'R3302', '85']]
  return (
    <div className="lp-mini">
      {rows.map((r, k) => (
        <div key={r[0]} className="lp-mrow" style={{ ['--i' as string]: k }}>
          <span className="lp-pillico"><I.pill /></span>
          <div><b>{r[0]}</b><small>Batch {r[1]} · picked automatically</small></div>
          <strong>Rs {r[2]}</strong>
        </div>
      ))}
      <div className="lp-mtotal" style={{ ['--i' as string]: 4 }}><span>Total</span><b>Rs 945</b><i>F9 · Complete</i></div>
    </div>
  )
}

export function TourStock() {
  const rows = [
    ['Amoxil 500mg', 'Expires in 12 days', 18, 'r'],
    ['Brufen 400mg', 'Expires in 26 days', 34, 'r'],
    ['Insulin 100IU', 'Only 4 left', 22, 'y'],
    ['Ventolin Inhaler', 'Only 3 left', 16, 'y'],
    ['Panadol 500mg', 'Healthy · 420 left', 88, 'g'],
  ]
  return (
    <div className="lp-mini">
      {rows.map((r, k) => (
        <div key={r[0] as string} className="lp-mrow lp-mrow-bar" style={{ ['--i' as string]: k }}>
          <div className="grow">
            <div className="top"><b>{r[0]}</b><span className={`lp-tag ${r[3]}`}>{r[1]}</span></div>
            <div className="lp-track"><i className={r[3] as string} style={{ ['--w' as string]: `${r[2]}%` }} /></div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function TourCredit() {
  const rows = [['Bilal Ahmed', 'Rs 360', 'y'], ['Ayesha Khan', 'Rs 1,250', 'r'], ['Hamza Raza', 'Rs 0', 'g'], ['Sana Malik', 'Rs 480', 'y']]
  return (
    <div className="lp-mini">
      {rows.map((r, k) => (
        <div key={r[0]} className="lp-mrow" style={{ ['--i' as string]: k }}>
          <span className="lp-avatar">{r[0].split(' ').map(w => w[0]).join('')}</span>
          <div><b>{r[0]}</b><small>Credit balance</small></div>
          <span className={`lp-tag ${r[2]}`}>{r[1]}</span>
        </div>
      ))}
      <div className="lp-wa" style={{ ['--i' as string]: 4 }}>Send WhatsApp reminder to 3 customers →</div>
    </div>
  )
}

export function TourProfit() {
  const bars = [38, 52, 46, 68, 60, 78, 72, 88, 66, 84, 94, 86]
  return (
    <div className="lp-mini">
      <div className="lp-kpis">
        <div className="lp-kpi"><small>Sales</small><b>Rs 64,200</b></div>
        <div className="lp-kpi"><small>Expenses</small><b>Rs 9,800</b></div>
        <div className="lp-kpi hi"><small>Net profit</small><b>Rs 18,450</b></div>
      </div>
      <div className="lp-bars">{bars.map((b, i) => <i key={i} style={{ ['--h' as string]: `${b}%`, ['--i' as string]: i }} />)}</div>
    </div>
  )
}

/* ------------------------------------------------------------------ feature visuals */

export function VisFefo() {
  return (
    <div className="lp-vis lp-vis-fefo">
      {[['Nov 2026', 'Sold first', 'on'], ['Mar 2027', 'Next', ''], ['Aug 2027', 'Later', '']].map(b => (
        <div key={b[0]} className={`lp-batch ${b[2]}`}><b>{b[0]}</b><small>{b[1]}</small></div>
      ))}
    </div>
  )
}

export function VisBars() {
  const bars = [30, 46, 38, 60, 52, 72, 66, 84, 70, 92]
  return <div className="lp-vis lp-bars lp-bars-sm">{bars.map((b, i) => <i key={i} style={{ ['--h' as string]: `${b}%`, ['--i' as string]: i }} />)}</div>
}
