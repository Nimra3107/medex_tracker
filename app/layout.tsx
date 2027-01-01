import './globals.css'
import { fontVars } from './fonts'

export const metadata = { title: 'MedExTracker' }
export const viewport = { width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className={fontVars} suppressHydrationWarning>{children}</body></html>
}
