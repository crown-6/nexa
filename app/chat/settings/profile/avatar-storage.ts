import { createClient } from '@/lib/supabase/client'
import { updateAvatarUrl } from '@/app/chat/actions'

const BUCKET = 'avatars'

function extensionFor(type: string) {
  if (type === 'image/png') return 'png'
  if (type === 'image/webp') return 'webp'
  return 'jpg'
}

// Deletes everything under {userId}/ except the file named `keep`.
async function deleteAvatarFiles(userId: string, keep?: string) {
  const storage = createClient().storage.from(BUCKET)
  const { data: files, error } = await storage.list(userId, { limit: 100 })
  if (error) {
    console.error('Listing old avatars failed:', error)
    return
  }
  const stale = (files ?? []).filter(f => f.name !== keep).map(f => `${userId}/${f.name}`)
  if (stale.length === 0) return
  const { error: removeError } = await storage.remove(stale)
  if (removeError) console.error('Removing old avatars failed:', removeError)
}

// Uploads a new profile photo to {userId}/{uuid}, points the profile at it,
// and only then clears out the photos it replaces.
export async function uploadAvatar(userId: string, image: Blob) {
  const storage = createClient().storage.from(BUCKET)
  const name = `${crypto.randomUUID()}.${extensionFor(image.type)}`
  const path = `${userId}/${name}`

  const { error } = await storage.upload(path, image, { contentType: image.type })
  if (error) throw new Error('Could not upload your photo. Please try again.')

  const url = storage.getPublicUrl(path).data.publicUrl
  try {
    await updateAvatarUrl(url)
  } catch {
    await storage.remove([path])
    throw new Error('Could not save your photo. Please try again.')
  }

  await deleteAvatarFiles(userId, name)
  return url
}

export async function removeAvatar(userId: string) {
  try {
    await updateAvatarUrl(null)
  } catch {
    throw new Error('Could not remove your photo. Please try again.')
  }
  await deleteAvatarFiles(userId)
}
