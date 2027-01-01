// Types of bank entry. "in" adds to the balance, "out" takes from it.
export const BANK_KINDS = [
  { id: 'deposit', label: 'Funds you added', dir: 'in' },
  { id: 'card_sale', label: 'Card / wallet sales', dir: 'in' },
  { id: 'customer_payment', label: 'Customer payments by card / wallet', dir: 'in' },
  { id: 'withdraw', label: 'Withdrawn by you', dir: 'out' },
  { id: 'supplier', label: 'Paid to suppliers (bank)', dir: 'out' },
  { id: 'expense', label: 'Expenses paid by bank', dir: 'out' },
  { id: 'refund', label: 'Refunds on card / wallet sales', dir: 'out' },
] as const
