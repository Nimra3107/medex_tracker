'use client'

import { useState } from 'react'

/** Password box with a Show / Hide button, so an admin can see what they are typing */
export function PasswordInput({ name, label, required = true, placeholder, autoComplete = 'new-password' }: {
  name: string; label: string; required?: boolean; placeholder?: string; autoComplete?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <label>{label}
      <span className="price-row">
        <input name={name} type={show ? 'text' : 'password'} minLength={8} required={required} placeholder={placeholder} autoComplete={autoComplete} />
        <button type="button" className="secondary" onClick={() => setShow(s => !s)}>{show ? 'Hide' : 'Show'}</button>
      </span>
    </label>
  )
}
