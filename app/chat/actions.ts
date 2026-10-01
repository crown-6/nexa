'use server'

import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'

export async function startConversation(otherUserId: string) {
  const supabase = await createClient()
  
  const { data, error } = await supabase.rpc('start_direct_conversation', {
    p_other: otherUserId
  })

  if (error) {
    throw new Error(error.message)
  }

  redirect(`/chat/${data}`)
}

export async function sendMessage(conversationId: string, body: string) {
  const trimmed = body.trim()
  if (!trimmed) return

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body: trimmed,
    })

  if (error) {
    throw new Error(error.message)
  }
}

export async function editMessage(messageId: string, newText: string) {
  const trimmed = newText.trim()
  if (!trimmed) throw new Error('Message cannot be empty')

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('messages')
    .update({ body: trimmed })
    .eq('id', messageId)
    .eq('sender_id', user.id)

  if (error) {
    throw new Error(error.message)
  }
}

export async function markDelivered(conversationId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const now = new Date().toISOString()
  await supabase
    .from('conversation_members')
    .update({ last_delivered_at: now })
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id)
}

export async function markRead(conversationId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const now = new Date().toISOString()
  await supabase
    .from('conversation_members')
    .update({ last_read_at: now, last_delivered_at: now })
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id)
}

export async function sendAttachment(
  conversationId: string,
  kind: 'image' | 'video' | 'audio' | 'document',
  fileMetadata: {
    storage_path: string
    original_name: string
    size_bytes: number
    mime_type: string
    width?: number
    height?: number
    duration_seconds?: number
  },
  caption = ''
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const body = caption.trim()

  const { data: message, error: msgError } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body,
    })
    .select('id')
    .single()

  if (msgError) {
    await supabase.storage.from('attachments').remove([fileMetadata.storage_path])
    throw new Error(msgError.message)
  }

  const { error: attError } = await supabase
    .from('message_attachments')
    .insert({
      message_id: message.id,
      conversation_id: conversationId,
      kind,
      storage_path: fileMetadata.storage_path,
      original_name: fileMetadata.original_name,
      size_bytes: fileMetadata.size_bytes,
      mime_type: fileMetadata.mime_type,
      width: fileMetadata.width ? Math.round(fileMetadata.width) : null,
      height: fileMetadata.height ? Math.round(fileMetadata.height) : null,
      duration_seconds: fileMetadata.duration_seconds ?? null,
    })

  if (attError) {
    // Only empty messages may be hard deleted, so a captioned one is
    // marked deleted instead and drops out of every query that skips them.
    if (body) {
      await supabase.from('messages').update({ deleted_at: new Date().toISOString() }).eq('id', message.id)
    } else {
      await supabase.from('messages').delete().eq('id', message.id)
    }
    await supabase.storage.from('attachments').remove([fileMetadata.storage_path])
    throw new Error(attError.message)
  }
}

export async function updateAvatarUrl(url: string | null) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('profiles')
    .update({ avatar_url: url })
    .eq('id', user.id)

  if (error) throw new Error(error.message)
}

export async function clearChat(conversationId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('conversation_members')
    .update({ cleared_before: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id)

  if (error) throw new Error(error.message)
}

export async function blockUser(userId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('blocks')
    .insert({ blocker_id: user.id, blocked_id: userId })

  // Already blocked is not an error.
  if (error && error.code !== '23505') throw new Error(error.message)
}

export async function unblockUser(userId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('blocks')
    .delete()
    .eq('blocker_id', user.id)
    .eq('blocked_id', userId)

  if (error) throw new Error(error.message)
}

export async function reportUser({
  reportedUserId,
  conversationId,
  messageId,
  reason,
  details,
}: {
  reportedUserId: string
  conversationId?: string | null
  messageId?: string | null
  reason: 'spam' | 'harassment' | 'inappropriate_content' | 'impersonation' | 'other'
  details?: string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('reports')
    .insert({
      reporter_id: user.id,
      reported_user_id: reportedUserId,
      conversation_id: conversationId ?? null,
      message_id: messageId ?? null,
      reason,
      details: details?.trim() || null,
    })

  if (error) throw new Error(error.message)
}
