import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { returnItems } from '@/app/actions'
import { ReturnForm, type ReturnItem } from './return-form'
import { dateTime, rs } from '@/lib/format'
import Print from './print'
import WhatsappBill from './whatsapp-bill'

export default async function Invoice({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string; error?: string; ok?: string }> }) {
  const { id } = await params
  const { print, error, ok } = await searchParams
  const { supabase, can } = await requireUser()
  const { data: sale } = await supabase.from('sales').select('*, sale_items(*), returns(id,refund,quantity,restocked,created_at,sale_item_id)').eq('id', id).maybeSingle()
  if (!sale) notFound()
  const { data: shop } = await supabase.from('pharmacies').select('name, address, phone, logo').single()
  const items = sale.sale_items as { id: string; medicine_name: string; batch_no: string; expiry_date: string; quantity: number; unit_price: number; returned_qty: number }[]
  const history = (sale.returns as { id: string; refund: number; quantity: number; restocked: boolean; created_at: string; sale_item_id: string }[])
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  const refunded = history.reduce((n, r) => n + Number(r.refund), 0)
  // pack sizes of each medicine, so strips and boxes can be returned too
  const { data: bs } = await supabase.from('batches').select('id, medicines(category, units_per_strip, strips_per_box)').in('id', [...new Set(items.map(i => (i as unknown as { batch_id: string }).batch_id))])
  type Pack = { category: string | null; units_per_strip: number; strips_per_box: number }
  const pack = new Map((bs ?? []).map(b => [b.id as string, (Array.isArray(b.medicines) ? b.medicines[0] : b.medicines) as Pack | null]))
  const returnable: ReturnItem[] = items.filter(i => i.returned_qty < i.quantity).map(i => {
    const m = pack.get((i as unknown as { batch_id: string }).batch_id)
    const perStrip = m?.units_per_strip ?? 1
    return { id: i.id, name: i.medicine_name, batch: i.batch_no, sold: i.quantity, returned: i.returned_qty, price: Number(i.unit_price), perStrip, perBox: perStrip * (m?.strips_per_box ?? 1), category: m?.category ?? null }
  })
  const nameOf = new Map(items.map(i => [i.id, i.medicine_name]))

  return (
    <>
      {error && <p className="error no-print">{error}</p>}
      {ok && <p className="okbox no-print">{ok}</p>}
      <p className="no-print"><Link href="/sales" className="btn secondary">← Back to bills</Link></p>
      <p className="inline no-print">
        <Print auto={print === '1'} />
        <WhatsappBill phone={sale.customer_phone} customer={sale.customer_name} shop={shop?.name ?? ''} invoice={sale.invoice_no} />
        {can('sale') && <Link href="/pos"><button>+ New Sale</button></Link>}
      </p>
      <div className="receipt">
        {shop?.logo && <img src={shop.logo} alt="" />}
        <h2>{shop?.name}</h2>
        {shop?.address && <div>{shop.address}</div>}
        {shop?.phone && <div>{shop.phone}</div>}
        <hr />
        <div>Invoice #{sale.invoice_no}</div>
        <div>{dateTime(sale.created_at)}</div>
        <div>Staff: {sale.cashier_name} · {sale.payment_method === 'credit' ? 'Credit' : sale.payment_method}</div>
        {sale.customer_name && <div>Customer: {sale.customer_name}</div>}
        <hr />
        <table>
          <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>
            {items.map(i => (
              <tr key={i.id}>
                <td>{i.medicine_name}<small>Batch {i.batch_no} · Exp {i.expiry_date}{i.returned_qty > 0 && ` · ${i.returned_qty} returned`}</small></td>
                <td>{i.quantity}</td><td>{Number(i.unit_price).toFixed(2)}</td><td>{(i.quantity * i.unit_price).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr />
        <div>Subtotal: {rs(sale.subtotal)}</div>
        {sale.discount > 0 && <div>Discount: {rs(sale.discount)}</div>}
        <div><b>Total: {rs(sale.total)}</b></div>
        {refunded > 0 && <><div>Refunded: {rs(refunded)}</div><div><b>Net after returns: {rs(sale.total - refunded)}</b></div></>}
      </div>
      {can('return') && returnable.length > 0 && (
        <div className="card no-print" id="return">
          <h2>Return items from this bill</h2>
          <p className="muted">Type how much the customer is bringing back. Choose "Good" to add it back to your stock, or "Damaged / expired" if it cannot be sold again. The refund, profit, cash and stock all update by themselves. For an exchange, return the item here, then make a new bill.</p>
          <ReturnForm saleId={sale.id} items={returnable} factor={sale.subtotal > 0 ? Number(sale.total) / Number(sale.subtotal) : 1} action={returnItems} />
        </div>
      )}
      {history.length > 0 && (
        <div className="card no-print">
          <h2>Returns on this bill</h2>
          <table>
            <thead><tr><th>When</th><th>Medicine</th><th>Quantity</th><th>Stock</th><th>Refund</th></tr></thead>
            <tbody>{history.map(r => <tr key={r.id}><td>{dateTime(r.created_at)}</td><td>{nameOf.get(r.sale_item_id)}</td><td>{r.quantity}</td><td>{r.restocked ? 'Put back in stock' : 'Not put back'}</td><td>{rs(Number(r.refund))}</td></tr>)}</tbody>
          </table>
          <p><b>Total refunded: {rs(refunded)}</b></p>
        </div>
      )}
    </>
  )
}
