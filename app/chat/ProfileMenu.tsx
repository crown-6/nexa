'use client'

import { useState, useRef, useEffect } from 'react'
import Avatar from '@/app/components/Avatar'
import { createClient } from '@/lib/supabase/client'
import { updateAvatarUrl } from './actions'
import { signOut } from '@/app/auth/actions'

export default function ProfileMenu({
  currentUserId,
  initialDisplayName,
  initialAvatarUrl,
}: {
  currentUserId: string
  initialDisplayName: string | null
  initialAvatarUrl: string | null
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [showBanner, setShowBanner] = useState(!initialAvatarUrl)
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl)
  const [error, setError] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)

  const supabaseRef = useRef(createClient())
  const supabase = supabaseRef.current
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Handle pending sign-up avatar upload
    const pending = localStorage.getItem('nexa_pending_avatar')
    if (pending && !initialAvatarUrl) {
      localStorage.removeItem('nexa_pending_avatar')
      // Convert base64 back to Blob and upload
      fetch(pending)
        .then(res => res.blob())
        .then(blob => {
          const file = new File([blob], 'avatar.jpg', { type: blob.type })
          handleUpload(file)
        })
        .catch(console.error)
    }
  }, [])

  const handleUpload = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setError('File must be smaller than 5MB')
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPEG, PNG, and WEBP files are allowed')
      return
    }

    setIsUploading(true)
    setError(null)

    try {
      if (avatarUrl) {
        // Delete old avatar
        const oldMatch = avatarUrl.match(new RegExp(`${currentUserId}/avatar-[^?]+`))
        if (oldMatch) {
          await supabase.storage.from('avatars').remove([oldMatch[0]])
        }
      }

      const ext = file.name.split('.').pop() || 'jpg'
      const timestamp = Date.now()
      const path = `${currentUserId}/avatar-${timestamp}.${ext}`

      const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, {
        contentType: file.type,
      })

      if (uploadError) {
        console.error('Storage upload error:', uploadError)
        setError(uploadError.message)
        setIsUploading(false)
        return
      }

      const { data } = supabase.storage.from('avatars').getPublicUrl(path)
      const newUrl = `${data.publicUrl}?t=${timestamp}` // cache busting

      await updateAvatarUrl(newUrl)
      setAvatarUrl(newUrl)
      setShowBanner(false)
      setIsOpen(false)
    } catch (err: any) {
      console.error(err)
      setError(err.message || 'An unexpected error occurred')
    } finally {
      setIsUploading(false)
    }
  }

  const handleRemove = async () => {
    if (!avatarUrl) return
    setIsUploading(true)
    setError(null)
    try {
      const oldMatch = avatarUrl.match(new RegExp(`${currentUserId}/avatar-[^?]+`))
      if (oldMatch) {
        await supabase.storage.from('avatars').remove([oldMatch[0]])
      }
      await updateAvatarUrl(null)
      setAvatarUrl(null)
      setIsOpen(false)
    } catch (err: any) {
      console.error(err)
      setError(err.message)
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <>
      {showBanner && (
        <div className="bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] px-4 py-3 flex justify-between items-center z-40 fixed top-16 left-0 right-0 shadow-md">
          <span className="text-sm font-medium">Add a profile photo so friends can recognize you.</span>
          <div className="flex space-x-3 items-center">
            <button
              onClick={() => {
                setShowBanner(false)
                setIsOpen(true)
              }}
              className="text-sm font-bold underline"
            >
              Add photo
            </button>
            <button
              onClick={() => setShowBanner(false)}
              className="p-1 hover:bg-white/20 rounded"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>
        </div>
      )}

      <div className="relative">
        <button onClick={() => setIsOpen(true)} className="focus:outline-none flex items-center">
          <Avatar url={avatarUrl} name={initialDisplayName} className="w-10 h-10 border border-gray-200 dark:border-gray-800" />
        </button>

        {isOpen && (
          <>
            <div className="fixed inset-0 z-40 bg-black/20 dark:bg-black/40" onClick={() => setIsOpen(false)} />
            <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#0B0F14] rounded-lg shadow-xl border border-gray-200 dark:border-gray-800 z-50 flex flex-col py-2">
              <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800/50 flex flex-col items-center">
                <Avatar url={avatarUrl} name={initialDisplayName} className="w-16 h-16 mb-2" />
                <span className="font-semibold text-sm truncate w-full text-center">{initialDisplayName}</span>
              </div>
              
              <div className="py-1">
                <label className="block px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-[#0E1318] cursor-pointer text-[#0B8A68] dark:text-[#22C79A] font-medium">
                  {avatarUrl ? 'Change photo' : 'Upload photo'}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isUploading}
                    ref={fileInputRef}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) handleUpload(file)
                      e.target.value = ''
                    }}
                  />
                </label>
                
                {avatarUrl && (
                  <button
                    onClick={handleRemove}
                    disabled={isUploading}
                    className="w-full text-left px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/10 font-medium"
                  >
                    Remove photo
                  </button>
                )}
              </div>

              {error && (
                <div className="px-4 py-2 text-xs text-red-500 border-t border-gray-100 dark:border-gray-800/50">
                  {error}
                </div>
              )}
              {isUploading && (
                <div className="px-4 py-2 text-xs text-gray-500 border-t border-gray-100 dark:border-gray-800/50 text-center">
                  Saving...
                </div>
              )}

              <form action={signOut} className="border-t border-gray-100 dark:border-gray-800/50 mt-1">
                <button
                  type="submit"
                  className="w-full text-left px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-[#0E1318] text-gray-700 dark:text-gray-300"
                >
                  Sign out
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </>
  )
}
