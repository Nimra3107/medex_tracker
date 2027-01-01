'use client'
import { useState } from 'react'
import { waWebLink } from '@/lib/format'

/** "Send on WhatsApp", free (no WhatsApp Business API). The number can be typed or fixed here.
 *  Phones open the share sheet with the bill picture attached. On a computer the picture is downloaded and copied and the
 *  customer's chat opens in WhatsApp Web, where Ctrl+V pastes it. */
export default function WhatsappBill({ phone, customer, shop, invoice, onPhone }: {
  phone: string | null; customer: string | null; shop: string; invoice?: number | string; onPhone?: (p: string) => void
}) {
  const [number, setNumber] = useState(phone ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  async function makeImage() {
    const el = document.querySelector('.receipt') as HTMLElement
    const { default: html2canvas } = await import('html2canvas-pro')
    const draw = (noImages: boolean) => html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true, ignoreElements: e => noImages && e.tagName === 'IMG' })
    let canvas: HTMLCanvasElement
    try { canvas = await draw(false) } catch { canvas = await draw(true) } // a logo that cannot be read must not stop the bill
    const blob = await new Promise<Blob>((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('image'))), 'image/png'))
    return new File([blob], `${invoice ? `Invoice-${invoice}` : 'Bill'}.png`, { type: 'image/png' })
  }

  async function send() {
    if (number.replace(/\D/g, '').length < 10) return setMsg("Enter the customer's WhatsApp number first.")
    setBusy(true); setMsg('')
    try {
      const hello = `Hello${customer ? ` ${customer}` : ''}, thank you for shopping at ${shop}.`
      const file = await makeImage()
      // the share sheet is only used on phones and tablets; on Windows / Mac it does not list WhatsApp Web, so those go to WhatsApp Web below
      if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], text: `${hello} Your bill${invoice ? ` #${invoice}` : ''} is attached.` }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
      }
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]) } catch {}
      const url = URL.createObjectURL(file)
      const a = document.createElement('a')
      a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      // on a computer WhatsApp cannot attach the picture by itself, so this text does not claim it is attached
      window.open(waWebLink(number, `${hello} Here is the receipt of your bill${invoice ? ` #${invoice}` : ''}.`), '_blank', 'noopener')
    } catch {
      setMsg('The bill picture could not be made. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <input className="wa-phone" value={number} inputMode="tel" placeholder="Customer WhatsApp number" aria-label="Customer WhatsApp number"
        onChange={e => { setNumber(e.target.value); onPhone?.(e.target.value) }} />
      <button type="button" className="wa-send" disabled={busy} onClick={send}>{busy ? 'Please wait...' : 'Send on WhatsApp'}</button>
      {msg && <span className="error wa-note">{msg}</span>}
    </>
  )
}
