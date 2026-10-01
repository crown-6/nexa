'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { setWallpaper, resetAllChatWallpapers } from '@/app/chat/actions'
import WallpaperLayer, { primeWallpaperUrl, useWallpaperUrl, announceWallpaperChange } from '@/app/chat/wallpaper-layer'
import { PRESETS, DEFAULT_BRIGHTNESS, MIN_BRIGHTNESS, MAX_BRIGHTNESS, parseWallpaper, resolveWallpaper, type WallpaperSetting } from '@/app/chat/wallpaper-utils'
import { ConfirmDialog } from '@/app/chat/[id]/dialogs'

type Tab = 'solid' | 'art' | 'city' | 'nature' | 'custom'

const TABS: { id: Tab, label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'art', label: 'Art' },
  { id: 'city', label: 'City' },
  { id: 'nature', label: 'Nature' },
  { id: 'custom', label: 'Custom' },
]

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

function tabFor(value: string | null): Tab {
  const parsed = parseWallpaper(value)
  if (parsed?.type === 'preset') return parsed.name.split('-')[0] as Tab
  if (parsed?.type === 'custom') return 'custom'
  return 'solid'
}

const selectedRing = 'ring-2 ring-offset-2 ring-[#0B8A68] dark:ring-[#22C79A] ring-offset-white dark:ring-offset-[#0E1318]'

function Check() {
  return (
    <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] flex items-center justify-center shadow">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
    </span>
  )
}

function CustomThumb({ value }: { value: string }) {
  const url = useWallpaperUrl(value)
  if (!url) return <div className="w-full h-full bg-black/10 dark:bg-white/10 animate-pulse" />
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="Your uploaded wallpaper" className="w-full h-full object-cover" />
}

