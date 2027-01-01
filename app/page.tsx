import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { fontVars } from './fonts'
import { BRAND, Footer, Header, I, PosMock, TourCredit, TourProfit, TourSell, TourStock, VisBars, VisFefo } from './landing'
import { Count, Motion, Tour } from './landing-client'
import './landing.css'

export const metadata = {
  title: `${BRAND} — Billing, stock and expiry control for pharmacies`,
  description: 'Fast FEFO billing, expiry and low-stock alerts, credit ledgers, purchases and profit reports for your pharmacy.',
}

const d = (n: number) => ({ ['--d' as string]: n }) as CSSProperties

const RIBBON = ['FEFO billing', 'Expiry alerts', 'Credit ledger', 'Barcode ready', 'Thermal receipts', 'Batch tracking', 'Refill reminders', 'Profit reports', 'Staff permissions', 'Cash closing']

const STATS = [
  { to: 2, suffix: '', label: 'Simple plans: monthly or yearly' },
  { to: 9, suffix: '', label: 'Core modules in one system' },
  { to: 1, suffix: ' key', label: 'F9 completes a sale' },
  { to: 100, suffix: '%', label: 'Batch and expiry tracking' },
]

const PROBLEMS = [
  { icon: I.warn, t: 'Medicines expire on the shelf', b: 'Nobody checks every batch, so stock quietly expires and the loss comes straight out of your profit.', fix: 'Expiry and low-stock alerts, every day.' },
  { icon: I.book, t: 'Credit lost in notebooks', b: 'Customer dues are scattered across registers and memory. Payments get forgotten, money stays out.', fix: 'A running credit ledger for every customer.' },
  { icon: I.wallet, t: 'No idea of the real profit', b: 'Sales are visible, but purchase cost, expenses and returns are not. You never know what you truly earned.', fix: 'Profit and loss, calculated automatically.' },
]

const TOUR = [
  { label: 'Sell', title: 'Counter billing', body: 'Search or scan, press F9, print the receipt. Oldest batch is picked for you.' },
  { label: 'Stock', title: 'Expiry and stock alerts', body: 'Colour-coded warnings for near-expiry and running-out medicines.' },
  { label: 'Credit', title: 'Customer credit ledger', body: 'See who owes what and remind them on WhatsApp in one tap.' },
  { label: 'Profit', title: 'Daily profit and loss', body: 'Sales, expenses and net profit, always up to date.' },
]

const STEPS = [
  { n: '1', t: 'Add your stock', b: 'Enter medicines with batches, expiry dates and prices, or add stock through a purchase from your supplier.' },
  { n: '2', t: 'Sell in seconds', b: 'Search or scan, add to the bill and press F9. The system picks the batch that expires first and prints the receipt.' },
  { n: '3', t: 'See the full picture', b: 'Alerts, credit balances, expenses and daily profit update live, so you decide with real numbers.' },
]

type Feat = { icon: typeof I.box; t: string; b: string; span: string; vis?: ReactNode }
const FEATURES: Feat[] = [
  { icon: I.receipt, t: 'Fast POS billing', b: 'Keyboard-first counter screen with hold bills, discounts, returns and 80mm thermal receipts.', span: 'lp-b4' },
  { icon: I.box, t: 'Inventory by batch', b: 'Every medicine tracked by batch, expiry and quantity, with full history.', span: 'lp-b2' },
  { icon: I.clock, t: 'FEFO selling', b: 'First-expiry-first-out, applied automatically at the counter.', span: 'lp-b2', vis: <VisFefo /> },
  { icon: I.bell, t: 'Expiry and low-stock alerts', b: 'Colour-coded warnings before stock is wasted or runs out.', span: 'lp-b2' },
  { icon: I.truck, t: 'Suppliers and purchases', b: 'Record purchases and see exactly what you owe and to whom.', span: 'lp-b2' },
  { icon: I.users, t: 'Customers and credit', b: 'Profiles, credit balances and payment history, with WhatsApp reminders.', span: 'lp-b2' },
  { icon: I.chart, t: 'Profit and reports', b: 'Daily, weekly and monthly sales and profit. Export to a spreadsheet in one click.', span: 'lp-b4', vis: <VisBars /> },
  { icon: I.pill, t: 'Prescriptions and refills', b: 'Save prescription photos and get a reminder when a regular customer is due a refill.', span: 'lp-b3' },
  { icon: I.wallet, t: 'Expenses and cash closing', b: 'Log rent, salaries and bills, then close the day with a cash count that matches.', span: 'lp-b3' },
]

