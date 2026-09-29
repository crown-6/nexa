import 'server-only'
import { createClient } from '@supabase/supabase-js'

// Uses the secret key, which bypasses row level security.
// The 'server-only' import makes the build fail if this file is ever
// imported into client code.
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY
  if (!key) throw new Error('SUPABASE_SECRET_KEY is not set')

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}