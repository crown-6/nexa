'use server'

import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { parseWallpaper, clampBrightness } from './wallpaper-utils'
import { BIO_MAX_CHARS, bioLength } from './settings/profile/bio'
import { GROUP_TITLE_MAX, GROUP_DESCRIPTION_MAX, CHANNEL_POST_REFUSED } from './group-utils'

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

export async function sendMessage(conversationId: string, body: string, replyToId?: string | null): Promise<{ error?: string } | void> {
  const trimmed = body.trim()
  if (!trimmed) return
  const replyTo = replyToId && /^[0-9a-f-]{36}$/i.test(replyToId) ? replyToId : null

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body: trimmed,
      reply_to_id: replyTo,
    })

  if (error) {
    // A channel refusing a non-admin's post is a real outcome, returned so the
    // composer can say so; thrown messages are hidden in production.
    if (error.message.includes(CHANNEL_POST_REFUSED)) return { error: CHANNEL_POST_REFUSED }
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

// These return an error message instead of throwing, because Next.js hides
// the message of an error thrown from a server action in production.
export async function deleteForMe(messageId: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  const { error } = await supabase
    .from('message_hides')
    .insert({ message_id: messageId, user_id: user.id })

  // Already hidden is not an error.
  if (error && error.code !== '23505') {
    console.error('deleteForMe failed:', error)
    return { error: 'Could not delete this message. Please try again.' }
  }
  return {}
}

export async function deleteForEveryone(messageId: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  // Read the attachments first, while the message is still ours to see in full.
  const { data: attachments } = await supabase
    .from('message_attachments')
    .select('id, storage_path')
    .eq('message_id', messageId)

  const { data: deleted, error } = await supabase
    .from('messages')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', messageId)
    .eq('sender_id', user.id)
    .select('id')

  if (error) {
    console.error('deleteForEveryone failed:', error)
    const m = error.message.toLowerCase()
    if (m.includes('un-delete') || m.includes('undelete') || m.includes('already')) {
      return { error: 'This message has already been deleted.' }
    }
    return { error: 'Could not delete this message for everyone. Please try again.' }
  }
  if (!deleted || deleted.length === 0) {
    return { error: 'You can only delete your own messages for everyone.' }
  }

  if (attachments && attachments.length > 0) {
    const { error: storageError } = await supabase.storage
      .from('attachments')
      .remove(attachments.map(a => a.storage_path))
    if (storageError) console.error('Removing attachment files failed:', storageError)

    const { error: rowsError } = await supabase
      .from('message_attachments')
      .delete()
      .eq('message_id', messageId)
    if (rowsError) console.error('Removing attachment rows failed:', rowsError)
  }

  return {}
}

export async function setWallpaper({
  value,
  brightness,
  conversationId,
}: {
  value: string | null
  brightness: number
  conversationId?: string | null
}): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  const parsed = parseWallpaper(value)
  if (value !== null && !parsed) return { error: 'That wallpaper is not valid.' }
  if (parsed?.type === 'custom' && !parsed.path.startsWith(`${user.id}/`)) {
    return { error: 'That wallpaper is not valid.' }
  }
  if (!Number.isFinite(brightness)) return { error: 'That brightness is not valid.' }
  const level = clampBrightness(brightness)

  if (conversationId) {
    // Clearing a chat's override clears its brightness too, so the chat
    // falls back to the profile default for both.
    const { data, error } = await supabase
      .from('conversation_members')
      .update(value === null
        ? { wallpaper: null, wallpaper_brightness: null }
        : { wallpaper: value, wallpaper_brightness: level })
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id)
      .select('user_id')

    if (error || !data || data.length === 0) {
      if (error) console.error('setWallpaper failed:', error)
      return { error: 'Could not save the wallpaper for this chat. Please try again.' }
    }
    return {}
  }

  const { error } = await supabase
    .from('profiles')
    .update({ wallpaper: value, wallpaper_brightness: level })
    .eq('id', user.id)

  if (error) {
    console.error('setWallpaper failed:', error)
    return { error: 'Could not save your wallpaper. Please try again.' }
  }
  return {}
}