const ROLES = [
  { t: 'Admin / Owner', items: ['Full control of the pharmacy', 'Purchase prices and profit', 'Suppliers, expenses and reports', 'Add staff and set permissions'] },
  { t: 'Pharmacist', items: ['Add and manage stock', 'View expiry and low-stock alerts', 'Handle returns and customers', 'No access to profit figures'] },
  { t: 'Cashier', items: ['Make sales at the counter', 'Print invoices and receipts', 'Only the permissions you give', 'Purchase price always hidden'] },
]

// Name, price, length and staff limit come from the super admin's plans; only the wording lives here
async function loadPlans() {
  try {
    // Visitors are not logged in and cannot read `plans` themselves, so read the public fields on the server
    const { data } = await createAdminClient().from('plans').select('id, name, price, months, staff_limit').eq('is_active', true).order('months')
    return (data ?? []).map(p => ({
      id: p.id as string,
      name: p.name as string,
      price: p.price > 0 ? `Rs ${Number(p.price).toLocaleString('en-PK')}` : 'Contact us',
      per: p.price <= 0 ? '' : p.months === 1 ? 'month' : p.months === 12 ? 'year' : `${p.months} months`,
      desc: p.months === 1 ? 'Flexible month-to-month plan.' : p.months >= 12 ? 'Best for established pharmacies.' : `One payment for ${p.months} months.`,
      items: ['All features unlocked', p.staff_limit == null ? 'Staff logins with permissions' : `Up to ${p.staff_limit} staff logins`, 'Support when you need it'],
      pop: p.months === 1,
    }))
  } catch {
    return []
  }
}

const FAQS = [
  { q: 'Do I need to install anything?', a: 'No. It runs in the browser on any computer, tablet or phone. Open the link, log in and start billing.' },
  { q: 'How does FEFO work?', a: 'FEFO means first-expiry-first-out. When you sell a medicine, the system automatically takes it from the batch that expires soonest, so older stock is used up first and less is wasted.' },
  { q: 'Can my staff see my profit or purchase prices?', a: 'Only if you allow it. Purchase prices are stored separately and visible to the admin only. Each staff member gets only the permissions you choose.' },
  { q: 'Can I track customers who buy on credit?', a: 'Yes. Every customer has a credit ledger showing what they owe and what they have paid, and you can send a reminder on WhatsApp.' },
  { q: 'Does it work with a thermal printer?', a: 'Yes. Invoices print from the browser. Choose your 80mm thermal printer or save as PDF.' },
  { q: 'Is my data safe?', a: 'Each pharmacy’s data is isolated at the database level with row-level security, so no other account can ever read it. Nothing is deleted if a subscription ends. Access is simply paused.' },
  { q: 'What happens if I stop paying?', a: 'You keep all your data. Access is paused until you renew. Nothing is deleted if you decide to wait.' },
  { q: 'How do I get started?', a: 'Create your account, add your pharmacy details and choose the Monthly or Yearly plan. Pay with the method shown and your access starts as soon as the payment is verified.' },
]

const Words = ({ text, hl }: { text: string; hl?: boolean }) => (
  <>
    {text.split(' ').map((w, i) => (
      <span key={i}>
        <span className="lp-w"><span style={{ ['--i' as string]: i + (hl ? 4 : 0) } as CSSProperties}>{w}</span></span>{' '}
      </span>
    ))}
  </>
)

