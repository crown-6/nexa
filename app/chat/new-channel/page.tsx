import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import NewGroupForm from '../new-group/new-group-form'

export default async function NewChannelPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/sign-in')

  return <NewGroupForm currentUserId={user.id} kind="channel" />
}