// Puts every one of the current user's chats back on their default
// wallpaper. Only rows that had their own setting are touched and counted.
export async function resetAllChatWallpapers(): Promise<{ error?: string, count?: number }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  const { data, error } = await supabase
    .from('conversation_members')
    .update({ wallpaper: null, wallpaper_brightness: null })
    .eq('user_id', user.id)
    .or('wallpaper.not.is.null,wallpaper_brightness.not.is.null')
    .select('conversation_id')

  if (error) {
    console.error('resetAllChatWallpapers failed:', error)
    return { error: 'Could not reset your chat wallpapers. Please try again.' }
  }
  return { count: data?.length ?? 0 }
}

// Voice notes are sent in three steps so the file can live under the
// message's id: create the message, upload, then attach.
export async function createVoiceMessage(conversationId: string): Promise<{ id?: string, error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  const { data, error } = await supabase
    .from('messages')
    .insert({ conversation_id: conversationId, sender_id: user.id, body: '' })
    .select('id')
    .single()

  if (error || !data) {
    console.error('createVoiceMessage failed:', error)
    return { error: 'Could not send your voice note. Please try again.' }
  }
  return { id: data.id }
}

export async function attachVoiceNote({
  messageId,
  conversationId,
  storagePath,
  sizeBytes,
  mimeType,
  durationSeconds,
  waveform,
}: {
  messageId: string
  conversationId: string
  storagePath: string
  sizeBytes: number
  mimeType: string
  durationSeconds: number
  waveform: number[]
}): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  if (!storagePath.startsWith(`${conversationId}/${messageId}/`)) {
    return { error: 'Could not send your voice note. Please try again.' }
  }

  const { error } = await supabase
    .from('message_attachments')
    .insert({
      message_id: messageId,
      conversation_id: conversationId,
      kind: 'voice',
      storage_path: storagePath,
      original_name: storagePath.split('/').pop() ?? 'voice-note',
      mime_type: mimeType,
      size_bytes: sizeBytes,
      duration_seconds: Math.max(1, Math.round(durationSeconds)),
      waveform: waveform.slice(0, 100).map(v => Math.min(100, Math.max(0, Math.round(v)))),
    })

  if (error) {
    console.error('attachVoiceNote failed:', error)
    return { error: 'Could not send your voice note. Please try again.' }
  }
  return {}
}

// Removes a voice message whose audio never made it, so no empty bubble is
// left behind. The delete policy only allows empty messages with no attachment.
export async function discardVoiceMessage(messageId: string): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const { error } = await supabase
    .from('messages')
    .delete()
    .eq('id', messageId)
    .eq('sender_id', user.id)

  if (error) console.error('discardVoiceMessage failed:', error)
}

export type ProfileField = 'firstName' | 'lastName' | 'username' | 'phone' | 'bio'
export type ProfileFormState = { error: string, field: ProfileField | null } | { saved: true } | null

