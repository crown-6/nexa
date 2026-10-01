'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Avatar from '@/app/components/Avatar'
import { uploadAvatar } from './settings/profile/avatar-storage'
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
  const router = useRouter()
  const [isOpen, setIsOpen] = useState(false)
  const [showBanner, setShowBanner] = useState(false)
  // Read straight from the props, so router.refresh() after a photo change
  // updates the header without a reload.
  const avatarUrl = initialAvatarUrl

  useEffect(() => {
    if (!initialAvatarUrl && !localStorage.getItem('nexa_avatar_prompt_dismissed')) {
      setShowBanner(true)
    }

    // Handle pending sign-up avatar upload
    const pending = localStorage.getItem('nexa_pending_avatar')
    if (pending && !initialAvatarUrl) {
      localStorage.removeItem('nexa_pending_avatar')
      // Convert base64 back to Blob and upload
      fetch(pending)
        .then(res => res.blob())
        .then(blob => uploadAvatar(currentUserId, blob))
        .then(() => {
          localStorage.setItem('nexa_avatar_prompt_dismissed', '1')
          setShowBanner(false)
          router.refresh()
        })
        .catch(console.error)
    }
  }, [initialAvatarUrl, currentUserId, router])

  const dismissBanner = () => {
    localStorage.setItem('nexa_avatar_prompt_dismissed', '1')
    setShowBanner(false)
  }

  return (
    <>
      {showBanner && (
        <div className="bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] px-4 py-3 flex justify-between items-center z-40 fixed top-16 left-0 right-0 shadow-md">
          <span className="text-sm font-medium">Add a profile photo so friends can recognize you.</span>
          <div className="flex space-x-3 items-center">
            <Link
              href="/chat/settings/profile"
              onClick={() => setShowBanner(false)}
              className="text-sm font-bold underline"
            >
              Add photo
            </Link>
            <button
              onClick={dismissBanner}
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

              <Link
                href="/chat/settings"
                onClick={() => setIsOpen(false)}
                className="block px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-[#0E1318] text-gray-700 dark:text-gray-300"
              >
                Settings
              </Link>

              <form action={signOut} className="border-t border-gray-100 dark:border-gray-800/50">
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
