import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import GroupInfo, { type GroupMember } from './group-info'
import ConversationRealtime from '../conversation-realtime'

const ROLE_ORDER: Record<string, number> = { owner: 0, admin: 1, member: 2 }

export default async function GroupInfoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/sign-in')

  const { data: conversation } = await supabase
    .from('conversations')
    .select('id, type, title, description, avatar_url, created_at')
    .eq('id', id)
    .maybeSingle()
  // Not a member (the read policy returns nothing) or not a group.
  if (!conversation) redirect('/chat')
  if (conversation.type !== 'group' && conversation.type !== 'channel') redirect(`/chat/${id}`)
  const kind = conversation.type as 'group' | 'channel'

  const { data: role } = await supabase.rpc('member_role', { p_conversation: id })

  const { data: rows } = await supabase
    .from('conversation_members')
    .select('user_id, role')
    .eq('conversation_id', id)

  const isAdmin = role === 'admin' || role === 'owner'
  const memberCount = rows?.length ?? 0
  // In a channel, only admins see who subscribes. Everyone else gets the
  // count and the admins, and nobody else's profile is even fetched.
  const visibleRows = kind === 'channel' && !isAdmin
    ? (rows ?? []).filter(r => r.role === 'admin' || r.role === 'owner')
    : rows ?? []
  const ids = visibleRows.map(r => r.user_id as string)
  const { data: people } = ids.length
    ? await supabase.from('public_profiles').select('id, display_name, username, avatar_url').in('id', ids)
    : { data: [] }
  // Your own name comes from your own row; the view may hide fields of yours.
  const { data: me } = await supabase.from('profiles').select('display_name, username, avatar_url').eq('id', user.id).single()

  const members: GroupMember[] = visibleRows
    .map(r => {
      const p = r.user_id === user.id ? me : people?.find(x => x.id === r.user_id)
      return {
        id: r.user_id as string,
        role: (r.role as GroupMember['role']) ?? 'member',
        display_name: p?.display_name ?? null,
        username: p?.username ?? null,
        avatar_url: p?.avatar_url ?? null,
      }
    })
    // Owner first, then admins, then members, each by name.
    .sort((a, b) =>
      (ROLE_ORDER[a.role] ?? 3) - (ROLE_ORDER[b.role] ?? 3) ||
      (a.display_name ?? '').localeCompare(b.display_name ?? '')
    )

  return (
    <>
      <ConversationRealtime conversationId={id} watchRoles />
      <GroupInfo
        conversationId={id}
        currentUserId={user.id}
        myRole={(role as GroupMember['role'] | null) ?? 'member'}
        title={conversation.title ?? ''}
        description={conversation.description ?? ''}
        avatarUrl={conversation.avatar_url}
        createdAt={conversation.created_at}
        members={members}
        memberCount={memberCount}
        kind={kind}
      />
    </>
  )
}