// A small picture of any wallpaper value, using thumbnails for presets.
function WallpaperThumb({ value }: { value: string | null }) {
  const parsed = parseWallpaper(value)
  if (!parsed) return <div className="w-full h-full bg-[#F6F7F5] dark:bg-[#0E1318]" />
  if (parsed.type === 'solid') return <div className="w-full h-full" style={{ backgroundColor: parsed.color }} />
  if (parsed.type === 'preset') {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/wallpapers/${parsed.name}-thumb.webp`} alt="" loading="lazy" className="w-full h-full object-cover" />
  }
  return <CustomThumb value={value!} />
}

export default function WallpaperPicker({
  userId,
  conversationId,
  chatName,
  initialValue,
  initialBrightness,
  defaultSetting,
  returnTo,
}: {
  userId: string
  conversationId: string | null
  chatName: string | null
  initialValue: string | null
  initialBrightness: number
  // The profile default a chat inherits from; null when editing the default itself.
  defaultSetting: WallpaperSetting | null
  returnTo: string
}) {
  const router = useRouter()
  const [selected, setSelected] = useState<string | null>(initialValue)
  const [brightness, setBrightness] = useState(initialBrightness)
  const [tab, setTab] = useState<Tab>(tabFor(initialValue))
  const [solids, setSolids] = useState<{ name: string, value: string }[]>([])
  const [customValue, setCustomValue] = useState<string | null>(
    parseWallpaper(initialValue)?.type === 'custom' ? initialValue : null
  )
  const [pendingUpload, setPendingUpload] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetMessage, setResetMessage] = useState<string | null>(null)

  useEffect(() => {
    fetch('/wallpapers/solids.json')
      .then(res => res.json())
      .then(setSolids)
      .catch(err => console.error('Could not load solid colours:', err))
  }, [])

  const forChat = conversationId !== null
  const inheriting = forChat && selected === null
  const defaultValue = defaultSetting?.wallpaper ?? null

  // What this choice resolves to, using the same rule as the chat itself.
  const preview = forChat
    ? resolveWallpaper({ wallpaper: selected, wallpaper_brightness: inheriting ? null : brightness }, defaultSetting)
    : resolveWallpaper(null, { wallpaper: selected, wallpaper_brightness: brightness })
  const previewType = parseWallpaper(preview.value)?.type
  const showBrightness = previewType === 'preset' || previewType === 'custom'

  const changeBrightness = (value: number) => {
    // A chat that is inheriting gets its own setting the moment its
    // brightness changes: copy the default in, so the override is explicit.
    if (inheriting) setSelected(defaultValue)
    setBrightness(value)
  }

  const tileClass = (isSelected: boolean) =>
    `relative overflow-hidden rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B8A68] dark:focus-visible:ring-[#22C79A] ${isSelected ? selectedRing : ''}`

  const handleFile = async (file: File) => {
    setUploadError(null)
    if (!file.type.startsWith('image/')) {
      setUploadError("That file isn't an image. Choose a JPEG, PNG, WebP or GIF.")
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError(`That image is ${(file.size / (1024 * 1024)).toFixed(1)} MB. The limit is 10 MB.`)
      return
    }

    setIsUploading(true)
    const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '-')
    const path = `${userId}/${crypto.randomUUID()}-${safeName}`
    const supabase = createClient()
    const { error } = await supabase.storage.from('wallpapers').upload(path, file, { contentType: file.type })
    setIsUploading(false)

    if (error) {
      console.error('Wallpaper upload failed:', error)
      setUploadError('Could not upload that image. Please try again.')
      return
    }

    // An earlier upload from this visit that was never applied is no longer needed.
    if (pendingUpload) supabase.storage.from('wallpapers').remove([pendingUpload])

    primeWallpaperUrl(path, URL.createObjectURL(file))
    const value = `custom:${path}`
    setPendingUpload(path)
    setCustomValue(value)
    setSelected(value)
  }

  const leave = () => {
    if (window.history.length > 1) router.back()
    else router.replace(returnTo)
  }

  const cancel = () => {
    if (pendingUpload) createClient().storage.from('wallpapers').remove([pendingUpload])
    leave()
  }

  const apply = async () => {
    setIsSaving(true)
    setSaveError(null)
    const result = await setWallpaper({ value: selected, brightness, conversationId })
    if (result.error) {
      setSaveError(result.error)
      setIsSaving(false)
      return
    }
    announceWallpaperChange()
    // Replace rather than go back, so the page we return to is fetched fresh.
    router.replace(returnTo)
  }

  const resetAll = async () => {
    const result = await resetAllChatWallpapers()
    if (result.error) throw new Error(result.error)
    const count = result.count ?? 0
    setResetMessage(
      count === 0
        ? 'All your chats were already using your default wallpaper.'
        : `${count} ${count === 1 ? 'chat was' : 'chats were'} reset to your default wallpaper.`
    )
    announceWallpaperChange()
    router.refresh()
  }

  // In a chat, the first tile in every grid puts the chat back on the default.
  const defaultTile = forChat && (
    <button
      onClick={() => setSelected(null)}
      aria-label="Use my default wallpaper"
      className={`${tileClass(inheriting)} w-full h-full border border-black/10 dark:border-white/10`}
    >
      <WallpaperThumb value={defaultValue} />
      <span className="absolute inset-x-0 bottom-0 py-0.5 text-[11px] font-medium text-white bg-black/50">
        {defaultValue ? 'Default' : 'None'}
      </span>
      {inheriting && <Check />}
    </button>
  )

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto">
        <div className="w-full max-w-2xl mx-auto p-4">
          <h1 className="text-2xl font-bold font-display mt-2">
            {forChat ? 'Wallpaper for this chat' : 'Chat wallpaper'}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 mb-5">
            {forChat
              ? `This only changes your chat${chatName ? ` with ${chatName}` : ''}. Your other chats keep their wallpaper, and only you see it.`
              : 'Your default for every chat. Chats you give their own wallpaper keep it. Only you see it.'}
          </p>

          {/* a) Live preview */}
          <div className="relative mx-auto w-[240px] max-w-full h-[400px] rounded-[2rem] border-4 border-gray-300 dark:border-gray-700 overflow-hidden bg-[#F6F7F5] dark:bg-[#0E1318] shadow-sm">
            <WallpaperLayer value={preview.value} brightness={preview.brightness} />
            <div className="relative h-full flex flex-col justify-end space-y-2 p-3 text-[13px] leading-snug">
              <div className="self-start max-w-[80%] px-3 py-1.5 rounded-2xl bg-white dark:bg-[#0B0F14] border border-gray-200 dark:border-gray-800 text-[#0B0F14] dark:text-[#F6F7F5]">
                Are you free later?
              </div>
              <div className="self-end max-w-[80%] px-3 py-1.5 rounded-2xl bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14]">
                Yes, after six
              </div>
              <div className="self-start max-w-[80%] px-3 py-1.5 rounded-2xl bg-white dark:bg-[#0B0F14] border border-gray-200 dark:border-gray-800 text-[#0B0F14] dark:text-[#F6F7F5]">
                Great. Let&apos;s meet at the usual place and walk from there.
              </div>
            </div>
          </div>

          {/* b) Brightness */}
          {showBrightness && (
            <div className="mt-5">
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="wallpaper-brightness" className="text-sm font-medium">Brightness</label>
                <div className="flex items-center space-x-3 text-sm">
                  <span className="tabular-nums text-gray-600 dark:text-gray-400">{brightness}%</span>
                  <button
                    type="button"
                    onClick={() => setBrightness(DEFAULT_BRIGHTNESS)}
                    className="text-[#0B8A68] dark:text-[#22C79A] hover:underline"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <input
                id="wallpaper-brightness"
                type="range"
                min={MIN_BRIGHTNESS}
                max={MAX_BRIGHTNESS}
                step={5}
                value={brightness}
                onChange={e => changeBrightness(Number(e.target.value))}
                className="w-full accent-[#0B8A68] dark:accent-[#22C79A]"
              />
            </div>
          )}

          {/* c) Tabs */}
          <div role="tablist" className="mt-6 flex overflow-x-auto border-b border-gray-200 dark:border-gray-800">
            {TABS.map(t => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${
                  tab === t.id
                    ? 'border-[#0B8A68] dark:border-[#22C79A] text-[#0B8A68] dark:text-[#22C79A]'
                    : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div role="tabpanel" className="py-4">
            {tab === 'solid' && (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-3">
                {forChat ? (
                  <div className="aspect-square flex">{defaultTile}</div>
                ) : (
                  <button
                    onClick={() => setSelected(null)}
                    aria-label="No wallpaper"
                    className={`${tileClass(selected === null)} aspect-square border border-dashed border-gray-300 dark:border-gray-700 flex items-center justify-center text-xs font-medium text-gray-500`}
                  >
                    None
                    {selected === null && <Check />}
                  </button>
                )}
                {solids.map(s => {
                  const value = `solid:${s.value}`
                  return (
                    <button
                      key={s.value}
                      onClick={() => setSelected(value)}
                      aria-label={s.name}
                      title={s.name}
                      className={`${tileClass(selected === value)} aspect-square border border-black/10 dark:border-white/10`}
                      style={{ backgroundColor: s.value }}
                    >
                      {selected === value && <Check />}
                    </button>
                  )
                })}
              </div>
            )}

            {(tab === 'art' || tab === 'city' || tab === 'nature') && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {forChat && <div className="aspect-[3/4] flex">{defaultTile}</div>}
                {PRESETS[tab].map(name => {
                  const value = `preset:${name}`
                  return (
                    <button
                      key={name}
                      onClick={() => setSelected(value)}
                      aria-label={name}
                      className={`${tileClass(selected === value)} aspect-[3/4] bg-black/5 dark:bg-white/5`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/wallpapers/${name}-thumb.webp`} alt="" loading="lazy" className="w-full h-full object-cover" />
                      {selected === value && <Check />}
                    </button>
                  )
                })}
              </div>
            )}

            {tab === 'custom' && (
              <div className="flex flex-col items-start space-y-4">
                {customValue && (
                  <button
                    onClick={() => setSelected(customValue)}
                    aria-label="Your uploaded wallpaper"
                    className={`${tileClass(selected === customValue)} w-28 aspect-[3/4] bg-black/5 dark:bg-white/5`}
                  >
                    <CustomThumb value={customValue} />
                    {selected === customValue && <Check />}
                  </button>
                )}
                <label className={`inline-flex items-center px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-sm font-medium cursor-pointer hover:bg-gray-50 dark:hover:bg-[#1A2128] ${isUploading ? 'opacity-50 pointer-events-none' : ''}`}>
                  {isUploading ? 'Uploading...' : customValue ? 'Choose a different image' : 'Choose an image'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={isUploading}
                    onChange={e => {
                      const file = e.target.files?.[0]
                      if (file) handleFile(file)
                      e.target.value = ''
                    }}
                  />
                </label>
                <p className="text-xs text-gray-500">Images only, up to 10 MB.</p>
                {uploadError && <p className="text-sm text-red-600 dark:text-red-400">{uploadError}</p>}
              </div>
            )}
          </div>

          {!forChat && (
            <div className="border-t border-gray-200 dark:border-gray-800 pt-4 pb-2">
              <button
                onClick={() => { setResetMessage(null); setConfirmReset(true) }}
                className="text-sm font-medium text-red-600 dark:text-red-400 hover:underline"
              >
                Reset all chat wallpapers to default
              </button>
              <p className="text-xs text-gray-500 mt-1">Chats you gave their own wallpaper go back to this one.</p>
              {resetMessage && <p className="text-sm text-gray-700 dark:text-gray-300 mt-2">{resetMessage}</p>}
            </div>
          )}
        </div>
      </div>

      {confirmReset && (
        <ConfirmDialog
          title="Reset all chat wallpapers?"
          message="Every chat you gave its own wallpaper will go back to your default wallpaper and brightness. This only changes what you see."
          confirmLabel="Reset all"
          destructive
          onConfirm={resetAll}
          onClose={() => setConfirmReset(false)}
        />
      )}

      {/* d) Apply and Cancel */}
      <div className="flex-shrink-0 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-[#0B0F14] p-4">
        <div className="w-full max-w-2xl mx-auto">
          {saveError && <p className="text-sm text-red-600 dark:text-red-400 mb-2">{saveError}</p>}
          <div className="flex justify-end space-x-2">
            <button
              onClick={cancel}
              disabled={isSaving}
              className="px-5 py-2 text-sm font-medium rounded-lg hover:bg-gray-100 dark:hover:bg-[#1A2128] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={apply}
              disabled={isSaving || isUploading}
              className="px-5 py-2 text-sm font-medium rounded-lg bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] hover:opacity-90 disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : 'Apply'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
