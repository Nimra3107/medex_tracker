export const rs = (n: number) => `Rs ${n.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const dateTime = (s: string) => new Date(s).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' })
export const todayPK = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' })
export const waLink = (phone: string | null, message: string) =>
  `https://wa.me/${String(phone ?? '').replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '92')}?text=${encodeURIComponent(message)}`
/** WhatsApp Web chat (works on a computer without the WhatsApp app) */
export const waWebLink = (phone: string | null, message: string) =>
  `https://web.whatsapp.com/send?phone=${String(phone ?? '').replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '92')}&text=${encodeURIComponent(message)}`
export const day = (v: unknown, fallback: string) => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : fallback
