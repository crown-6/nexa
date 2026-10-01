'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { parseWallpaper, DEFAULT_BRIGHTNESS } from './wallpaper-utils'

// Signed URLs for custom wallpapers, kept for as long as the page is open
// so moving between chats does not request a new one each time.
const signedUrls = new Map<string, Promise<string | null>>()

function signedUrlFor(path: string) {
  let url = signedUrls.get(path)
  if (!url) {
    url = createClient()
      .storage.from('wallpapers')
      .createSignedUrl(path, 60 * 60 * 24)
      .then(({ data }) => data?.signedUrl ?? null)
    signedUrls.set(path, url)
  }
  return url
}

// Lets the picker show a fresh upload from a local object URL.
export function primeWallpaperUrl(path: string, url: string) {
  signedUrls.set(path, Promise.resolve(url))
}

export function useWallpaperUrl(value: string | null) {
  const parsed = parseWallpaper(value)
  const customPath = parsed?.type === 'custom' ? parsed.path : null
  const [custom, setCustom] = useState<{ path: string, url: string | null } | null>(null)

  useEffect(() => {
    if (!customPath) return
    let cancelled = false
    signedUrlFor(customPath).then(url => {
      if (!cancelled) setCustom({ path: customPath, url })
    })
    return () => { cancelled = true }
  }, [customPath])

  if (!parsed) return null
  if (parsed.type === 'preset') return `/wallpapers/${parsed.name}.webp`
  if (parsed.type === 'custom') return custom?.path === parsed.path ? custom.url : null
  return null
}

// The wallpaper as its own layer. The parent positions it; it never scrolls
// with the messages. Solid colours ignore brightness.
export default function WallpaperLayer({ value, brightness, className = '' }: {
  value: string | null
  brightness: number | null
  className?: string
}) {
  const parsed = parseWallpaper(value)
  const imageUrl = useWallpaperUrl(value)

  if (!parsed) return null

  if (parsed.type === 'solid') {
    return <div aria-hidden className={`absolute inset-0 pointer-events-none ${className}`} style={{ backgroundColor: parsed.color }} />
  }

  if (!imageUrl) return null

  return (
    <div
      aria-hidden
      className={`absolute inset-0 pointer-events-none ${className}`}
      style={{
        backgroundImage: `url("${imageUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        filter: `brightness(${brightness ?? DEFAULT_BRIGHTNESS}%)`,
      }}
    />
  )
}

// Tells every other open Nexa tab in this browser that a wallpaper changed,
// so open chats can re-read theirs. Other devices pick it up on focus,
// when the chat layout already refreshes.
const CHANGE_CHANNEL = 'nexa-wallpaper'

export function announceWallpaperChange() {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(CHANGE_CHANNEL)
  channel.postMessage('changed')
  channel.close()
}

export function useWallpaperChanges(onChange: () => void) {
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel(CHANGE_CHANNEL)
    channel.onmessage = () => onChange()
    return () => channel.close()
  }, [onChange])
}
