import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import Thread from './thread'
import Avatar from '@/app/components/Avatar'
import ConversationMenu, { type OtherProfile } from './conversation-menu'
import { resolveWallpaper } from '@/app/chat/wallpaper-utils'
import { MESSAGE_SELECT } from './message-query'
import ConversationRealtime from './conversation-realtime'
import { eventUserIds, firstName, memberSummary, type MessageEvent } from '@/app/chat/group-utils'

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/sign-in')

  const { data: members } = await supabase
    .from('conversation_members')
    .select('user_id, last_delivered_at, last_read_at, cleared_before, wallpaper, wallpaper_brightness, muted_until')
    .eq('conversation_id', id)

  if (!members || !members.some(m => m.user_id === user.id)) {
    redirect('/chat')
  }

  const { data: conversation } = await supabase
    .from('conversations')
    .select('id, type, title, avatar_url')
    .eq('id', id)
    .single()
  const kind: 'direct' | 'group' | 'channel' = conversation?.type ?? 'direct'
  const isGroup = kind === 'group'
  const isChannel = kind === 'channel'
  // Groups and channels share names, avatars, notices and the info screen.
  const isMulti = isGroup || isChannel
  const { data: myRole } = isMulti
    ? await supabase.rpc('member_role', { p_conversation: id })
    : { data: null }

  const me = members.find(m => m.user_id === user.id)
  const otherMembers = members.filter(m => m.user_id !== user.id)
  const otherMember = isMulti ? undefined : otherMembers[0]
  let otherUser: OtherProfile | null = null
  let isBlocked = false
  if (otherMember?.user_id) {
    const { data: profile } = await supabase
      .from('public_profiles')
      .select('id, display_name, username, avatar_url, bio, phone')
      .eq('id', otherMember.user_id)
      .single()
    otherUser = profile

    const { data: block } = await supabase
      .from('blocks')
      .select('blocked_id')
      .eq('blocker_id', user.id)
      .eq('blocked_id', otherMember.user_id)
      .maybeSingle()
    isBlocked = !!block
  }

  const { data: rawMessages } = await supabase
    .from('messages')
    .select(MESSAGE_SELECT)
    .eq('conversation_id', id)
    // Your own deleted messages stay as "You deleted this message"; others' are dropped.
    .or(`deleted_at.is.null,sender_id.eq.${user.id}`)
    .order('created_at', { ascending: false })
    .limit(50)

  const messages = (rawMessages || []).reverse()

  // Reactions on the loaded messages. RLS decides which ones you may see,
  // so reactions from people you blocked are already left out.
  const initialReactions: Record<string, { user_id: string, emoji: string }[]> = {}
  if (messages.length > 0) {
    const { data: reactions } = await supabase
      .from('message_reactions')
      .select('message_id, user_id, emoji')
      .in('message_id', messages.map(m => m.id))
    reactions?.forEach(r => {
      (initialReactions[r.message_id] ??= []).push({ user_id: r.user_id, emoji: r.emoji })
    })
  }

  // Messages quoted by replies but not in the loaded page. Read with the same
  // query, so the read policy decides: no row back means unavailable to you.
  const loadedIds = new Set(messages.map(m => m.id))
  const missingParents = [...new Set(messages.map(m => m.reply_to_id).filter((p): p is string => !!p && !loadedIds.has(p)))]
  const initialQuotes: Record<string, (typeof messages)[number] | null> = {}
  if (missingParents.length > 0) {
    const { data: parents } = await supabase
      .from('messages')
      .select(MESSAGE_SELECT)
      .in('id', missingParents)
    missingParents.forEach(parentId => {
      initialQuotes[parentId] = parents?.find(p => p.id === parentId) ?? null
    })
  }

  const { data: myProfile } = await supabase
    .from('profiles')
    .select('wallpaper, wallpaper_brightness, avatar_url, display_name')
    .eq('id', user.id)
    .single()
  const wallpaper = resolveWallpaper(me, myProfile)

  // Names and avatars keyed by user: for bubbles, quotes, reactions and, in
  // groups, sender names and system notices. People named in a notice may
  // have left, so they are looked up too.
  const senderProfiles: Record<string, { avatar_url: string | null, display_name: string | null }> = {
    [user.id]: { avatar_url: myProfile?.avatar_url ?? null, display_name: myProfile?.display_name ?? null },
  }
  if (otherUser) senderProfiles[otherUser.id] = { avatar_url: otherUser.avatar_url, display_name: otherUser.display_name }
  if (isMulti) {
    const ids = new Set<string>(otherMembers.map(m => m.user_id))
    messages.forEach(m => {
      if (m.sender_id) ids.add(m.sender_id)
      if (m.event) eventUserIds(m.event as MessageEvent).forEach(uid => ids.add(uid))
    })
    ids.delete(user.id)
    if (ids.size > 0) {
      const { data: people } = await supabase
        .from('public_profiles')
        .select('id, display_name, avatar_url')
        .in('id', [...ids])
      people?.forEach(p => { senderProfiles[p.id] = { avatar_url: p.avatar_url, display_name: p.display_name } })
    }
  }

  // Each other member's receipts. Ticks use the earliest, so a message only
  // shows as read once everyone has read it. A direct chat has just one.
  const initialReceipts: Record<string, { read: string | null, delivered: string | null }> = {}
  otherMembers.forEach(m => { initialReceipts[m.user_id] = { read: m.last_read_at ?? null, delivered: m.last_delivered_at ?? null } })

  const memberLine = isChannel
    ? `${members.length} ${members.length === 1 ? 'subscriber' : 'subscribers'}`
    : isGroup
    ? memberSummary([
        ...otherMembers
          .map(m => firstName(senderProfiles[m.user_id]?.display_name))
          .sort((a, b) => a.localeCompare(b)),
        'You',
      ])
    : ''

  return (
    <div className="flex flex-col h-full absolute inset-0 bg-white dark:bg-[#0B0F14]">
      <header className="flex items-center p-4 border-b border-gray-200 dark:border-gray-800 flex-shrink-0">
        <Link href="/chat" className="mr-4 text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 transition-colors">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        </Link>
        {isMulti ? (
          <Link href={`/chat/${id}/info`} className="flex items-center min-w-0 flex-1 rounded-lg -my-1 py-1 hover:bg-gray-50 dark:hover:bg-[#0E1318] transition-colors">
            <Avatar group url={conversation?.avatar_url} name={conversation?.title} className="w-10 h-10 mr-3 text-sm" />
            <div className="flex flex-col min-w-0">
              <span className="font-semibold truncate">{conversation?.title || (isChannel ? 'Channel' : 'Group')}</span>
              <span className="text-xs text-gray-500 truncate">{memberLine}</span>
            </div>
          </Link>
        ) : (
          <div className="flex items-center">
            <Avatar url={otherUser?.avatar_url} name={otherUser?.display_name} className="w-10 h-10 mr-3 text-sm" />
            <div className="flex flex-col">
              <span className="font-semibold">{otherUser?.display_name || 'Unknown'}</span>
              <span className="text-xs text-gray-500">@{otherUser?.username || 'unknown'}</span>
            </div>
          </div>
        )}
        <ConversationMenu conversationId={id} otherUser={otherUser} isBlocked={isBlocked} kind={kind} mutedUntil={me?.muted_until ?? null} />
        {isMulti && <ConversationRealtime conversationId={id} />}
      </header>
      {/* Keyed on cleared_before so clearing the chat remounts the thread with the new message list. */}
      <Thread
        key={me?.cleared_before ?? 'never-cleared'}
        conversationId={id}
        initialMessages={messages}
        currentUserId={user.id}
        initialReceipts={initialReceipts}
        isGroup={isGroup}
        conversationType={kind}
        initialRole={(myRole as 'member' | 'admin' | 'owner' | null) ?? null}
        blockedUserId={isBlocked ? otherMember?.user_id ?? null : null}
        wallpaper={wallpaper.value}
        wallpaperBrightness={wallpaper.brightness}
        senderProfiles={senderProfiles}
        initialQuotes={initialQuotes}
        initialReactions={initialReactions}
      />
    </div>
  )
}
