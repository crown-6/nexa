import { createClient } from '@supabase/ssr'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

const supabase = createClient(supabaseUrl, supabaseKey, {
  cookies: {}
})

async function run() {
  const { data: att } = await supabase.from('message_attachments').select('*').limit(1)
  console.log('Attachments schema:', att ? Object.keys(att[0] || {}) : 'no data')
  
  const { data: msg } = await supabase.from('messages').select('*, message_attachments(*)').limit(1)
  console.log('Messages with attachments:', JSON.stringify(msg, null, 2))

  const { data: over } = await supabase.from('conversation_overview').select('*').limit(1)
  console.log('Overview cols:', over ? Object.keys(over[0] || {}) : 'no data')
}

run()
