import { createClient } from '@/lib/supabase/server'
import { signOut } from '@/app/auth/actions'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import Notifications from './notifications'
import ProfileMenu from './ProfileMenu'

export default async function ChatLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/sign-in')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, avatar_url')
    .eq('id', user.id)
    .single()

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[#F6F7F5] dark:bg-[#0E1318] text-[#0B0F14] dark:text-[#F6F7F5]">
      <Notifications currentUserId={user.id} />
      <header className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-[#0B0F14] flex-shrink-0 z-30 relative">
        <Link href="/chat" className="text-xl font-bold font-display">Nexa</Link>
        <ProfileMenu
          currentUserId={user.id}
          initialDisplayName={profile?.display_name}
          initialAvatarUrl={profile?.avatar_url}
        />
      </header>
      <main className="flex-1 flex flex-col relative overflow-hidden">
        {children}
      </main>
    </div>
  )
}
