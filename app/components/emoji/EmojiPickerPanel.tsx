'use client'

// The picker itself. Imported only through next/dynamic in EmojiButton, so
// emoji-picker-react and its emoji data stay out of the initial page bundle.

import { useState } from 'react'
import EmojiPicker, { EmojiStyle, SuggestionMode, Theme, type EmojiClickData } from 'emoji-picker-react'
import { useMediaQuery } from './useMediaQuery'

const NEXA_RECENT_KEY = 'nexa:recent-emoji'
// emoji-picker-react always reads and writes its recently-used list here.
const LIBRARY_RECENT_KEY = 'epr_suggested'

// nexa:recent-emoji is the source of truth. Copy it into the library's key
// before the picker first renders, so its recently-used row shows it.
function loadRecent() {
  try {
    const saved = localStorage.getItem(NEXA_RECENT_KEY)
    if (saved) localStorage.setItem(LIBRARY_RECENT_KEY, saved)
  } catch {
    // Storage blocked: the picker still works, just without recents.
  }
  return true
}

// The library has already saved the pick to its key by the time our click
// handler runs, so copy the updated list back to ours.
function saveRecent() {
  try {
    const updated = localStorage.getItem(LIBRARY_RECENT_KEY)
    if (updated) localStorage.setItem(NEXA_RECENT_KEY, updated)
  } catch {
    // ignore
  }
}

export default function EmojiPickerPanel({ onSelect, width, height }: {
  onSelect: (emoji: string) => void
  width: number | string
  height: number | string
}) {
  useState(loadRecent)
  // Dark mode in Nexa follows the system setting (Tailwind's default dark
  // variant), so the picker reads the same media query rather than its own.
  const dark = useMediaQuery('(prefers-color-scheme: dark)')

  return (
    <EmojiPicker
      onEmojiClick={(data: EmojiClickData) => {
        saveRecent()
        onSelect(data.emoji)
      }}
      emojiStyle={EmojiStyle.NATIVE}
      theme={dark ? Theme.DARK : Theme.LIGHT}
      suggestedEmojisMode={SuggestionMode.RECENT}
      autoFocusSearch={false}
      lazyLoadEmojis
      previewConfig={{ showPreview: false }}
      width={width}
      height={height}
    />
  )
}
