'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Avatar from '@/app/components/Avatar'
import AttachmentPreview from '@/app/chat/[id]/attachment-preview'
import { ConfirmDialog } from '@/app/chat/[id]/dialogs'
import { useMediaQuery } from '@/app/components/emoji/useMediaQuery'
import { uploadAvatar, removeAvatar } from './avatar-storage'

// The large avatar on the Profile screen, and the one place profile photos
// are changed or removed. Changes save immediately, outside the profile form.
export default function AvatarEditor({ userId, avatarUrl, displayName }: {
  userId: string
  avatarUrl: string | null
  displayName: string | null
}) {
  const router = useRouter()
  const narrow = useMediaQuery('(max-width: 639px)')
  const [menuOpen, setMenuOpen] = useState(false)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Shows the new photo straight away while the page refreshes behind it.
  const [shownUrl, setShownUrl] = useState<string | null | undefined>(undefined)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)

  const currentUrl = shownUrl !== undefined ? shownUrl : avatarUrl

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (wrapperRef.current?.contains(target) || sheetRef.current?.contains(target)) return
      setMenuOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const choosePhoto = () => {
    setMenuOpen(false)
    setError(null)
    fileInputRef.current?.click()
  }

  const savePhoto = async (image: Blob) => {
    setBusy(true)
    setError(null)
    try {
      const url = await uploadAvatar(userId, image)
      setShownUrl(url)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your photo. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const deletePhoto = async () => {
    setBusy(true)
    try {
      await removeAvatar(userId)
      setShownUrl(null)
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  const itemClass = 'w-full text-left px-4 py-3 sm:py-2 text-sm font-medium'
  const menuItems = (
    <>
      <button type="button" role="menuitem" onClick={choosePhoto} className={`${itemClass} hover:bg-gray-50 dark:hover:bg-[#1A2128] text-gray-700 dark:text-gray-300`}>
        Change photo
      </button>
      {currentUrl && (
        <button
          type="button"
          role="menuitem"
          onClick={() => { setMenuOpen(false); setConfirmRemove(true) }}
          className={`${itemClass} text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/10`}
        >
          Remove photo
        </button>
      )}
    </>
  )

  return (
    <div ref={wrapperRef} className="relative mb-3 flex flex-col items-center">
      <div
        onClick={() => !busy && setMenuOpen(o => !o)}
        className="relative w-24 h-24 rounded-full cursor-pointer"
      >
        <Avatar url={currentUrl} name={displayName} className="w-24 h-24 text-2xl" />
        {busy && (
          <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center" aria-live="polite">
            <span className="w-8 h-8 border-[3px] border-white border-t-transparent rounded-full animate-spin" />
            <span className="sr-only">Saving photo</span>
          </div>
        )}
        <button
          type="button"
          aria-label="Change profile photo"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          disabled={busy}
          onClick={e => {
            // The avatar behind it also toggles the menu; handle the click once.
            e.stopPropagation()
            setMenuOpen(o => !o)
          }}
          className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full flex items-center justify-center bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] border-2 border-[#F6F7F5] dark:border-[#0E1318] shadow cursor-pointer hover:brightness-110 transition disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0B8A68] dark:focus-visible:ring-[#22C79A]"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
        </button>
      </div>

      {menuOpen && (narrow ? (
        <>
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setMenuOpen(false)} />
          <div ref={sheetRef} role="menu" className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl bg-white dark:bg-[#141A20] border-t border-gray-200 dark:border-gray-800 shadow-2xl py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            {menuItems}
          </div>
        </>
      ) : (
        <div role="menu" className="absolute left-1/2 -translate-x-1/2 top-full mt-2 z-40 min-w-[170px] py-1 flex flex-col bg-white dark:bg-[#141A20] border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg">
          {menuItems}
        </div>
      ))}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          if (!file.type.startsWith('image/')) {
            setError("That file isn't an image. Choose a photo.")
            return
          }
          setCropFile(file)
        }}
      />

      {error && <p role="alert" className="mt-2 max-w-[16rem] text-center text-sm text-red-600 dark:text-red-400">{error}</p>}

      {cropFile && (
        <AttachmentPreview
          avatar
          file={cropFile}
          kind="image"
          onCancel={() => setCropFile(null)}
          onSend={prepared => {
            setCropFile(null)
            savePhoto(prepared.blob)
          }}
        />
      )}

      {confirmRemove && (
        <ConfirmDialog
          title="Remove your profile photo?"
          confirmLabel="Remove"
          destructive
          onConfirm={deletePhoto}
          onClose={() => setConfirmRemove(false)}
        />
      )}
    </div>
  )
}
