// Creates (or promotes) a platform admin who can approve payments of every pharmacy.
// Usage:  node --env-file=.env scripts/create-admin.mjs admin@example.com "a-strong-password"
// Needs phase 4 and phase 5 migrations, and NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY in .env
import { createClient } from '@supabase/supabase-js'

const [email, password] = process.argv.slice(2)
if (!email || !password || password.length < 8) {
  console.error('Usage: node --env-file=.env scripts/create-admin.mjs <email> <password (min 8 chars)>')
  process.exit(1)
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } })

let id
const created = await db.auth.admin.createUser({ email, password, email_confirm: true })
if (created.error) {
  // already registered: find the user and make them an admin
  const list = await db.auth.admin.listUsers({ perPage: 1000 })
  id = list.data?.users.find(u => u.email?.toLowerCase() === email.toLowerCase())?.id
  if (!id) { console.error(created.error.message); process.exit(1) }
  console.log('Account already exists. Promoting it to admin (password unchanged).')
} else id = created.data.user.id

const { error } = await db.from('platform_admins').upsert({ user_id: id })
if (error) { console.error(error.message); process.exit(1) }
console.log(`Done. Log in at /login with ${email}. You will land on /super (the admin panel).`)
