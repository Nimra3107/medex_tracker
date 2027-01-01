/** Brand mark: a two-tone shield with a cross. "color" is for light backgrounds, "light" for dark / purple ones. */
export function LogoMark({ tone = 'color', size = 36 }: { tone?: 'color' | 'light'; size?: number }) {
  const left = tone === 'color' ? '#4a2660' : '#ffffff'
  const right = tone === 'color' ? '#8b57ab' : '#cdb2e0'
  const cross = tone === 'color' ? '#ffffff' : '#4a2660'
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 64 74" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
      <path d="M32 1 4 11v24c0 18 13 31 28 38V1Z" fill={left} />
      <path d="M32 1l28 10v24c0 18-13 31-28 38V1Z" fill={right} />
      <path d="M26 20h12v10h10v12H38v10H26V42H16V30h10Z" fill={cross} />
    </svg>
  )
}
