// Medicine categories (dosage forms). The category decides how a medicine is counted and priced:
// tablets and capsules come in strips, everything else is counted per piece (bottle, vial, tube...)
// and packed in boxes. Quantities are always stored in the smallest unit.
export type Form = { id: string; unit: string; units: string; strip: boolean }

export const FORMS: Form[] = [
  { id: 'Tablet', unit: 'tablet', units: 'tablets', strip: true },
  { id: 'Capsule', unit: 'capsule', units: 'capsules', strip: true },
  { id: 'Syrup / Suspension', unit: 'bottle', units: 'bottles', strip: false },
  { id: 'Injection', unit: 'vial', units: 'vials', strip: false },
  { id: 'Drops', unit: 'bottle', units: 'bottles', strip: false },
  { id: 'Cream / Ointment', unit: 'tube', units: 'tubes', strip: false },
  { id: 'Inhaler', unit: 'inhaler', units: 'inhalers', strip: false },
  { id: 'Sachet / ORS', unit: 'sachet', units: 'sachets', strip: false },
  { id: 'Other', unit: 'piece', units: 'pieces', strip: false },
]

/** Old medicines may have a free-text category; those keep the tablet behaviour */
export const OTHER = 'Other'
/** "Other" with a name the pharmacy typed is stored as "Other: Lotion" and behaves like Other */
export const isOther = (category: string | null | undefined) => !!category && (category === OTHER || category.startsWith(OTHER + ':'))
export const customOf = (category: string | null | undefined) => (category && category.startsWith(OTHER + ':') ? category.slice(OTHER.length + 1).replace(/^ /, '') : '')
export const formOf = (category: string | null | undefined): Form =>
  FORMS.find(f => f.id === category) ?? (isOther(category) ? FORMS[FORMS.length - 1] : FORMS[0])

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
