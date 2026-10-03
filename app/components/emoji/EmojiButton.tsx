'use client'

import { useState, useEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import { useMediaQuery } from './useMediaQuery'

const EmojiPickerPanel = dynamic(() => import('./EmojiPickerPanel'), {
  ssr: false,
  loading: () => <div className="w-full h-full rounded-lg bg-white dark:bg-[#141A20] animate-pulse" />,
})

// A smiley button that opens the emoji picker above it, or as a bottom
// sheet on narrow screens. It stays open across picks; clicking the button
// again, clicking outside, or pressing Escape closes it.
export default function EmojiButton({ onSelect, className = '', align = 'left', icon, label }: {
  onSelect: (emoji: string) => void
  className?: string
  // Which edge of the button the popover lines up with.
  align?: 'left' | 'right'
  // Replaces the smiley, e.g. a "+" for more reactions.
  icon?: React.ReactNode
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const narrow = useMediaQuery('(max-width: 639px)')
  const wrapperRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (wrapperRef.current?.contains(target) || sheetRef.current?.contains(target)) return
      setOpen(false)
    }

    // Capture phase on window, so Escape closes only the picker and never
    // reaches other Escape handlers such as the attachment preview's.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      setOpen(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  return (
    <div ref={wrapperRef} className="relative flex-shrink-0">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-label={label ?? (open ? 'Close emoji picker' : 'Open emoji picker')}
        aria-expanded={open}
        className={className}
      >
        {icon ?? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>}
      </button>

      {open && (narrow ? (
        <div ref={sheetRef} className="fixed inset-x-0 bottom-0 z-50 h-[50vh] shadow-2xl">
          <EmojiPickerPanel onSelect={onSelect} width="100%" height="100%" />
        </div>
      ) : (
        <div className={`absolute bottom-full ${align === 'right' ? 'right-0' : 'left-0'} mb-2 z-40 w-[350px] h-[400px] shadow-xl rounded-lg`}>
          <EmojiPickerPanel onSelect={onSelect} width={350} height={400} />
        </div>
      ))}
    </div>
  )
}
