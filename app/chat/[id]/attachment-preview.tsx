'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import Cropper, { type Area, type MediaSize } from 'react-easy-crop'
import EmojiButton from '@/app/components/emoji/EmojiButton'
import { insertAtCursor } from '@/app/components/emoji/insertAtCursor'

export type AttachmentKind = 'image' | 'video' | 'audio' | 'document'

export interface PreparedAttachment {
  blob: Blob
  name: string
  mimeType: string
  caption: string
  width?: number
  height?: number
  durationSeconds?: number
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

function rotatedSize(width: number, height: number, rotation: number) {
  const rad = (rotation * Math.PI) / 180
  return {
    width: Math.abs(Math.cos(rad) * width) + Math.abs(Math.sin(rad) * height),
    height: Math.abs(Math.sin(rad) * width) + Math.abs(Math.cos(rad) * height),
  }
}

// Checks a scaled-down copy, which keeps any partly transparent pixels
// partly transparent without reading every pixel of a large photo.
function hasTransparency(source: HTMLCanvasElement) {
  const scale = Math.min(1, 512 / Math.max(source.width, source.height))
  const probe = document.createElement('canvas')
  probe.width = Math.max(1, Math.round(source.width * scale))
  probe.height = Math.max(1, Math.round(source.height * scale))
  const ctx = probe.getContext('2d')!
  ctx.drawImage(source, 0, 0, probe.width, probe.height)
  const data = ctx.getImageData(0, 0, probe.width, probe.height).data
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true
  }
  return false
}

// Draws the image rotated, then cuts the crop out of the rotated result.
// react-easy-crop reports crop pixels relative to the rotated image.
async function renderCrop(file: File, src: string, crop: Area, rotation: number, maxDimension?: number) {
  const image = await loadImage(src)
  const box = rotatedSize(image.naturalWidth, image.naturalHeight, rotation)

  const rotated = document.createElement('canvas')
  rotated.width = Math.round(box.width)
  rotated.height = Math.round(box.height)
  const rctx = rotated.getContext('2d')!
  rctx.translate(rotated.width / 2, rotated.height / 2)
  rctx.rotate((rotation * Math.PI) / 180)
  rctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2)

  const out = document.createElement('canvas')
  // Optionally scale down, e.g. avatars, which never need full resolution.
  const scale = maxDimension ? Math.min(1, maxDimension / Math.max(crop.width, crop.height)) : 1
  out.width = Math.round(crop.width * scale)
  out.height = Math.round(crop.height * scale)
  const octx = out.getContext('2d')!
  octx.drawImage(rotated, crop.x, crop.y, crop.width, crop.height, 0, 0, out.width, out.height)

  const keepPng = file.type === 'image/png' && hasTransparency(out)
  const mimeType = keepPng ? 'image/png' : 'image/jpeg'

  if (!keepPng) {
    // JPEG has no alpha, so put any transparent areas on white rather than black.
    const flat = document.createElement('canvas')
    flat.width = out.width
    flat.height = out.height
    const fctx = flat.getContext('2d')!
    fctx.fillStyle = '#ffffff'
    fctx.fillRect(0, 0, flat.width, flat.height)
    fctx.drawImage(out, 0, 0)
    out.getContext('2d')!.drawImage(flat, 0, 0)
  }

  const blob = await new Promise<Blob | null>(resolve =>
    out.toBlob(resolve, mimeType, keepPng ? undefined : 0.9)
  )
  if (!blob) throw new Error('Could not prepare the image')

  const base = file.name.replace(/\.[^.]+$/, '') || 'photo'
  return {
    blob,
    name: `${base}.${keepPng ? 'png' : 'jpg'}`,
    mimeType,
    width: out.width,
    height: out.height,
  }
}

function FileIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  )
}

export const AVATAR_MAX_PX = 1024

