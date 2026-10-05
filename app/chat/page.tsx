import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import Avatar from '@/app/components/Avatar'
import { describeEvent, eventUserIds, firstName, isEventShown, isMuted, type MessageEvent } from '@/app/chat/group-utils'

export default async function ChatListPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/sign-in')

  const { data: overviews } = await supabase
    .from('conversation_overview')
    .select('*')
    .eq('user_id', user.id)
    
  if (!overviews || overviews.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 flex-1 h-full">
        <h2 className="text-xl font-medium mb-4">No conversations yet</h2>
        <Link href="/chat/new" className="py-2 px-6 bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] font-medium rounded hover:opacity-90 transition-opacity">
          Start a new chat
        </Link>
      </div>
    )
  }

  const conversationIds = overviews.map((o: any) => o.conversation_id)
  
  const { data: conversations } = await supabase
    .from('conversations')
    .select('id, last_message_at, type, title, avatar_url')
    .in('id', conversationIds)

  const { data: allMembers } = await supabase
    .from('conversation_members')
    .select('conversation_id, user_id')
    .in('conversation_id', conversationIds)
    .neq('user_id', user.id)

  const otherUserIds = Array.from(new Set(allMembers?.map(m => m.user_id) || []))

  let profilesMap = new Map()
  if (otherUserIds.length > 0) {
    const { data: profiles } = await supabase
      .from('public_profiles')
      .select('id, display_name, username, avatar_url')
      .in('id', otherUserIds)

    profiles?.forEach(p => profilesMap.set(p.id, p))
  }

  const lastMessagesPromises = conversationIds.map((id: string) => 
    supabase
      .from('messages')
      .select('conversation_id, body, sender_id, event, message_attachments(kind)')
      .eq('conversation_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(5)
  )
  const lastMessagesResults = await Promise.all(lastMessagesPromises)
  const typeById = new Map((conversations ?? []).map(c => [c.id, c.type as 'direct' | 'group' | 'channel']))
  // The newest message each chat would actually show.
  const lastMessages = lastMessagesResults
    .map(r => (r.data ?? []).find((m: any) => !m.event || isEventShown(m.event as MessageEvent, typeById.get(m.conversation_id) ?? 'direct')))
    .filter(Boolean)

  // Names for group previews ("Michael: ...") and system notices, for people
  // not already looked up as the other side of a direct chat.
  const extraIds = new Set<string>()
  lastMessages.forEach((m: any) => {
    if (m.sender_id) extraIds.add(m.sender_id)
    if (m.event) eventUserIds(m.event as MessageEvent).forEach(id => extraIds.add(id))
  })
  extraIds.delete(user.id)
  profilesMap.forEach((_, id) => extraIds.delete(id))
  if (extraIds.size > 0) {
    const { data: more } = await supabase
      .from('public_profiles')
      .select('id, display_name, username, avatar_url')
      .in('id', [...extraIds])
    more?.forEach(p => profilesMap.set(p.id, p))
  }
  const names: Record<string, string | null> = {}
  profilesMap.forEach((p, id) => { names[id] = p.display_name })

  const conversationData = overviews
    .map((o: any) => {
      const conv = conversations?.find(c => c.id === o.conversation_id)
      const members = allMembers?.filter(am => am.conversation_id === o.conversation_id) || []
      const isGroup = conv?.type === 'group'
      const isChannel = conv?.type === 'channel'
      const otherUser = !isGroup && !isChannel && members.length > 0 ? profilesMap.get(members[0].user_id) : null
      const lastMsg: any = lastMessages.find((m: any) => m.conversation_id === o.conversation_id)
      
      let previewText = lastMsg?.body || ''
      if (!previewText && lastMsg?.message_attachments && lastMsg.message_attachments.length > 0) {
        const kind = lastMsg.message_attachments[0].kind
        previewText = kind === 'image' ? 'Photo' 
                    : kind === 'video' ? 'Video'
                    : kind === 'audio' ? 'Audio'
                    : kind === 'voice' ? 'Voice message'
                    : 'Document'
      }
      if (lastMsg?.event) {
        // A system notice reads as itself, with no sender prefix.
        previewText = describeEvent(lastMsg.event as MessageEvent, user.id, names, isChannel ? 'channel' : 'group')
      } else if (isGroup && previewText && lastMsg?.sender_id) {
        // Groups name the sender; channel posts are shown as they are.
        previewText = `${lastMsg.sender_id === user.id ? 'You' : firstName(names[lastMsg.sender_id])}: ${previewText}`
      }

      return {
        id: o.conversation_id,
        unreadCount: o.unread_count || 0,
        lastMessageAt: conv?.last_message_at || o.last_message_at,
        previewText,
        otherUser,
        group: isGroup || isChannel ? { title: conv?.title as string | null, avatarUrl: conv?.avatar_url as string | null } : null,
        isChannel,
        muted: isMuted(o.muted_until),
      }
    })
    .sort((a, b) => {
      const dateA = new Date(a.lastMessageAt || 0).getTime()
      const dateB = new Date(b.lastMessageAt || 0).getTime()
      return dateB - dateA
    })

  return (
    <div className="flex-1 flex flex-col p-4 w-full max-w-3xl mx-auto overflow-y-auto">
      <div className="flex justify-between items-center mb-6 mt-2">
        <h1 className="text-2xl font-bold font-display">Messages</h1>
        <Link href="/chat/new" className="py-1.5 px-4 bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] text-sm font-medium rounded hover:opacity-90 transition-opacity">
          New chat
        </Link>
      </div>
      <div className="flex flex-col space-y-2 pb-8">
        {conversationData.map(c => {
          const hasUnread = c.unreadCount > 0
          return (
            <Link key={c.id} href={`/chat/${c.id}`} className={`flex items-center p-4 bg-white dark:bg-[#0B0F14] rounded-lg shadow-sm border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-[#0E1318] transition-colors ${hasUnread ? 'font-bold' : ''}`}>
              <span className="relative mr-4 flex-shrink-0">
                {c.group
                  ? <Avatar group url={c.group.avatarUrl} name={c.group.title} className="w-12 h-12 text-lg" />
                  : <Avatar url={c.otherUser?.avatar_url} name={c.otherUser?.display_name} className="w-12 h-12 text-lg" />}
                {c.isChannel && (
                  <span title="Channel" aria-label="Channel" className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] border-2 border-white dark:border-[#0B0F14] flex items-center justify-center">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/></svg>
                  </span>
                )}
              </span>
              <div className="flex-1 min-w-0 flex items-center justify-between">
                <div className="flex-1 min-w-0 pr-4">
                  <div className="flex items-baseline mb-1">
                    <h3 className={`text-base truncate ${hasUnread ? 'font-bold' : 'font-semibold'}`}>
                      {c.group ? c.group.title || (c.isChannel ? 'Channel' : 'Group') : c.otherUser?.display_name || 'Unknown User'}
                    </h3>
                    {c.muted && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ml-1.5 flex-shrink-0 text-gray-400" role="img" aria-label="Muted"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                    )}
                  </div>
                  <p className={`text-sm truncate ${hasUnread ? 'text-gray-800 dark:text-gray-200 font-semibold' : 'text-gray-500 font-normal'}`}>
                    {c.previewText ? c.previewText : c.group ? '' : `@${c.otherUser?.username || 'unknown'}`}
                  </p>
                </div>
                <div className="flex flex-col items-end flex-shrink-0 space-y-1">
                  {c.lastMessageAt && (
                    <span className={`text-xs ${hasUnread ? 'text-[#0B8A68] dark:text-[#22C79A] font-bold' : 'text-gray-500'}`}>
                      {new Date(c.lastMessageAt).toLocaleDateString()}
                    </span>
                  )}
                  {hasUnread && (
                    <span className="px-2 py-0.5 bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] text-xs font-bold rounded-full">
                      {c.unreadCount}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}