import type { NavItem } from '@/app/app-nav'
import type { Permission } from '@/lib/permissions'

/** The menu a user sees, from their role and permissions. The same list is used (locked) before a subscription is bought. */
export function buildNav({ isAdmin, can, isSuper }: { isAdmin: boolean; can: (p: Permission) => boolean; isSuper: boolean }): NavItem[] {
  return [
    { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
    ...(can('sale') ? [{ href: '/pos', label: 'New Sale', icon: 'pos' as const }] : []),
    ...(can('sale') || can('return') || can('reports') ? [{ href: '/sales', label: 'Bills', icon: 'bills' as const }] : []),
    { href: '/inventory', label: 'Inventory', icon: 'inventory' },
    ...(can('alerts_view') ? [{ href: '/alerts', label: 'Alerts', icon: 'alerts' as const }] : []),
    ...(can('sale') || can('reports') ? [{ href: '/customers', label: 'Customers', icon: 'customers' as const }] : []),
    ...(can('sale') ? [{ href: '/reminders', label: 'Reminders', icon: 'reminders' as const }] : []),
    ...(isAdmin ? [{ href: '/suppliers', label: 'Suppliers', icon: 'suppliers' as const }] : []),
    ...(!isAdmin && can('purchase') ? [{ href: '/purchases', label: 'New Purchase', icon: 'suppliers' as const }] : []),
    ...(can('expense_add') ? [{ href: '/expenses', label: 'Expenses', icon: 'expenses' as const }] : []),
    ...(can('reports') ? [{ href: '/reports', label: 'Reports', icon: 'reports' as const }] : []),
    ...(isAdmin ? [{ href: '/profit', label: 'Profit', icon: 'profit' as const }, { href: '/bank', label: 'Bank', icon: 'bank' as const }, { href: '/staff', label: 'Staff', icon: 'staff' as const }, { href: '/billing', label: 'Subscription', icon: 'billing' as const }, { href: '/settings', label: 'Settings', icon: 'settings' as const }] : []),
    ...(isSuper ? [{ href: '/super', label: 'Super Admin', icon: 'super' as const }] : []),
  ]
}
