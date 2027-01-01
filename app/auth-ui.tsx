'use client'
import { LogoMark } from './logo'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useFormStatus } from 'react-dom'
import { I } from './landing'
import './auth.css'

const Ic = {
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  lock: <><rect x="4" y="11" width="16" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4 4-6 8-6s7.200 2 8 6" /></>,
  phone: <><path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></>,
  store: <><path d="M4 10v10h16V10M3 10l2-6h14l2 6" /><path d="M9 20v-5h6v5" /></>,
  eye: <><path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  eyeoff: <><path d="M3 3l18 18M10.600 6.100A9.800 9.800 0 0 1 12 5c6.500 0 10 7 10 7a17 17 0 0 1-3.200 4M6.300 6.300A16 16 0 0 0 2 12s3.500 7 10 7c1.600 0 3-.4 4.300-1" /></>,
}
const Svg = ({ d }: { d: ReactNode }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)

export function Field({ id, name, type = 'text', label, icon, autoComplete, minLength, required = true, defaultValue }: {
  defaultValue?: string; id: string; name: string; type?: string; label: string; icon?: keyof typeof Ic; autoComplete?: string; minLength?: number; required?: boolean
}) {
  const [show, setShow] = useState(false)
  const isPw = type === 'password'
  return (
    <div className="fi">
      <input id={id} name={name} type={isPw && show ? 'text' : type} placeholder=" " defaultValue={defaultValue} autoComplete={autoComplete} minLength={minLength} required={required} />
      <label htmlFor={id}>{label}</label>
      {isPw ? (
        <button type="button" className="fi-ic fi-btn" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
          <Svg d={show ? Ic.eyeoff : Ic.eye} />
        </button>
      ) : icon ? <span className="fi-ic"><Svg d={Ic[icon]} /></span> : null}
    </div>
  )
}

export function Go({ children, pending }: { children: ReactNode; pending: string }) {
  const { pending: p } = useFormStatus()
  return <button className="au-btn" disabled={p}>{p ? pending : children}</button>
}

export function Back() {
  return <Link href="/" className="au-back"><I.arrow className="au-back-ic" />Back to website</Link>
}

function Item({ i, children, className = '' }: { i: number; children: ReactNode; className?: string }) {
  return <div className={`ds-item ${className}`} style={{ ['--i' as string]: i }}>{children}</div>
}

function Perks({ items }: { items: string[] }) {
  return <ul className="au-perks">{items.map(t => <li key={t}><I.check />{t}</li>)}</ul>
}

type Actions = { signIn: (f: FormData) => void | Promise<void>; signUp: (f: FormData) => void | Promise<void> }

