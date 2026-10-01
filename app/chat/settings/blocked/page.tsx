import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import Avatar from '@/app/components/Avatar'
import UnblockButton from './unblock-button'

export default async function BlockedUsersPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/sign-in')

  const { data: blocks } = await supabase
    .from('blocks')
    .select('blocked_id, created_at')
    .eq('blocker_id', user.id)
    .order('created_at', { ascending: false })

  const blockedIds = (blocks || []).map(b => b.blocked_id)

  const profilesMap = new Map<string, { id: string, display_name: string | null, username: string | null, avatar_url: string | null }>()
  if (blockedIds.length > 0) {
    const { data: profiles } = await supabase
      .from('public_profiles')
      .select('id, display_name, username, avatar_url')
      .in('id', blockedIds)

    profiles?.forEach(p => profilesMap.set(p.id, p))
  }

  return (
    <div className="flex-1 flex flex-col p-4 w-full max-w-2xl mx-auto overflow-y-auto">
      <div className="flex items-center mb-6 mt-2">
        <Link href="/chat/settings" aria-label="Back to settings" className="mr-3 text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 transition-colors">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        </Link>
        <h1 className="text-2xl font-bold font-display">Blocked users</h1>
      </div>

      {blockedIds.length === 0 ? (
        <div className="flex flex-col items-center text-center p-8">
          <p className="font-medium mb-1">You haven&apos;t blocked anyone</p>
          <p className="text-sm text-gray-500">People you block can&apos;t message you. You can block someone from the menu in your chat with them.</p>
        </div>
      ) : (
        <div className="flex flex-col space-y-2 pb-8">
          {blockedIds.map(id => {
            const profile = profilesMap.get(id)
            return (
              <div key={id} className="flex items-center justify-between p-4 bg-white dark:bg-[#0B0F14] rounded-lg shadow-sm border border-gray-200 dark:border-gray-800">
                <div className="flex items-center min-w-0">
                  <Avatar url={profile?.avatar_url} name={profile?.display_name} className="w-10 h-10 mr-4 text-sm flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-base truncate">{profile?.display_name || 'Unknown user'}</p>
                    {profile?.username && <p className="text-sm text-gray-500 truncate">@{profile.username}</p>}
                  </div>
                </div>
                <UnblockButton userId={id} />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
