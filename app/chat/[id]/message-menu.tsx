'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useMediaQuery } from '@/app/components/emoji/useMediaQuery'

export interface MessageMenuItem {
  label: string
  onSelect: () => void
  destructive?: boolean
  icon?: React.ReactNode
}

const GAP = 4
const MARGIN = 8

// The single message action menu for the whole list. It lives in a portal
// on document.body, so the list's overflow never clips it and it never
// affects the list's layout. z-40 keeps it above bubbles, reaction pills
// and the wallpaper, and below full-screen dialogs and sheets (z-50).
export default function MessageMenu({ anchor, align, items, onClose }: {
  // The trigger, or the bubble for a long press. The menu opens beside it
  // rather than over it, so the message stays visible.
  anchor: DOMRect
  // 'end' lines the menu's right edge up with the anchor's (your own
  // messages, on the right); 'start' lines up left edges.
  align: 'start' | 'end'
  items: MessageMenuItem[]
  onClose: () => void
}) {
  const narrow = useMediaQuery('(max-width: 639px)')
  const menuRef = useRef<HTMLDivElement>(null)

  // Measure, then place: downward by default, upward when there is no room
  // below, and flipped or clamped horizontally so it never leaves the screen.
  // Written straight to the element before paint, so it never flashes in
  // the wrong place.
  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    if (narrow) {
      menu.querySelector<HTMLButtonElement>('button')?.focus()
      return
    }
    const { width, height } = menu.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight

    let left = align === 'end' ? anchor.right - width : anchor.left
    if (left < MARGIN) left = anchor.left
    if (left + width > vw - MARGIN) left = anchor.right - width
    left = Math.min(Math.max(MARGIN, left), vw - width - MARGIN)

    let top = anchor.bottom + GAP
    if (top + height > vh - MARGIN) top = anchor.top - height - GAP
    top = Math.min(Math.max(MARGIN, top), vh - height - MARGIN)

    menu.style.top = `${top}px`
    menu.style.left = `${left}px`
    menu.style.visibility = 'visible'
    // Keyboard users land on the first item.
    menu.querySelector<HTMLButtonElement>('button')?.focus()
  }, [anchor, align, narrow])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    // Scroll events do not bubble, but a capturing listener sees every
    // scrolling element, including the message list.
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onClose)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  const itemClass = (destructive?: boolean) =>
    `flex items-center w-full text-left px-4 text-sm font-medium hover:bg-gray-50 dark:hover:bg-[#1A2128] focus:outline-none focus-visible:bg-gray-50 dark:focus-visible:bg-[#1A2128] ${
      destructive ? 'text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-300'
    } ${narrow ? 'py-3' : 'py-2'}`

  const list = items.map(item => (
    <button
      key={item.label}
      type="button"
      role="menuitem"
      onClick={() => {
        onClose()
        item.onSelect()
      }}
      className={itemClass(item.destructive)}
    >
      {item.icon}
      {item.label}
    </button>
  ))

  return createPortal(
    <>
      {/* Invisible, but it takes the click that closes the menu, so that
          click can never land on another bubble. */}
      <div className={`fixed inset-0 z-40 ${narrow ? 'bg-black/40' : ''}`} onClick={onClose} />
      {narrow ? (
        <div
          ref={menuRef}
          role="menu"
          className="fixed inset-x-0 bottom-0 z-40 rounded-t-2xl bg-white dark:bg-[#141A20] border-t border-gray-200 dark:border-gray-800 shadow-2xl py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          {list}
        </div>
      ) : (
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-40 min-w-[160px] py-1 flex flex-col bg-white dark:bg-[#141A20] border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg"
          style={{ top: 0, left: 0, visibility: 'hidden' }}
        >
          {list}
        </div>
      )}
    </>,
    document.body
  )
}
