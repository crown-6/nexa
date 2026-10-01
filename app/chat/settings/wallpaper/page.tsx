import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import WallpaperPicker from './picker'
import { DEFAULT_BRIGHTNESS } from '@/app/chat/wallpaper-utils'

function safeReturnPath(from: string | undefined, fallback: string) {
  // Only same-site paths, never "//other-site".
  if (from && from.startsWith('/') && !from.startsWith('//')) return from
  return fallback
}

export default async function WallpaperPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const conversationId = typeof params.conversationId === 'string' ? params.conversationId : null
  const from = typeof params.from === 'string' ? params.from : undefined

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/sign-in')

  const { data: profile } = await supabase
    .from('profiles')
    .select('wallpaper, wallpaper_brightness')
    .eq('id', user.id)
    .single()

  const profileValue: string | null = profile?.wallpaper ?? null
  const profileBrightness: number = profile?.wallpaper_brightness ?? DEFAULT_BRIGHTNESS

  if (!conversationId) {
    return (
      <WallpaperPicker
        userId={user.id}
        conversationId={null}
        chatName={null}
        initialValue={profileValue}
        initialBrightness={profileBrightness}
        defaultValue={null}
        defaultBrightness={DEFAULT_BRIGHTNESS}
        returnTo={safeReturnPath(from, '/chat')}
      />
    )
  }

  const { data: membership } = await supabase
    .from('conversation_members')
    .select('wallpaper, wallpaper_brightness')
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (!membership) redirect('/chat')

  const { data: other } = await supabase
    .from('conversation_members')
    .select('user_id')
    .eq('conversation_id', conversationId)
    .neq('user_id', user.id)
    .limit(1)
    .maybeSingle()

  let chatName: string | null = null
  if (other?.user_id) {
    const { data: otherProfile } = await supabase
      .from('public_profiles')
      .select('display_name')
      .eq('id', other.user_id)
      .maybeSingle()
    chatName = otherProfile?.display_name ?? null
  }

  return (
    <WallpaperPicker
      userId={user.id}
      conversationId={conversationId}
      chatName={chatName}
      initialValue={membership.wallpaper ?? null}
      initialBrightness={membership.wallpaper_brightness ?? profileBrightness}
      defaultValue={profileValue}
      defaultBrightness={profileBrightness}
      returnTo={safeReturnPath(from, `/chat/${conversationId}`)}
    />
  )
}
