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
  fileMetadata: { storage_path: string; original_name: string; size_bytes: number; mime_type: string }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data: message, error: msgError } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body: '',
    })
    .select('id')
    .single()

  if (msgError) throw new Error(msgError.message)

  const { error: attError } = await supabase
    .from('message_attachments')
    .insert({
      message_id: message.id,
      conversation_id: conversationId,
      kind,
      ...fileMetadata,
    })

  if (attError) {
    await supabase.from('messages').delete().eq('id', message.id)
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