export default function AttachmentPreview({
  file,
  kind,
  onCancel,
  onSend,
  avatar = false,
}: {
  file: File
  kind: AttachmentKind
  onCancel: () => void
  onSend: (prepared: PreparedAttachment) => void
  // Profile photo mode: a fixed square with a round overlay, no caption,
  // and output scaled down to AVATAR_MAX_PX.
  avatar?: boolean
}) {
  const src = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(src), [src])

  const [caption, setCaption] = useState('')
  const captionRef = useRef<HTMLInputElement>(null)
  const [isPreparing, setIsPreparing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [square, setSquare] = useState(false)
  const [mediaSize, setMediaSize] = useState<MediaSize | null>(null)
  const [cropPixels, setCropPixels] = useState<Area | null>(null)

  const [mediaMeta, setMediaMeta] = useState<{ width?: number; height?: number; durationSeconds?: number }>({})

  const onCancelRef = useRef(onCancel)
  useEffect(() => {
    onCancelRef.current = onCancel
  }, [onCancel])
  const pushedRef = useRef(false)
  const finishedRef = useRef(false)

  // An extra history entry lets the browser back button close the sheet.
  useEffect(() => {
    if (!pushedRef.current) {
      window.history.pushState(null, '')
      pushedRef.current = true
    }
    const onPop = () => {
      if (finishedRef.current) return
      finishedRef.current = true
      onCancelRef.current()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Going back removes our history entry; the popstate handler then cancels.
  const cancel = () => {
    if (finishedRef.current) return
    window.history.back()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const aspect = square || avatar
    ? 1
    : mediaSize
      ? rotation % 180 === 0
        ? mediaSize.naturalWidth / mediaSize.naturalHeight
        : mediaSize.naturalHeight / mediaSize.naturalWidth
      : 4 / 3

  // A video this browser can't play can still be sent; an image has to load to be cropped.
  const canSend =
    !isPreparing && (kind !== 'image' || (!error && mediaSize !== null && cropPixels !== null))

  const send = async () => {
    if (!canSend || finishedRef.current) return
    setIsPreparing(true)
    try {
      let prepared: PreparedAttachment
      if (kind === 'image') {
        const result = await renderCrop(file, src, cropPixels!, rotation, avatar ? AVATAR_MAX_PX : undefined)
        prepared = { ...result, caption: caption.trim() }
      } else {
        prepared = {
          blob: file,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          caption: caption.trim(),
          ...mediaMeta,
        }
      }
      finishedRef.current = true
      window.history.back()
      onSend(prepared)
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : 'Could not prepare this file')
      setIsPreparing(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0B0F14] text-[#F6F7F5]">
      <div className="flex items-center justify-between px-4 py-3 flex-shrink-0">
        <button onClick={cancel} className="px-3 py-1.5 text-sm font-medium rounded-full hover:bg-white/10">
          Cancel
        </button>
        {kind === 'image' && (
          <div className="flex items-center space-x-2">
            {!avatar && (
              <button
                onClick={() => setSquare(s => !s)}
                className={`px-3 py-1.5 text-sm font-medium rounded-full ${square ? 'bg-white/20' : 'hover:bg-white/10'}`}
              >
                Square
              </button>
            )}
            <button
              onClick={() => setRotation(r => (r + 90) % 360)}
              className="flex items-center px-3 py-1.5 text-sm font-medium rounded-full hover:bg-white/10"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1.5"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>
              Rotate
            </button>
          </div>
        )}
      </div>

      <div className="relative flex-1 min-h-0">
        {kind === 'image' && (
          <Cropper
            image={src}
            crop={crop}
            zoom={zoom}
            rotation={rotation}
            aspect={aspect}
            cropShape={avatar ? 'round' : 'rect'}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_, pixels) => setCropPixels(pixels)}
            onMediaLoaded={setMediaSize}
            mediaProps={{ onError: () => setError("This image can't be opened") }}
          />
        )}

        {kind === 'video' && (
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <video
              src={src}
              controls
              autoPlay
              playsInline
              className="max-h-full max-w-full rounded-lg"
              onLoadedMetadata={e => {
                const v = e.currentTarget
                setMediaMeta({
                  width: v.videoWidth || undefined,
                  height: v.videoHeight || undefined,
                  durationSeconds: Number.isFinite(v.duration) ? v.duration : undefined,
                })
              }}
              onError={() => setError("This video can't be played here, but you can still send it")}
            />
          </div>
        )}

        {kind === 'audio' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 space-y-6">
            <div className="w-28 h-28 rounded-full bg-white/10 flex items-center justify-center">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-[#22C79A]"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
            </div>
            <p className="text-sm font-medium text-center break-all max-w-sm">{file.name}</p>
            <audio
              src={src}
              controls
              className="w-full max-w-sm [color-scheme:dark]"
              onLoadedMetadata={e => {
                const d = e.currentTarget.duration
                setMediaMeta({ durationSeconds: Number.isFinite(d) ? d : undefined })
              }}
            />
          </div>
        )}

        {kind === 'document' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 space-y-4">
            <FileIcon className="w-28 h-28 text-[#22C79A]" />
            <p className="text-base font-medium text-center break-all max-w-sm">{file.name}</p>
            <p className="text-sm text-white/60">{formatSize(file.size)}</p>
          </div>
        )}
      </div>

      <div className="flex-shrink-0 px-4 pt-3 pb-4 space-y-3">
        {kind === 'image' && (
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={e => setZoom(Number(e.target.value))}
            aria-label="Zoom"
            className="w-full max-w-sm mx-auto block accent-[#22C79A]"
          />
        )}
        {error && <p className="text-sm text-red-400 text-center">{error}</p>}
        <div className={`flex items-center space-x-2 max-w-4xl mx-auto ${avatar ? 'justify-end' : ''}`}>
          {!avatar && (
          <>
          <EmojiButton
            onSelect={emoji => insertAtCursor(captionRef.current, caption, emoji, setCaption)}
            className="p-3 rounded-full text-white/70 hover:text-white hover:bg-white/10 focus:outline-none"
          />
          <input
            ref={captionRef}
            type="text"
            value={caption}
            onChange={e => setCaption(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                send()
              }
            }}
            placeholder="Add a caption..."
            maxLength={1000}
            className="flex-1 p-3 rounded-full bg-white/10 placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-[#22C79A]"
          />
          </>
          )}
          <button
            onClick={send}
            disabled={!canSend}
            className="px-5 py-3 bg-[#22C79A] text-[#0B0F14] font-semibold rounded-full disabled:opacity-50 hover:opacity-90 transition-opacity flex-shrink-0"
          >
            {isPreparing ? 'Preparing...' : avatar ? 'Done' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  )
}
