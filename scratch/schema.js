const fs = require('fs')
const { createClient } = require('@supabase/supabase-js')

const env = fs.readFileSync('.env.local', 'utf8')
const getEnv = (key) => env.split('\n').find(l => l.startsWith(key + '='))?.split('=')[1]?.replace(/["']/g, '')

const supabaseUrl = getEnv('NEXT_PUBLIC_SUPABASE_URL')
const supabaseKey = getEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY')

const supabase = createClient(supabaseUrl, supabaseKey)

async function run() {
  const { data: att } = await supabase.from('message_attachments').select('*').limit(1)
  console.log('Attachments schema:', att ? Object.keys(att[0] || {}) : 'no data')
  
  const { data: msg } = await supabase.from('messages').select('*, message_attachments(*)').limit(1)
  console.log('Messages with attachments:', JSON.stringify(msg, null, 2))

  const { data: over } = await supabase.from('conversation_overview').select('*').limit(1)
  console.log('Overview cols:', over ? Object.keys(over[0] || {}) : 'no data')
}

run()
