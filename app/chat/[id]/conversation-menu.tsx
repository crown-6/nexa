'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Avatar from '@/app/components/Avatar'
import { clearChat, blockUser } from '@/app/chat/actions'
import { ConfirmDialog, ReportDialog } from './dialogs'

export interface OtherProfile {
  id: string
  display_name: string | null
  username: string | null
  avatar_url: string | null
  bio: string | null
  phone: string | null
}

type OpenDialog = 'profile' | 'clear' | 'block' | 'report' | null

export default function ConversationMenu({ conversationId, otherUser, isBlocked, isGroup = false }: {
  conversationId: string
  otherUser: OtherProfile | null
  isBlocked: boolean
  isGroup?: boolean
}) {
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const closeDialog = useCallback(() => setDialog(null), [])

  const name = otherUser?.display_name || 'this person'

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const open = (d: OpenDialog) => {
    setMenuOpen(false)
    setDialog(d)
  }

  const itemClass = 'w-full text-left px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-[#1A2128]'

  return (
    <div className="relative ml-auto">
      <button
        onClick={() => setMenuOpen(o => !o)}
        aria-label="Conversation options"
        className="p-2 rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-[#1A2128] hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>
      </button>

      {menuOpen && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
          <div className="absolute right-0 top-full mt-1 z-40 min-w-[180px] py-1 flex flex-col bg-white dark:bg-[#141A20] border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg text-gray-700 dark:text-gray-300">
            {otherUser && <button onClick={() => open('profile')} className={itemClass}>View profile</button>}
            {isGroup && (
              <button
                onClick={() => {
                  setMenuOpen(false)
                  router.push(`/chat/${conversationId}/info`)
                }}
                className={itemClass}
              >
                Group info
              </button>
            )}
            <button
              onClick={() => {
                setMenuOpen(false)
                const from = encodeURIComponent(`/chat/${conversationId}`)
                router.push(`/chat/settings/wallpaper?conversationId=${conversationId}&from=${from}`)
              }}
              className={itemClass}
            >
              Wallpaper
            </button>
            <button onClick={() => open('clear')} className={itemClass}>Clear chat</button>
            {otherUser && !isBlocked && (
              <button onClick={() => open('block')} className={`${itemClass} text-red-600 dark:text-red-400`}>Block</button>
            )}
            {otherUser && (
              <button onClick={() => open('report')} className={`${itemClass} text-red-600 dark:text-red-400`}>Report</button>
            )}
          </div>
        </>
      )}

      {dialog === 'profile' && otherUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 dark:bg-black/60" onClick={closeDialog} />
          <div role="dialog" aria-modal="true" aria-label={`${name}'s profile`} className="relative w-full max-w-sm rounded-xl bg-white dark:bg-[#141A20] border border-gray-200 dark:border-gray-800 shadow-xl p-6 flex flex-col items-center text-center text-[#0B0F14] dark:text-[#F6F7F5]">
            <Avatar url={otherUser.avatar_url} name={otherUser.display_name} className="w-24 h-24 mb-3 text-2xl" />
            <h2 className="font-display text-xl font-semibold">{otherUser.display_name}</h2>
            {otherUser.username && <p className="text-sm text-gray-500">@{otherUser.username}</p>}
            {otherUser.bio && <p className="mt-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{otherUser.bio}</p>}
            {otherUser.phone && <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{otherUser.phone}</p>}
            <button onClick={closeDialog} className="mt-5 px-4 py-2 text-sm font-medium rounded-lg hover:bg-gray-100 dark:hover:bg-[#1A2128]">
              Close
            </button>
          </div>
        </div>
      )}

      {dialog === 'clear' && (
        <ConfirmDialog
          title="Clear this chat?"
          message={isGroup
            ? 'All messages in this group will be removed for you. Everyone else keeps their copy.'
            : `All messages in this chat will be removed for you. ${otherUser ? name : 'The other person'} keeps their copy.`}
          confirmLabel="Clear chat"
          destructive
          onConfirm={async () => {
            await clearChat(conversationId)
            router.refresh()
          }}
          onClose={closeDialog}
        />
      )}

      {dialog === 'block' && otherUser && (
        <ConfirmDialog
          title={`Block ${name}?`}
          message={`You won't get messages from ${name} and you won't be able to message them. They will not be told that you blocked them. You can unblock them at any time.`}
          confirmLabel="Block"
          destructive
          onConfirm={async () => {
            await blockUser(otherUser.id)
            router.refresh()
          }}
          onClose={closeDialog}
        />
      )}

      {dialog === 'report' && otherUser && (
        <ReportDialog
          reportedUserId={otherUser.id}
          reportedName={name}
          conversationId={conversationId}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}