// Saves the profile edit form. On failure it names the one field at fault
// so the form can flag just that field and keep everything else as typed.
export async function updateProfile(_prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const firstName = String(formData.get('firstName') ?? '').trim()
  const lastName = String(formData.get('lastName') ?? '').trim()
  const username = String(formData.get('username') ?? '').trim().toLowerCase()
  const phone = String(formData.get('phone') ?? '').trim()
  const bio = String(formData.get('bio') ?? '').trim()

  if (!firstName) return { error: 'Please enter your first name.', field: 'firstName' }
  if (!lastName) return { error: 'Please enter your last name.', field: 'lastName' }
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return { error: 'That username does not meet the requirements.', field: 'username' }
  }
  if (phone && !/^\+?[0-9 ()-]{7,20}$/.test(phone)) {
    return { error: 'Enter a phone number using digits, spaces, brackets or dashes.', field: 'phone' }
  }
  if (bioLength(bio) > BIO_MAX_CHARS) {
    return { error: `Your bio can be at most ${BIO_MAX_CHARS} characters.`, field: 'bio' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.', field: null }

  const { error } = await supabase
    .from('profiles')
    .update({
      first_name: firstName,
      last_name: lastName,
      display_name: `${firstName} ${lastName}`,
      username,
      phone: phone || null,
      bio: bio || null,
    })
    .eq('id', user.id)

  if (error) {
    console.error('updateProfile failed:', error)
    // 23505: unique violation (username). 23514: check constraint.
    if (error.code === '23505') return { error: 'That username is already taken.', field: 'username' }
    if (error.code === '23514') {
      const m = error.message.toLowerCase()
      if (m.includes('bio')) return { error: `Your bio can be at most ${BIO_MAX_CHARS} characters.`, field: 'bio' }
      if (m.includes('username')) return { error: 'That username does not meet the requirements.', field: 'username' }
    }
    return { error: 'Could not save your profile. Please try again.', field: null }
  }

  return { saved: true }
}

// Privacy switches save the moment they are flipped.
export async function setProfileVisibility(
  setting: 'phone_visible' | 'bio_visible',
  visible: boolean
): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  const { error } = await supabase
    .from('profiles')
    .update(setting === 'phone_visible' ? { phone_visible: visible } : { bio_visible: visible })
    .eq('id', user.id)

  if (error) {
    console.error('setProfileVisibility failed:', error)
    return { error: 'Could not save that setting. Please try again.' }
  }
  return {}
}

// Sets, replaces or (with null) removes the current user's reaction on a
// message. One reaction per person: the primary key is (message_id, user_id).
export async function setReaction(messageId: string, emoji: string | null): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  if (emoji !== null && (emoji.trim() === '' || emoji.length > 32)) {
    return { error: 'That reaction is not valid.' }
  }

  // Read through the messages read policy first: a message you hid, or one
  // deleted for everyone, cannot be reacted to.
  const { data: message } = await supabase
    .from('messages')
    .select('id, deleted_at')
    .eq('id', messageId)
    .maybeSingle()
  if (!message || message.deleted_at) return { error: 'This message is no longer available.' }

  const { error } = emoji === null
    ? await supabase
        .from('message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', user.id)
    : await supabase
        .from('message_reactions')
        .upsert({ message_id: messageId, user_id: user.id, emoji }, { onConflict: 'message_id,user_id' })

  if (error) {
    console.error('setReaction failed:', error)
    return { error: 'Could not save your reaction. Please try again.' }
  }
  return {}
}

// ---- Groups ----------------------------------------------------------------
// The database decides who may do what (is_admin and the member policies).
// These return a readable error when it refuses, rather than throwing.

const REFUSED = "You don't have permission to do that in this group."

export type GroupDetailsField = 'title' | 'description'
export type GroupDetailsResult = { error?: string, field?: GroupDetailsField | null }

function checkGroupDetails(title: string, description: string): GroupDetailsResult | null {
  if (bioLength(title) < 1) return { error: 'Please give the group a name.', field: 'title' }
  if (bioLength(title) > GROUP_TITLE_MAX) return { error: `The name can be at most ${GROUP_TITLE_MAX} characters.`, field: 'title' }
  if (bioLength(description) > GROUP_DESCRIPTION_MAX) {
    return { error: `The description can be at most ${GROUP_DESCRIPTION_MAX} characters.`, field: 'description' }
  }
  return null
}

