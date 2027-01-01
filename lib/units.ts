export type PriceUnit = 'tablet' | 'strip' | 'box'
export const PRICE_UNITS: { id: PriceUnit; label: string }[] = [
  { id: 'tablet', label: 'per tablet' },
  { id: 'strip', label: 'per strip' },
  { id: 'box', label: 'per box' },
]
export const isUnit = (v: unknown): v is PriceUnit => v === 'tablet' || v === 'strip' || v === 'box'

/** Tablets in one tablet / strip / box */
export const unitSize = (unit: PriceUnit, perStrip: number, stripsPerBox: number) =>
  unit === 'box' ? Math.max(1, perStrip) * Math.max(1, stripsPerBox) : unit === 'strip' ? Math.max(1, perStrip) : 1

/** A price entered per tablet, strip or box, converted to a price per tablet (what the database stores) */
export const pricePerTablet = (amount: number, unit: PriceUnit, perStrip: number, stripsPerBox: number) =>
  amount / unitSize(unit, perStrip, stripsPerBox)

/** Price-unit choices for a medicine form: "per strip" only exists for tablets and capsules */
export const priceUnitsFor = (form: { unit: string; strip: boolean }) =>
  PRICE_UNITS.filter(u => form.strip || u.id !== 'strip').map(u => ({ id: u.id, label: u.id === 'tablet' ? `per ${form.unit}` : u.label }))
