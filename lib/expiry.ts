import { cookies } from 'next/headers'

/** How many days ahead the expiry alert looks. Chosen on the Alerts page and remembered in this browser. */
export const EXPIRY_OPTIONS = [30, 60] as const
export const EXPIRY_COOKIE = 'expiry_days'
export const expiryDays = async () => Number((await cookies()).get(EXPIRY_COOKIE)?.value) === 60 ? 60 : 30
