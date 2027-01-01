// Same order as create_sale() in the database: earliest expiry first
export type Batch = { id: string; quantity: number; sale_price: number | null; expiry_date: string; created_at: string }
export type PosMedicine = {
  id: string; name: string; generic_name: string | null; strength: string | null; category?: string | null; rack: string | null; barcode: string | null
  units_per_strip: number; strips_per_box: number; batches: Batch[]
}

export const fefo = (batches: Batch[], today: string) =>
  batches.filter(b => b.quantity > 0 && b.expiry_date > today).sort((a, b) =>
    a.expiry_date.localeCompare(b.expiry_date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))

/** Price in paisa for `units` tablets, or null when stock is not enough or a batch has no price yet.
 *  `override` is a price per tablet (in rupees) typed at the counter; it replaces the batch prices.
 *  `batches` must already be in FEFO order. */
export function priceInPaisa(batches: Batch[], units: number, override?: number): number | null {
  let need = units, total = 0
  for (const b of batches) {
    const take = Math.min(need, b.quantity)
    const price = override !== undefined ? override : b.sale_price
    if (take > 0 && price === null) return null
    total += take * Math.round((price ?? 0) * 100)
    need -= take
    if (need === 0) return total
  }
  return need === 0 ? total : null
}
