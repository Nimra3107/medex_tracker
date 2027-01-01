'use client'
import { useFormStatus } from 'react-dom'

export function Submit({ children, className, confirm }: { children: React.ReactNode; className?: string; confirm?: string }) {
  const { pending } = useFormStatus()
  return (
    <button className={className} disabled={pending} onClick={e => { if (confirm && !window.confirm(confirm)) e.preventDefault() }}>
      {pending ? 'Please wait...' : children}
    </button>
  )
}