/** Log in <-> Create account in one glow card with a diagonal sweep */
export function AuthSwitch({ actions, error, start = 'a' }: { actions: Actions; error?: string; start?: 'a' | 'b' }) {
  const [view, setView] = useState<'a' | 'b'>(start)
  const [moving, setMoving] = useState(false)
  const go = (to: 'a' | 'b') => { if (to === view) return; setMoving(true); setView(to); document.title = to === 'a' ? 'Log in · MedExTracker' : 'Create account · MedExTracker' }
  const flash = error ? <div className="au-flash" role="alert">{error}</div> : null

  const loginForm = (
    <div className="ds-form">
      <Item i={0}><h1>Welcome back</h1></Item>
      <Item i={1}><p className="au-sub">Log in to your pharmacy dashboard.</p></Item>
      {flash}
      <form action={actions.signIn} className="au-fields">
        <Item i={2}><Field id="li-email" name="email" type="email" label="Email" icon="mail" autoComplete="email" /></Item>
        <Item i={3}><Field id="li-pw" name="password" type="password" label="Password" autoComplete="current-password" /></Item>
        <Item i={4}><Go pending="Logging in…">Log in</Go></Item>
      </form>
      <Item i={5}><p className="au-alt">New pharmacy? <a href="#" onClick={e => { e.preventDefault(); go('b') }}>Create an account</a></p></Item>
      <Item i={6}><Back /></Item>
    </div>
  )
  const loginAside = (
    <div className="ds-aside">
      <Item i={0}><Link href="/" className="au-logo"><span><LogoMark tone="light" size={30} /></span>MedExTracker</Link></Item>
      <Item i={1}><h2>Your counter is ready.</h2></Item>
      <Item i={2}><Perks items={['Fast FEFO billing', 'Expiry and low-stock alerts', "Today's profit at a glance"]} /></Item>
      <Item i={3} className="ds-cta"><button type="button" className="au-ghost" onClick={() => go('b')}>Create account</button></Item>
    </div>
  )

  const signupForm = (
    <div className="ds-form">
      <Item i={0}><h1>Create your account</h1></Item>
      <Item i={1}><p className="au-sub">Register your pharmacy and choose a plan to start.</p></Item>
      {flash}
      <form action={actions.signUp} className="au-fields">
        <Item i={2}><Field id="su-name" name="name" label="Full name" icon="user" autoComplete="name" /></Item>
        <Item i={3}><Field id="su-email" name="email" type="email" label="Email" icon="mail" autoComplete="email" /></Item>
        <Item i={4}><Field id="su-phone" name="phone" type="tel" label="Phone number (03XX XXXXXXX)" icon="phone" autoComplete="tel" /></Item>
        <Item i={5}><Field id="su-pw" name="password" type="password" label="Password (min. 8 characters)" autoComplete="new-password" minLength={8} /></Item>
        <Item i={6}><Go pending="Creating account…">Create account</Go></Item>
      </form>
      <Item i={7}><p className="au-alt">Already registered? <a href="#" onClick={e => { e.preventDefault(); go('a') }}>Log in</a></p></Item>
      <Item i={8}><p className="au-note">Next step: name your pharmacy. Staff members never sign up here. Your admin creates their login.</p></Item>
      <Item i={9}><Back /></Item>
    </div>
  )
  const signupAside = (
    <div className="ds-aside">
      <Item i={0}><Link href="/" className="au-logo"><span><LogoMark tone="light" size={30} /></span>MedExTracker</Link></Item>
      <Item i={1}><h2>Start running your pharmacy.</h2></Item>
      <Item i={2}><Perks items={['All features unlocked', 'Monthly or yearly plans', 'Your data is never deleted']} /></Item>
      <Item i={3} className="ds-cta"><button type="button" className="au-ghost" onClick={() => go('a')}>Log in</button></Item>
    </div>
  )

  return (
    <div className="au-card ds" data-view={view} data-moving={moving ? '' : undefined}>
      <span className="ds-panel" /><span className="ds-sweep" />
      <div className="ds-views">
        <div className="ds-view" data-side="a" data-on={view === 'a' ? '' : undefined}>{loginForm}{loginAside}</div>
        <div className="ds-view" data-side="b" data-on={view === 'b' ? '' : undefined}>{signupAside}{signupForm}</div>
      </div>
    </div>
  )
}

/** Single-view card for the "name your pharmacy" step */
export function SetupCard({ action, signOut, error, defaultName }: {
  defaultName?: string; action: (f: FormData) => void | Promise<void>; signOut: () => void | Promise<void>; error?: string }) {
  return (
    <div className="au-card au-single">
      <div className="au-head">
        <Link href="/" className="au-logo"><span><LogoMark tone="light" size={30} /></span>MedExTracker</Link>
        <h2>One last step</h2>
        <p>Tell us about your pharmacy and you are ready to start billing.</p>
      </div>
      <div className="au-body">
        {error && <div className="au-flash" role="alert">{error}</div>}
        <form action={action} className="au-fields">
          <Field id="sp-ph" name="pharmacy" label="Pharmacy name" icon="store" />
          <Field id="sp-name" name="name" defaultValue={defaultName} label="Your full name" icon="user" autoComplete="name" />
          <Go pending="Setting up…">Start using MedExTracker</Go>
        </form>
        <form action={signOut}><button className="au-link">Log out</button></form>
        <Back />
      </div>
    </div>
  )
}
