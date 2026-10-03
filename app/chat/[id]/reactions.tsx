'use client'

import { useState, useEffect } from 'react'
import Avatar from '@/app/components/Avatar'
import EmojiButton from '@/app/components/emoji/EmojiButton'

export interface Reaction {
  user_id: string
  emoji: string
}

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']

interface Person {
  avatar_url: string | null
  display_name: string | null
}

// Distinct emoji, most used first.
function groupByEmoji(reactions: Reaction[]) {
  const groups = new Map<string, Reaction[]>()
  for (const r of reactions) groups.set(r.emoji, [...(groups.get(r.emoji) ?? []), r])
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length)
}

// Sits on the bottom edge of a bubble. It is absolutely positioned inside
// space the bubble already reserves, so it never widens the bubble or moves
// the timestamp.
export function ReactionPill({ reactions, currentUserId, side, onClick }: {
  reactions: Reaction[]
  currentUserId: string
  side: 'left' | 'right'
  onClick: () => void
}) {
  if (reactions.length === 0) return null
  const groups = groupByEmoji(reactions)
  const mine = reactions.some(r => r.user_id === currentUserId)

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${reactions.length} ${reactions.length === 1 ? 'reaction' : 'reactions'}. See who reacted`}
      className={`absolute bottom-0 ${side === 'right' ? 'right-2' : 'left-2'} z-10 flex items-center h-6 px-1.5 rounded-full text-sm leading-none shadow-sm border bg-white dark:bg-[#141A20] ${
        mine ? 'border-[#0B8A68] dark:border-[#22C79A]' : 'border-gray-200 dark:border-gray-700'
      }`}
    >
      {groups.slice(0, 3).map(([emoji]) => (
        <span key={emoji}>{emoji}</span>
      ))}
      {reactions.length > 1 && (
        <span className="ml-1 text-xs font-medium text-gray-600 dark:text-gray-300 tabular-nums">{reactions.length}</span>
      )}
    </button>
  )
}

// The compact row of quick reactions, with "+" opening the full picker.
export function QuickReactionBar({ align, currentEmoji, onPick, onClose }: {
  align: 'left' | 'right'
  currentEmoji: string | null
  onPick: (emoji: string) => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div
        role="menu"
        aria-label="React to message"
        className={`absolute bottom-full mb-1 ${align === 'right' ? 'right-0' : 'left-0'} z-40 flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-white dark:bg-[#141A20] border border-gray-200 dark:border-gray-800 shadow-lg`}
      >
        {QUICK_REACTIONS.map(emoji => (
          <button
            key={emoji}
            type="button"
            role="menuitem"
            aria-label={`React with ${emoji}`}
            onClick={() => onPick(emoji)}
            className={`w-9 h-9 flex items-center justify-center rounded-full text-xl transition-transform hover:scale-110 ${
              currentEmoji === emoji ? 'bg-[#0B8A68]/15 dark:bg-[#22C79A]/20' : 'hover:bg-gray-100 dark:hover:bg-[#1A2128]'
            }`}
          >
            {emoji}
          </button>
        ))}
        <EmojiButton
          align={align}
          label="More reactions"
          onSelect={onPick}
          icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>}
          className="w-9 h-9 flex items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-[#1A2128] dark:text-gray-400"
        />
      </div>
    </>
  )
}

// Who reacted, with an "All" tab and one tab per emoji.
export function ReactorsSheet({ reactions, currentUserId, people, onRemoveMine, onClose }: {
  reactions: Reaction[]
  currentUserId: string
  people: Record<string, Person>
  onRemoveMine: () => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<string>('all')
  const groups = groupByEmoji(reactions)
  const shown = tab === 'all' ? reactions : reactions.filter(r => r.emoji === tab)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const tabClass = (active: boolean) =>
    `px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px ${
      active ? 'border-[#0B8A68] dark:border-[#22C79A] text-[#0B8A68] dark:text-[#22C79A]' : 'border-transparent text-gray-500'
    }`

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 dark:bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Reactions"
        className="relative w-full sm:max-w-sm max-h-[70vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#141A20] border border-gray-200 dark:border-gray-800 shadow-xl text-[#0B0F14] dark:text-[#F6F7F5]"
      >
        <div role="tablist" className="flex overflow-x-auto border-b border-gray-200 dark:border-gray-800 px-2 pt-1">
          <button role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')} className={tabClass(tab === 'all')}>
            All {reactions.length}
          </button>
          {groups.map(([emoji, list]) => (
            <button key={emoji} role="tab" aria-selected={tab === emoji} onClick={() => setTab(emoji)} className={tabClass(tab === emoji)}>
              {emoji} {list.length}
            </button>
          ))}
        </div>

        <ul className="overflow-y-auto py-1">
          {shown.map(r => {
            const person = people[r.user_id]
            const isMine = r.user_id === currentUserId
            const row = (
              <>
                <Avatar url={person?.avatar_url} name={person?.display_name} className="w-10 h-10 text-sm flex-shrink-0" />
                <span className="flex-1 min-w-0 text-left">
                  <span className="block font-medium truncate">{isMine ? 'You' : person?.display_name || 'Unknown'}</span>
                  {isMine && <span className="block text-xs text-gray-500">Tap to remove</span>}
                </span>
                <span className="text-xl flex-shrink-0">{r.emoji}</span>
              </>
            )
            return (
              <li key={r.user_id}>
                {isMine ? (
                  <button type="button" onClick={onRemoveMine} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-[#1A2128]">
                    {row}
                  </button>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-2.5">{row}</div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
