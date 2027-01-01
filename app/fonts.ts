import localFont from 'next/font/local'

// Self-hosted (latin subset, SIL Open Font License) so the text never falls back to Arial when Google Fonts is unreachable
const body = localFont({ src: './font-files/figtree-latin.woff2', weight: '300 900', variable: '--font-body', display: 'swap' })
const display = localFont({ src: './font-files/plus-jakarta-sans-latin.woff2', weight: '200 800', variable: '--font-display', display: 'swap' })
export const fontVars = `${body.variable} ${display.variable}`