export default async function Home() {
  let loggedIn = false
  try {
    const supabase = await createClient()
    const { data } = await supabase.auth.getClaims()
    loggedIn = !!data?.claims
  } catch {}
  const cta = loggedIn ? '/dashboard' : '/login?mode=signup'
  const plans = await loadPlans()
  const ribbon = RIBBON.map(r => <span key={r}>{r}</span>)

  return (
    <div className={`lp ${fontVars}`}>
      <Motion />
      <Header loggedIn={loggedIn} />

      {/* HERO */}
      <section className="lp-hero">
        <div className="lp-x lp-hero-in">
          <div className="lp-hero-copy">
            <span className="lp-badge lp-fade"><span className="lp-dot" /> Built for modern pharmacies</span>
            <h1>
              <Words text="Run your pharmacy with" />
              <span className="lp-hl"><Words text="zero guesswork." hl /></span>
            </h1>
            <p className="lp-lead lp-fade" style={d(1)}>
              Bill customers in seconds, sell the oldest stock first, catch expiring medicines early and see your real profit every day. All in one system.
            </p>
            <div className="lp-cta lp-fade" style={d(2)}>
              <Link href={cta} className="lp-btn">{loggedIn ? 'Open dashboard' : 'Get started'} <I.arrow /></Link>
              <a href="#tour" className="lp-btn lp-btn-outline">See it in action</a>
            </div>
            <ul className="lp-checks lp-fade" style={d(3)}>
              {['Monthly or yearly plans', 'Works on any device', 'Set up in minutes'].map(t => <li key={t}><I.check />{t}</li>)}
            </ul>
          </div>
          <div className="lp-fade" style={d(3)}><PosMock /></div>
        </div>
      </section>

      {/* RIBBON */}
      <div className="lp-ribbon" aria-hidden="true">
        <div className="lp-track-run">{ribbon}{ribbon}{ribbon}{ribbon}</div>
      </div>

      {/* STATS */}
      <div className="lp-x lp-stats">
        {STATS.map((s, i) => (
          <div key={s.label} className="lp-stat" data-reveal style={d(i)}>
            <strong><Count to={s.to} suffix={s.suffix} /></strong>
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      {/* PROBLEM */}
      <section className="lp-section">
        <div className="lp-x">
          <div data-reveal>
            <p className="lp-eyebrow">The problem</p>
            <h2>Running a pharmacy on paper<br />costs you money.</h2>
          </div>
          <div className="lp-grid3">
            {PROBLEMS.map((p, i) => (
              <div key={p.t} className="lp-card lp-prob" data-reveal style={d(i)}>
                <span className="lp-ic lp-ic-warn"><p.icon /></span>
                <h3>{p.t}</h3>
                <p>{p.b}</p>
                <div className="lp-fix"><I.check />{p.fix}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TOUR */}
      <section id="tour" className="lp-section lp-dark">
        <div className="lp-x">
          <div data-reveal>
            <p className="lp-eyebrow">Product tour</p>
            <h2>One system. Every part of your counter.</h2>
            <p className="lp-sub">Sample data shown. Hover to pause, or click any tab to explore.</p>
          </div>
          <div data-reveal style={d(1)}>
            <Tour tabs={TOUR} panels={[<TourSell key="a" />, <TourStock key="b" />, <TourCredit key="c" />, <TourProfit key="d" />]} />
          </div>
        </div>
      </section>

      {/* HOW */}
      <section id="how" className="lp-section lp-soft">
        <div className="lp-x">
          <div className="lp-center" data-reveal>
            <p className="lp-eyebrow">How it works</p>
            <h2>Up and running in three steps</h2>
          </div>
          <div className="lp-steps" data-reveal>
            {STEPS.map(s => (
              <div key={s.n} className="lp-step">
                <span className="lp-num">{s.n}</span>
                <div className="lp-card">
                  <h3>{s.t}</h3>
                  <p>{s.b}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="lp-note" data-reveal>
            <b>Example:</b> A medicine has two batches, one expiring in November and one next year. At the counter the system picks the November batch automatically, so nothing expires unsold.
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="lp-section">
        <div className="lp-x">
          <div data-reveal>
            <p className="lp-eyebrow">Features</p>
            <h2>Everything your pharmacy needs</h2>
            <p className="lp-sub">From the first sale of the morning to the cash count at night, without registers or spreadsheets.</p>
          </div>
          <div className="lp-bento">
            {FEATURES.map((f, i) => (
              <div key={f.t} className={`lp-card lp-glow ${f.span}`} data-reveal style={d(i % 3)}>
                <span className="lp-ic"><f.icon /></span>
                <h3>{f.t}</h3>
                <p>{f.b}</p>
                {f.vis}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ROLES */}
      <section className="lp-section lp-soft">
        <div className="lp-x">
          <div className="lp-center" data-reveal>
            <p className="lp-eyebrow">Built for the whole team</p>
            <h2>The right access for everyone</h2>
          </div>
          <div className="lp-grid3">
            {ROLES.map((r, i) => (
              <div key={r.t} className="lp-card lp-glow" data-reveal style={d(i)}>
                <h3>{r.t}</h3>
                <ul className="lp-list">{r.items.map(t => <li key={t}><I.check />{t}</li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="lp-section">
        <div className="lp-x">
          <div className="lp-center" data-reveal>
            <p className="lp-eyebrow">Pricing</p>
            <h2>Simple plans, no surprises</h2>
            <p className="lp-sub">Choose monthly or yearly. Your data is never deleted if you pause.</p>
          </div>
          {!plans.length && <p className="lp-sub" style={{ textAlign: 'center' }}>Prices are unavailable right now. Please try again shortly.</p>}
          <div className="lp-grid3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', maxWidth: 820, marginInline: 'auto' }}>
            {plans.map((p, i) => (
              <div key={p.id} className={`lp-card lp-glow lp-price ${p.pop ? 'pop' : ''}`} data-reveal style={d(i)}>
                <div className="lp-price-head">
                  {p.pop && <span className="lp-flag">MOST POPULAR</span>}
                  <h3>{p.name}</h3>
                  <p>{p.desc}</p>
                  <div className="lp-amt">{p.price} {p.per && <small>/ {p.per}</small>}</div>
                </div>
                <div className="lp-price-body">
                  <ul className="lp-list">{p.items.map(t => <li key={t}><I.check />{t}</li>)}</ul>
                  <Link href={cta} className={`lp-btn ${p.pop ? '' : 'lp-btn-outline'}`}>Get started</Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECURITY */}
      <section style={{ paddingBottom: 104 }}>
        <div className="lp-x" data-reveal>
          <div className="lp-split">
            <span className="lp-split-panel" />
            <div className="lp-split-aside">
              <span className="lp-ic"><I.shield /></span>
              <h2>Your pharmacy&apos;s data stays yours</h2>
              <p>Sales, stock and customer records are sensitive. Only you, and the staff you choose, can ever see them.</p>
            </div>
            <div className="lp-split-body">
              <ul className="lp-list" style={{ marginTop: 0, gap: 18, fontSize: '.95rem' }}>
                {[
                  'Database-level isolation: no other pharmacy can read your data.',
                  'Purchase prices live in a separate table that only the admin can read.',
                  'Granular permissions for every staff member.',
                  'If a subscription ends, nothing is deleted. Access is simply paused.',
                ].map(t => <li key={t}><I.check />{t}</li>)}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="lp-section lp-soft">
        <div className="lp-x lp-faq">
          <div data-reveal="left">
            <p className="lp-eyebrow">FAQ</p>
            <h2>Questions, answered</h2>
            <p className="lp-sub">Still unsure? Contact us and we will walk you through it.</p>
          </div>
          <div className="lp-qa" data-reveal="right">
            {FAQS.map(f => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="lp-section">
        <div className="lp-x" data-reveal>
          <div className="lp-split dark">
            <span className="lp-split-panel" />
            <div className="lp-split-aside">
              <h2 className="lp-final-h">Stop guessing. Start running your pharmacy with real numbers.</h2>
            </div>
            <div className="lp-split-body">
              <p style={{ color: '#d9d0e8', maxWidth: 420 }}>Create your pharmacy account in a minute and pick a plan. No setup fee.</p>
              <div className="lp-cta">
                <Link href={cta} className="lp-btn">{loggedIn ? 'Open dashboard' : 'Get started'} <I.arrow /></Link>
                <a href="#features" className="lp-btn lp-btn-ghost">Explore features</a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  )
}
