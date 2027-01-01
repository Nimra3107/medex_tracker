export const PERMISSIONS = {
  inventory_add: 'Add inventory',
  alerts_view: 'Expiry and low-stock alerts',
  price_edit: 'Edit prices',
  delete: 'Delete records',
  sale: 'Sales and invoices',
  return: 'Returns',
  discount: 'Discount',
  expense_add: 'Add expenses',
  reports: 'View reports',
  purchase: 'Add purchases from suppliers',
} as const
export type Permission = keyof typeof PERMISSIONS
