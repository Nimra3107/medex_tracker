import 'server-only'
import { createClient } from '@supabase/supabase-js'

// The secret key bypasses RLS: use it only after an admin check
export const createAdminClient = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
