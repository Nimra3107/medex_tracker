'use server'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { EXPIRY_COOKIE } from '@/lib/expiry'

export async function setExpiryDays(f: FormData) {
  const days = f.get('days') === '60' ? '60' : '30'
  ;(await cookies()).set(EXPIRY_COOKIE, days, { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' })
  revalidatePath('/alerts')
}