// Creates the group through create_group, which adds the creator as owner
// and the chosen people as members in one go.
export async function createGroup(
  title: string,
  description: string,
  memberIds: string[],
  kind: 'group' | 'channel' = 'group'
): Promise<GroupDetailsResult & { id?: string }> {
  const name = title.trim()
  const about = description.trim()
  const invalid = checkGroupDetails(name, about)
  if (invalid) return invalid

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.', field: null }

  const { data: id, error } = await supabase.rpc('create_group', {
    p_type: kind === 'channel' ? 'channel' : 'group',
    p_title: name,
    p_members: memberIds,
  })
  if (error || !id) {
    console.error('createGroup failed:', error)
    return { error: `Could not create the ${kind}. Please try again.`, field: null }
  }

  if (about) {
    const { error: aboutError } = await supabase.from('conversations').update({ description: about }).eq('id', id)
    if (aboutError) console.error('Saving the group description failed:', aboutError)
  }
  return { id }
}

export async function updateGroupDetails(
  conversationId: string,
  title: string,
  description: string
): Promise<GroupDetailsResult> {
  const name = title.trim()
  const about = description.trim()
  const invalid = checkGroupDetails(name, about)
  if (invalid) return invalid

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('conversations')
    .update({ title: name, description: about || null })
    .eq('id', conversationId)
    .select('id')

  if (error) {
    console.error('updateGroupDetails failed:', error)
    const m = error.message.toLowerCase()
    if (error.code === '23514' && m.includes('title')) return { error: `The name must be 1 to ${GROUP_TITLE_MAX} characters.`, field: 'title' }
    if (error.code === '23514' && m.includes('description')) return { error: `The description can be at most ${GROUP_DESCRIPTION_MAX} characters.`, field: 'description' }
    return { error: 'Could not save the group details. Please try again.', field: null }
  }
  if (!data || data.length === 0) return { error: REFUSED, field: null }
  return {}
}

export async function setGroupIcon(conversationId: string, url: string | null): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('conversations')
    .update({ avatar_url: url })
    .eq('id', conversationId)
    .select('id')
  if (error) {
    console.error('setGroupIcon failed:', error)
    return { error: 'Could not save the group icon. Please try again.' }
  }
  if (!data || data.length === 0) return { error: REFUSED }
  return {}
}

export async function addGroupMembers(conversationId: string, userIds: string[]): Promise<{ error?: string }> {
  if (userIds.length === 0) return {}
  const supabase = await createClient()
  const now = new Date().toISOString()
  const { error } = await supabase.from('conversation_members').insert(
    userIds.map(user_id => ({
      conversation_id: conversationId,
      user_id,
      role: 'member',
      joined_at: now,
      last_read_at: now,
      last_delivered_at: now,
    }))
  )
  if (error) {
    console.error('addGroupMembers failed:', error)
    return { error: error.code === '42501' ? REFUSED : 'Could not add those people. Please try again.' }
  }
  return {}
}

export async function removeGroupMember(conversationId: string, userId: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('conversation_members')
    .delete()
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)
    .select('user_id')
  if (error) {
    console.error('removeGroupMember failed:', error)
    return { error: 'Could not remove that person. Please try again.' }
  }
  if (!data || data.length === 0) return { error: REFUSED }
  return {}
}

export async function setMemberRole(
  conversationId: string,
  userId: string,
  role: 'admin' | 'member'
): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('conversation_members')
    .update({ role })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)
    .select('user_id')
  if (error) {
    console.error('setMemberRole failed:', error)
    return { error: REFUSED }
  }
  if (!data || data.length === 0) return { error: REFUSED }
  return {}
}

// Deletes your own member row. If you are the owner, the database hands
// ownership to another member.
export async function leaveGroup(conversationId: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  const { error } = await supabase
    .from('conversation_members')
    .delete()
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id)
  if (error) {
    console.error('leaveGroup failed:', error)
    return { error: 'Could not leave the group. Please try again.' }
  }
  return {}
}

// Mutes or unmutes a conversation for you alone, on your own member row.
export async function setMute(conversationId: string, until: string | null): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You are signed out. Sign in and try again.' }

  const { error } = await supabase
    .from('conversation_members')
    .update({ muted_until: until })
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id)
  if (error) {
    console.error('setMute failed:', error)
    return { error: 'Could not change notifications for this chat. Please try again.' }
  }
  return {}
}
