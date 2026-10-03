import { createClient } from '@/lib/supabase/client'
import { setGroupIcon } from '@/app/chat/actions'

const BUCKET = 'group-icons'

// Uploads to group-icons/{conversationId}/{uuid}, points the group at it,
// then deletes the icons it replaced. The storage policy only lets admins of
// an existing group write here, so this runs after the group is created.
export async function uploadGroupIcon(conversationId: string, image: Blob) {
  const storage = createClient().storage.from(BUCKET)
  const extension = image.type === 'image/png' ? 'png' : image.type === 'image/webp' ? 'webp' : 'jpg'
  const name = `${crypto.randomUUID()}.${extension}`
  const path = `${conversationId}/${name}`

  const { error } = await storage.upload(path, image, { contentType: image.type })
  if (error) throw new Error('Could not upload the group icon. Please try again.')

  const url = storage.getPublicUrl(path).data.publicUrl
  const result = await setGroupIcon(conversationId, url)
  if (result.error) {
    await storage.remove([path])
    throw new Error(result.error)
  }

  const { data: files } = await storage.list(conversationId, { limit: 100 })
  const stale = (files ?? []).filter(f => f.name !== name).map(f => `${conversationId}/${f.name}`)
  if (stale.length > 0) {
    const { error: removeError } = await storage.remove(stale)
    if (removeError) console.error('Removing old group icons failed:', removeError)
  }
  return url
}
