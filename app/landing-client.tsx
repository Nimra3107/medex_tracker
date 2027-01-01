'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { I } from './landing'

/** Scroll reveal for every [data-reveal] element + animated header shadow. Renders nothing. */
export function Motion() {
  useEffect(() => {
    const root = document.querySelector('.lp') as HTMLElement | null
    if (!root) return
    root.setAttribute('data-js', '')
    const io = new IntersectionObserver(
      es => es.forEach(e => { if (e.isIntersecting) { e.target.setAttribute('data-in', ''); io.unobserve(e.target) } }),
      { threshold: 0.15, rootMargin: '0px 0px -6% 0px' },
    )
    root.querySelectorAll('[data-reveal]').forEach(el => io.observe(el))
    const head = root.querySelector('.lp-header')
    const onScroll = () => head?.toggleAttribute('data-scrolled', window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    const onMove = (e: PointerEvent) => {
      const c = (e.target as HTMLElement).closest?.('.lp-glow') as HTMLElement | null
      if (!c) return
      const r = c.getBoundingClientRect()
      c.style.setProperty('--mx', `${e.clientX - r.left}px`)
      c.style.setProperty('--my', `${e.clientY - r.top}px`)
    }
    root.addEventListener('pointermove', onMove)
    return () => { io.disconnect(); window.removeEventListener('scroll', onScroll); root.removeEventListener('pointermove', onMove) }
  }, [])
  return null
}

// Shown as the final number straight away: no count-up while scrolling
export function Count({ to, suffix = '' }: { to: number; suffix?: string }) {
  return <span>{to}{suffix}</span>
}

type Tab = { label: string; title: string; body: string }

/** Auto-playing product tour with a diagonal sweep between views */
export function Tour({ tabs, panels }: { tabs: Tab[]; panels: ReactNode[] }) {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const icons = [I.receipt, I.clock, I.book, I.chart]
  useEffect(() => {
    if (paused) return
    const t = setTimeout(() => setI(v => (v + 1) % tabs.length), 6000)
    return () => clearTimeout(t)
  }, [i, paused, tabs.length])
  return (
    <div className="lp-tour" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="lp-tabs" role="tablist">
        {tabs.map((t, k) => {
          const Icon = icons[k]
          return (
            <button key={t.label} role="tab" aria-selected={k === i} className="lp-tab" data-on={k === i ? '' : undefined} data-paused={paused ? '' : undefined} onClick={() => setI(k)}>
              <span className="lp-tab-ic"><Icon /></span>
              <span>
                <b>{t.label}</b>
                <small>{t.body}</small>
              </span>
              <i className="lp-tab-bar" />
            </button>
          )
        })}
      </div>
      <div className="lp-stagebox">
        <div className="lp-sweep" key={`s${i}`} />
        <div className="lp-stage-head"><span className="lp-pill">{tabs[i].label}</span><b>{tabs[i].title}</b></div>
        <div className="lp-panel-in" key={i}>{panels[i]}</div>
      </div>
    </div>
  )
}
