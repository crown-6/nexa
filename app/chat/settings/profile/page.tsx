import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import Avatar from '@/app/components/Avatar'
import ProfileForm from './profile-form'
import PrivacyToggles from './privacy-toggles'

export default async function ProfilePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/sign-in')

  // Your own profile is read from the profiles table, never the
  // public_profiles view: the view hides bio when bio_visible is off, and
  // loading that null into the form would wipe the bio on the next save.
  const { data: profile } = await supabase
    .from('profiles')
    .select('first_name, last_name, username, display_name, avatar_url, bio, bio_visible, phone, phone_visible')
    .eq('id', user.id)
    .single()

  if (!profile) redirect('/chat/settings')

  return (
    <div className="flex-1 flex flex-col p-4 w-full max-w-2xl mx-auto overflow-y-auto">
      <div className="flex items-center mb-6 mt-2">
        <Link href="/chat/settings" aria-label="Back to settings" className="mr-3 text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 transition-colors">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        </Link>
        <h1 className="text-2xl font-bold font-display">Profile</h1>
      </div>

      <div className="flex flex-col items-center text-center mb-8">
        <Avatar url={profile.avatar_url} name={profile.display_name} className="w-24 h-24 mb-3 text-2xl" />
        <p className="font-display text-xl font-semibold">{profile.display_name}</p>
        <p className="text-sm text-gray-500">@{profile.username}</p>
        {profile.bio && (
          <p className="mt-3 max-w-sm text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{profile.bio}</p>
        )}
      </div>

      <ProfileForm
        initial={{
          firstName: profile.first_name ?? '',
          lastName: profile.last_name ?? '',
          username: profile.username ?? '',
          phone: profile.phone ?? '',
          bio: profile.bio ?? '',
        }}
      />

      <PrivacyToggles phoneVisible={profile.phone_visible} bioVisible={profile.bio_visible} />
    </div>
  )
}
