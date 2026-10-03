'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

// Re-reads the page when the conversation or its member list changes, so the
// header, member list and sender names update without a reload. Renders nothing.
export default function ConversationRealtime({ conversationId, watchRoles = false }: {
  conversationId: string
  // Member rows also change on every read receipt, and an update event only
  // carries the primary key as its old value, so a role change cannot be told
  // apart. Only the group info screen, where roles show, listens to updates.
  watchRoles?: boolean
}) {
  const router = useRouter()
  const supabaseRef = useRef(createClient())

  useEffect(() => {
    const supabase = supabaseRef.current
    let timer: ReturnType<typeof setTimeout> | null = null
    // Several changes often land together (a member added writes a row and a
    // notice), so refresh once for the batch.
    const refresh = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => router.refresh(), 250)
    }

    let channel = supabase
      .channel(`conversation:${conversationId}:${watchRoles ? 'info' : 'chat'}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations', filter: `id=eq.${conversationId}` }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_members', filter: `conversation_id=eq.${conversationId}` }, refresh)
      // Delete events carry only the primary key, which for a member row is
      // (conversation_id, user_id), so check the conversation here.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'conversation_members' }, payload => {
        if ((payload.old as { conversation_id?: string }).conversation_id === conversationId) refresh()
      })
    if (watchRoles) {
      channel = channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members', filter: `conversation_id=eq.${conversationId}` }, refresh)
    }
    channel.subscribe()

    return () => {
      if (timer) clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [conversationId, router, watchRoles])

  return null
}
