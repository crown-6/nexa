'use client'

import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { sendMessage, markRead, markDelivered, sendAttachment, editMessage, unblockUser, deleteForMe, deleteForEveryone, createVoiceMessage, attachVoiceNote, discardVoiceMessage, setReaction } from '@/app/chat/actions'
import { ReportDialog, DeleteMessageDialog } from './dialogs'
import WallpaperLayer, { useWallpaperChanges } from '@/app/chat/wallpaper-layer'
import EmojiButton from '@/app/components/emoji/EmojiButton'
import { insertAtCursor } from '@/app/components/emoji/insertAtCursor'
import AttachmentPreview, { formatSize, type AttachmentKind, type PreparedAttachment } from './attachment-preview'
import { useVoiceRecorder, RecordingBar, MicIcon, formatClock, type VoiceRecording } from './voice-recorder'
import VoiceNotePlayer from './voice-note'
import { MESSAGE_SELECT } from './message-query'
import { ReactionPill, QuickReactionBar, ReactorsSheet, type Reaction } from './reactions'
import MessageMenu, { type MessageMenuItem } from './message-menu'
import Avatar from '@/app/components/Avatar'
import { describeEvent, nameColour, isEventShown, type MessageEvent } from '@/app/chat/group-utils'

interface Attachment {
  id: string
  message_id: string
  conversation_id: string
  kind: 'image' | 'video' | 'audio' | 'document' | 'voice'
  storage_path: string
  original_name: string
  mime_type: string
  size_bytes: number
  width?: number
  height?: number
  duration_seconds?: number
  waveform?: number[] | null
  created_at: string
}

export interface SenderProfile {
  avatar_url: string | null
  display_name: string | null
}

interface Message {
  id: string
  conversation_id: string
  // Null on system notices, which carry an event instead.
  sender_id: string
  event?: MessageEvent | null
  body: string
  created_at: string
  edited_at?: string | null
  deleted_at?: string | null
  reply_to_id?: string | null
  message_attachments?: Attachment[]
}

interface PendingAttachment {
  id: string
  name: string
  kind: AttachmentKind | 'voice'
  progress: number
  error?: string
  durationSeconds?: number
}

const EDIT_TIME_LIMIT_MS = 15 * 60 * 1000
const COLLAPSE_MS = 200

function SingleCheck({ className }: { className?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

function DoubleCheck({ className }: { className?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M18 6 7 17l-5-5"/>
      <path d="m22 10-7.5 7.5L13 16"/>
    </svg>
  )
}

function useSignedUrl(storagePath: string, supabase: ReturnType<typeof createClient>) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    supabase.storage.from('attachments').createSignedUrl(storagePath, 3600).then(({ data }) => {
      if (data?.signedUrl) setUrl(data.signedUrl)
    })
  }, [storagePath, supabase])

  return url
}

// Images and videos are the bubble themselves: no padding, no border, and
// the time sits over the bottom of the media.
function MediaAttachment({ attachment, supabase, meta }: {
  attachment: Attachment
  supabase: ReturnType<typeof createClient>
  meta: React.ReactNode
}) {
  const url = useSignedUrl(attachment.storage_path, supabase)
  const [playing, setPlaying] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)

  const aspectRatio = attachment.width && attachment.height
    ? `${attachment.width} / ${attachment.height}`
    : undefined

  const overlay = (
    <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/50 to-transparent pointer-events-none flex items-end justify-end px-2 pb-1.5">
      {meta}
    </div>
  )

  if (!url) {
    return <div className="w-full bg-black/10 dark:bg-white/10 animate-pulse" style={{ aspectRatio: aspectRatio ?? '4 / 3' }} />
  }

  if (attachment.kind === 'image') {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="relative block">
        <img src={url} alt={attachment.original_name} className="block w-full h-auto" style={{ aspectRatio }} />
        {overlay}
      </a>
    )
  }

  return (
    <div className="relative">
      <video
        ref={videoRef}
        src={`${url}#t=0.1`}
        controls={playing}
        playsInline
        preload="metadata"
        className="block w-full h-auto bg-black"
        style={{ aspectRatio }}
        onPlay={() => setPlaying(true)}
      />
      {!playing && (
        <>
          <button
            type="button"
            aria-label="Play video"
            onClick={() => {
              setPlaying(true)
              videoRef.current?.play()
            }}
            className="absolute inset-0 flex items-center justify-center"
          >
            <span className="w-14 h-14 rounded-full bg-black/50 flex items-center justify-center">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z" /></svg>
            </span>
          </button>
          {overlay}
        </>
      )}
    </div>
  )
}

function VoiceAttachment({ attachment, supabase, isOwn, sender, meta }: {
  attachment: Attachment
  supabase: ReturnType<typeof createClient>
  isOwn: boolean
  sender: SenderProfile | undefined
  meta: React.ReactNode
}) {
  const url = useSignedUrl(attachment.storage_path, supabase)
  return (
    <VoiceNotePlayer
      url={url}
      durationSeconds={Number(attachment.duration_seconds ?? 0)}
      waveform={attachment.waveform ?? null}
      isOwn={isOwn}
      avatarUrl={sender?.avatar_url ?? null}
      name={sender?.display_name ?? null}
      meta={meta}
    />
  )
}

function FileAttachment({ attachment, supabase }: { attachment: Attachment, supabase: ReturnType<typeof createClient> }) {
  const url = useSignedUrl(attachment.storage_path, supabase)

  if (!url) return <div className="w-48 h-12 bg-black/10 dark:bg-white/10 animate-pulse rounded-lg" />

  if (attachment.kind === 'audio') {
    return <audio src={url} controls className="w-64 max-w-full dark:[color-scheme:dark]" />
  }

  return (
    <a href={url} download={attachment.original_name} target="_blank" rel="noreferrer" className="flex items-center space-x-3 p-3 rounded-lg bg-black/10 dark:bg-black/20 hover:bg-black/15 dark:hover:bg-black/30 transition-colors">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 opacity-70"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
      <div className="flex flex-col min-w-0">
        <span className="text-sm font-medium truncate">{attachment.original_name}</span>
        <span className="text-xs opacity-70">{formatSize(attachment.size_bytes)}</span>
      </div>
    </a>
  )
}

export type QuoteState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'deleted' }
  | { status: 'ok', message: Message }

const ATTACHMENT_LABELS: Record<Attachment['kind'], string> = {
  image: 'Photo',
  video: 'Video',
  audio: 'Audio',
  document: 'Document',
  voice: 'Voice note',
}

function QuoteThumb({ attachment, supabase }: { attachment: Attachment, supabase: ReturnType<typeof createClient> }) {
  const url = useSignedUrl(attachment.storage_path, supabase)
  const box = 'w-9 h-9 rounded-md flex-shrink-0 object-cover bg-black/10 dark:bg-white/10'
  if (attachment.kind === 'image' && url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className={box} />
  }
  if (attachment.kind === 'video' && url) {
    return <video src={`${url}#t=0.1`} preload="metadata" muted playsInline className={box} />
  }
  return null
}

function QuoteIcon({ kind }: { kind: Attachment['kind'] }) {
  const common = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, className: 'flex-shrink-0' }
  if (kind === 'voice') return <svg {...common}><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M19 10v1a7 7 0 0 1-14 0v-1" /></svg>
  if (kind === 'audio') return <svg {...common}><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
  if (kind === 'document') return <svg {...common}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
  if (kind === 'video') return <svg {...common}><polygon points="23 7 16 12 23 17 23 7" /><rect x="1" y="5" width="15" height="14" rx="2" /></svg>
  return <svg {...common}><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg>
}

// The quoted original, in the composer while replying and inside a reply's
// bubble. It shows only the parent's own content, never the parent's quote.
function QuoteBlock({ quote, senderLabel, variant, supabase, onClick, onCancel }: {
  quote: QuoteState
  senderLabel: string
  variant: 'composer' | 'own' | 'other'
  supabase: ReturnType<typeof createClient>
  onClick?: () => void
  onCancel?: () => void
}) {
  const onJade = variant === 'own'
  const tint = onJade ? 'bg-black/15 dark:bg-black/10' : 'bg-black/5 dark:bg-white/5'
  const bar = onJade ? 'bg-white/80 dark:bg-[#0B0F14]/60' : 'bg-[#0B8A68] dark:bg-[#22C79A]'
  const nameColour = onJade ? 'text-white dark:text-[#0B0F14]' : 'text-[#0B8A68] dark:text-[#22C79A]'
  const muted = onJade ? 'opacity-80' : 'text-gray-500 dark:text-gray-400'

  let line: React.ReactNode
  let thumb: React.ReactNode = null
  if (quote.status === 'loading') {
    line = <span className={muted}>Loading...</span>
  } else if (quote.status === 'unavailable') {
    line = <span className={`italic ${muted}`}>Message unavailable</span>
  } else if (quote.status === 'deleted') {
    line = <span className={`italic ${muted}`}>This message was deleted</span>
  } else {
    const attachment = quote.message.message_attachments?.[0]
    if (attachment) {
      thumb = <QuoteThumb attachment={attachment} supabase={supabase} />
      line = (
        <span className="flex items-center space-x-1 min-w-0">
          <QuoteIcon kind={attachment.kind} />
          <span className="truncate">{quote.message.body || ATTACHMENT_LABELS[attachment.kind]}</span>
        </span>
      )
    } else {
      line = <span className="block truncate">{quote.message.body}</span>
    }
  }

  const showName = quote.status === 'ok'
  const content = (
    <>
      <span className={`w-1 self-stretch flex-shrink-0 ${bar}`} />
      <span className="flex-1 min-w-0 px-2.5 py-1.5 text-left">
        {showName && <span className={`block text-xs font-semibold truncate ${nameColour}`}>{senderLabel}</span>}
        <span className="block text-[13px] leading-snug min-w-0">{line}</span>
      </span>
      {thumb && <span className="py-1.5 pr-1.5 flex-shrink-0">{thumb}</span>}
    </>
  )

  if (variant === 'composer') {
    return (
      <div className={`flex items-stretch rounded-2xl overflow-hidden ${tint}`}>
        {content}
        <button
          type="button"
          aria-label="Cancel reply"
          // Keep focus in the message input while cancelling.
          onMouseDown={e => e.preventDefault()}
          onClick={onCancel}
          className="px-3 flex-shrink-0 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
        </button>
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-stretch w-full min-w-[8rem] rounded-2xl overflow-hidden ${tint} hover:brightness-95 dark:hover:brightness-110 transition`}
    >
      {content}
    </button>
  )
}

const SWIPE_TRIGGER_PX = 60
const SWIPE_MAX_PX = 90

// Swipe right on a bubble (touch only) to reply; a short swipe snaps back.
// touch-action: pan-y keeps vertical scrolling with the browser.
function SwipeToReply({ enabled, onReply, children }: {
  enabled: boolean
  onReply: () => void
  children: React.ReactNode
}) {
  const [dx, setDx] = useState(0)
  const startRef = useRef<{ x: number, y: number, axis: 'h' | 'v' | null } | null>(null)

  if (!enabled) return <>{children}</>

  return (
    <div
      className="relative"
      style={{ touchAction: 'pan-y' }}
      onTouchStart={e => {
        const t = e.touches[0]
        startRef.current = { x: t.clientX, y: t.clientY, axis: null }
      }}
      onTouchMove={e => {
        const start = startRef.current
        if (!start) return
        const t = e.touches[0]
        const moveX = t.clientX - start.x
        const moveY = t.clientY - start.y
        if (start.axis === null && (Math.abs(moveX) > 10 || Math.abs(moveY) > 10)) {
          start.axis = moveX > 0 && Math.abs(moveX) > Math.abs(moveY) ? 'h' : 'v'
        }
        if (start.axis === 'h') setDx(Math.min(SWIPE_MAX_PX, Math.max(0, moveX)))
      }}
      onTouchEnd={() => {
        if (dx >= SWIPE_TRIGGER_PX) onReply()
        startRef.current = null
        setDx(0)
      }}
      onTouchCancel={() => {
        startRef.current = null
        setDx(0)
      }}
    >
      <span
        aria-hidden
        className="absolute left-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center text-gray-600 dark:text-gray-300"
        style={{ opacity: Math.min(1, dx / SWIPE_TRIGGER_PX), transform: `translateY(-50%) scale(${dx >= SWIPE_TRIGGER_PX ? 1.1 : 0.8})` }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 17 4 12 9 7" /><path d="M20 18v-2a4 4 0 0 0-4-4H4" /></svg>
      </span>
      {/* Only transformed mid-swipe: a transform at rest would make this the
          containing block for any position:fixed overlay inside the message. */}
      <div
        style={dx !== 0 ? { transform: `translateX(${dx}px)` } : undefined}
        className={dx === 0 ? 'transition-transform duration-200 ease-out motion-reduce:transition-none' : ''}
      >
        {children}
      </div>
    </div>
  )
}

function getDateLabel(date: Date, now: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const n = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  const diffMs = n.getTime() - d.getTime()
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))

  if (diffDays <= 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays > 1 && diffDays < 7) {
    return new Intl.DateTimeFormat('default', { weekday: 'long' }).format(d)
  }
  return new Intl.DateTimeFormat('default', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

export default function Thread({
  conversationId,
  initialMessages,
  currentUserId,
  initialReceipts,
  isGroup,
  conversationType,
  initialRole,
  blockedUserId,
  wallpaper,
  wallpaperBrightness,
  senderProfiles,
  initialQuotes,
  initialReactions,
}: {
  conversationId: string
  initialMessages: Message[]
  currentUserId: string
  // Each other member's last read and delivered times.
  initialReceipts: Record<string, { read: string | null, delivered: string | null }>
  isGroup: boolean
  conversationType: 'direct' | 'group' | 'channel'
  // Your role in a group or channel; null in a direct chat.
  initialRole: 'member' | 'admin' | 'owner' | null
  blockedUserId: string | null
  wallpaper: string | null
  wallpaperBrightness: number | null
  senderProfiles: Record<string, SenderProfile>
  // Replied-to messages outside the loaded page; null means the read policy
  // returned nothing, so the original is unavailable to this user.
  initialQuotes: Record<string, Message | null>
  initialReactions: Record<string, Reaction[]>
}) {
  const router = useRouter()
  const [messages, setMessages] = useState<Message[]>(initialMessages)
  const [quotes, setQuotes] = useState<Record<string, Message | null>>(initialQuotes)
  const [reactions, setReactions] = useState<Record<string, Reaction[]>>(initialReactions)
  const [reactPickerFor, setReactPickerFor] = useState<string | null>(null)
  const [reactorsFor, setReactorsFor] = useState<string | null>(null)
  const lastTapRef = useRef<{ id: string, time: number } | null>(null)
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const [pendingJumpId, setPendingJumpId] = useState<string | null>(null)
  const quoteRequestsRef = useRef<Set<string>>(new Set())
  const [body, setBody] = useState('')
  const [pendingUploads, setPendingUploads] = useState<PendingAttachment[]>([])
  const [showAttachMenu, setShowAttachMenu] = useState(false)
  const [previewFile, setPreviewFile] = useState<{ file: File, kind: AttachmentKind } | null>(null)
  const [reportTarget, setReportTarget] = useState<{ messageId: string, senderId: string } | null>(null)
  const closeReport = useCallback(() => setReportTarget(null), [])
  const [isUnblocking, setIsUnblocking] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Message | null>(null)
  const [hidingIds, setHidingIds] = useState<Set<string>>(new Set())

  // A new default wallpaper set in another tab re-reads this chat's wallpaper.
  const refreshPage = useCallback(() => router.refresh(), [router])
  useWallpaperChanges(refreshPage)
  const closeDelete = useCallback(() => setDeleteTarget(null), [])
  const bottomRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLInputElement>(null)
  
  const [receipts, setReceipts] = useState(initialReceipts)
  const isChannel = conversationType === 'channel'
  // Kept live from your own member row, so being made an admin brings the
  // composer back without a reload.
  const [role, setRole] = useState(initialRole)
  // In a channel only admins post. The database enforces it; this just
  // avoids offering what would be refused.
  const canPost = !isChannel || role === 'admin' || role === 'owner'
  // Ticks follow the member who is furthest behind, so a message only reads
  // as read once every other member has read it. The page's current member
  // list decides who counts, so people who left stop holding ticks back.
  const earliest = (key: 'read' | 'delivered') => {
    let min: string | null = null
    for (const userId of Object.keys(initialReceipts)) {
      const value = receipts[userId]?.[key] ?? initialReceipts[userId][key]
      if (!value) return null
      if (!min || new Date(value).getTime() < new Date(min).getTime()) min = value
    }
    return min
  }
  const otherReadAt = earliest('read')
  const otherDeliveredAt = earliest('delivered')
  
  const [now, setNow] = useState(new Date())

  const [floatingDate, setFloatingDate] = useState<string | null>(null)
  const [isScrolling, setIsScrolling] = useState(false)
  const isAutoScrolling = useRef(false)
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const scrollRafRef = useRef<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  // The one open message menu: which message, and what it is anchored to.
  const [menuFor, setMenuFor] = useState<{ id: string, anchor: DOMRect } | null>(null)
  const closeMenu = useCallback(() => setMenuFor(null), [])
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const longPressTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  const supabaseRef = useRef(createClient())
  const supabase = supabaseRef.current

  const messagesById = useMemo(() => new Map(messages.map(m => [m.id, m])), [messages])

  const resolveQuote = (id: string): QuoteState => {
    const original = messagesById.get(id) ?? quotes[id]
    if (original === undefined) return id in quotes ? { status: 'unavailable' } : { status: 'loading' }
    if (original === null) return { status: 'unavailable' }
    if (original.deleted_at) return { status: 'deleted' }
    return { status: 'ok', message: original }
  }

  const quoteSenderLabel = (quote: QuoteState) =>
    quote.status === 'ok'
      ? quote.message.sender_id === currentUserId ? 'You' : senderProfiles[quote.message.sender_id]?.display_name || 'Unknown'
      : ''

  // Look up replied-to messages that are not on screen, with the same query
  // the list uses. Hidden, blocked or cleared originals come back as nothing.
  useEffect(() => {
    const wanted = new Set(messages.map(m => m.reply_to_id).filter((id): id is string => !!id))
    if (replyTo) wanted.add(replyTo.id)
    const missing = [...wanted].filter(id => !messagesById.has(id) && !(id in quotes) && !quoteRequestsRef.current.has(id))
    if (missing.length === 0) return
    missing.forEach(id => quoteRequestsRef.current.add(id))
    supabase
      .from('messages')
      .select(MESSAGE_SELECT)
      .in('id', missing)
      .then(({ data }) => {
        setQuotes(prev => {
          const next = { ...prev }
          missing.forEach(id => {
            next[id] = (data as Message[] | null)?.find(m => m.id === id) ?? null
            quoteRequestsRef.current.delete(id)
          })
          return next
        })
      })
  }, [messages, messagesById, quotes, replyTo, supabase])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(timer)
  }, [])

  const renderItems = useMemo(() => {
    const items: (Message | { type: 'separator', label: string, id: string })[] = []
    let lastLabel = ''
    // In groups, a run of messages from one sender shows the name and avatar once.
    let previousSender: string | null = null

    messages.forEach(msg => {
      if (msg.deleted_at && msg.sender_id !== currentUserId) return
      // A message with no text and no attachment yet is an attachment still
      // on its way, or a voice note whose upload failed and is being removed.
      // System notices have neither but carry an event.
      if (!msg.event && !msg.deleted_at && !msg.body && !(msg.message_attachments && msg.message_attachments.length > 0)) return
      if (msg.event && !isEventShown(msg.event, conversationType)) return
      const label = getDateLabel(new Date(msg.created_at), now)
      if (label !== lastLabel) {
        items.push({ type: 'separator', label, id: `sep-${msg.id}` })
        lastLabel = label
        previousSender = null
      }
      const startsRun = !msg.event && msg.sender_id !== previousSender
      previousSender = msg.event ? null : msg.sender_id
      items.push({ ...msg, dateLabel: label, startsRun } as any)
    })

    if (pendingUploads.length > 0) {
      const label = 'Today'
      if (label !== lastLabel) {
        items.push({ type: 'separator', label, id: `sep-pending` })
        lastLabel = label
      }
    }

    return items
  }, [messages, pendingUploads, now, currentUserId, conversationType])

  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current)
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current)
    }
  }, [])

  // Scroll down only when something new lands at the bottom, so hiding or
  // editing a message higher up does not yank the view away.
  const lastMessageId = messages[messages.length - 1]?.id
  useEffect(() => {
    isAutoScrolling.current = true
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    const timer = setTimeout(() => {
      isAutoScrolling.current = false
    }, 1000)
    return () => clearTimeout(timer)
  }, [lastMessageId, pendingUploads.length])

  const handleScroll = () => {
    if (isAutoScrolling.current) return

    setIsScrolling(true)
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current)
    scrollTimeoutRef.current = setTimeout(() => {
      setIsScrolling(false)
    }, 1500)

    if (scrollRafRef.current === null) {
      scrollRafRef.current = requestAnimationFrame(() => {
        if (listRef.current) {
          const elements = listRef.current.querySelectorAll('[data-date]')
          const containerTop = listRef.current.getBoundingClientRect().top
          let topDate = null
          for (let i = 0; i < elements.length; i++) {
            const rect = elements[i].getBoundingClientRect()
            if (rect.bottom > containerTop + 10) {
              topDate = elements[i].getAttribute('data-date')
              break
            }
          }
          if (topDate) {
            setFloatingDate(prev => prev !== topDate ? topDate : prev)
          }
        }
        scrollRafRef.current = null
      })
    }
  }

  const handleUserInteraction = () => {
    isAutoScrolling.current = false
  }

  useEffect(() => {
    if (document.hasFocus()) {
      markRead(conversationId)
    } else {
      markDelivered(conversationId)
    }

    const onFocus = () => markRead(conversationId)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [conversationId])

  const restoreMessage = (msg: Message) => {
    setMessages(prev => {
      const others = prev.filter(m => m.id !== msg.id)
      return [...others, msg].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    })
  }

  // Hiding is local to this user: a message_hides row, nothing sent to anyone
  // else. The message collapses first so the list closes the gap smoothly.
  const handleDeleteForMe = async (msg: Message) => {
    setDeleteTarget(null)
    setHidingIds(prev => new Set(prev).add(msg.id))
    const request = deleteForMe(msg.id)

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    await new Promise(resolve => setTimeout(resolve, reduceMotion ? 0 : COLLAPSE_MS))
    setMessages(prev => prev.filter(m => m.id !== msg.id))
    setHidingIds(prev => {
      const next = new Set(prev)
      next.delete(msg.id)
      return next
    })

    const result = await request
    if (result.error) {
      restoreMessage(msg)
      alert(result.error)
    }
  }

  const handleDeleteForEveryone = async (msg: Message) => {
    setDeleteTarget(null)
    setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, body: '', deleted_at: new Date().toISOString(), message_attachments: [] } : m))
    const result = await deleteForEveryone(msg.id)
    if (result.error) {
      restoreMessage(msg)
      alert(result.error)
    }
  }

  const saveEdit = async (msg: Message) => {
    const trimmed = editingText.trim()
    if (!trimmed || trimmed === msg.body) {
      setEditingMessageId(null)
      return
    }
    
    setIsSavingEdit(true)
    try {
      // Optimistic update
      setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, body: trimmed, edited_at: new Date().toISOString() } : m))
      setEditingMessageId(null)
      
      await editMessage(msg.id, trimmed)
    } catch (err: any) {
      console.error(err)
      alert(err.message || 'Failed to edit message')
      // Revert optimistic update by triggering a refresh or just letting realtime fix it
    } finally {
      setIsSavingEdit(false)
    }
  }

  useEffect(() => {
    const msgChannel = supabase
      .channel(`messages:${conversationId}`)
      .on('postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setMessages(prev => [...prev, payload.new as Message])
            if (payload.new.sender_id !== currentUserId) {
              if (document.hasFocus()) {
                markRead(conversationId)
              } else {
                markDelivered(conversationId)
              }
            }
          } else if (payload.eventType === 'UPDATE') {
            if (payload.new.deleted_at) {
              // Your own deleted message stays as a placeholder; anyone else's disappears.
              if (payload.new.sender_id === currentUserId) {
                setMessages(prev => prev.map(msg => msg.id === payload.new.id ? { ...msg, body: '', deleted_at: payload.new.deleted_at, message_attachments: [] } : msg))
              } else {
                setMessages(prev => prev.filter(msg => msg.id !== payload.new.id))
              }
            } else {
              setMessages(prev => prev.map(msg => msg.id === payload.new.id ? { ...msg, body: payload.new.body, edited_at: payload.new.edited_at } : msg))
            }
          }
        })
      .subscribe((status) => console.log(`messages:${conversationId} channel:`, status))

    const receiptsChannel = supabase
      .channel(`receipts:${conversationId}`)
      .on('postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversation_members',
          filter: `conversation_id=eq.${conversationId}`
        },
        (payload) => {
          if (payload.new.user_id === currentUserId && payload.new.role) {
            setRole(payload.new.role)
          }
          if (payload.new.user_id !== currentUserId) {
            setReceipts(prev => ({
              ...prev,
              [payload.new.user_id]: { read: payload.new.last_read_at, delivered: payload.new.last_delivered_at },
            }))
          }
        })
      .subscribe((status) => console.log(`receipts:${conversationId} channel:`, status))
      
    const attachChannel = supabase
      .channel(`attachments:${conversationId}`)
      .on('postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'message_attachments',
          filter: `conversation_id=eq.${conversationId}`
        },
        (payload) => {
          setMessages(prev => prev.map(msg => 
            msg.id === payload.new.message_id 
              ? { ...msg, message_attachments: [...(msg.message_attachments || []), payload.new as Attachment] }
              : msg
          ))
        })
      .subscribe((status) => console.log(`attachments:${conversationId} channel:`, status))

    const putReaction = (row: { message_id: string, user_id: string, emoji: string }) => {
      setReactions(prev => ({
        ...prev,
        [row.message_id]: [...(prev[row.message_id] ?? []).filter(r => r.user_id !== row.user_id), { user_id: row.user_id, emoji: row.emoji }],
      }))
    }
    const reactionFilter = `conversation_id=eq.${conversationId}`
    const reactionsChannel = supabase
      .channel(`reactions:${conversationId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_reactions', filter: reactionFilter },
        payload => putReaction(payload.new as { message_id: string, user_id: string, emoji: string }))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'message_reactions', filter: reactionFilter },
        payload => putReaction(payload.new as { message_id: string, user_id: string, emoji: string }))
      // Delete events only carry the primary key, so Supabase cannot filter
      // them by conversation. Ignore any for messages that are not here.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'message_reactions' },
        payload => {
          const { message_id, user_id } = payload.old as { message_id?: string, user_id?: string }
          if (!message_id || !user_id) return
          setReactions(prev => {
            if (!prev[message_id]) return prev
            return { ...prev, [message_id]: prev[message_id].filter(r => r.user_id !== user_id) }
          })
        })
      .subscribe((status) => console.log(`reactions:${conversationId} channel:`, status))

    return () => {
      supabase.removeChannel(msgChannel)
      supabase.removeChannel(receiptsChannel)
      supabase.removeChannel(attachChannel)
      supabase.removeChannel(reactionsChannel)
    }
  }, [conversationId, currentUserId, supabase])

  // Sets your reaction, or removes it when you pick the one you already have.
  // The change shows at once and is rolled back if the save fails.
  const react = async (messageId: string, emoji: string | null) => {
    const before = reactions[messageId] ?? []
    const mine = before.find(r => r.user_id === currentUserId)
    const next = emoji !== null && mine?.emoji === emoji ? null : emoji
    const others = before.filter(r => r.user_id !== currentUserId)
    setReactions(prev => ({ ...prev, [messageId]: next ? [...others, { user_id: currentUserId, emoji: next }] : others }))

    const result = await setReaction(messageId, next)
    if (result.error) {
      setReactions(prev => ({ ...prev, [messageId]: before }))
      alert(result.error)
    }
  }

  const startReply = (msg: Message) => {
    setMenuFor(null)
    setReplyTo(msg)
    requestAnimationFrame(() => composerRef.current?.focus())
  }

  const flashMessage = (id: string) => {
    const el = listRef.current?.querySelector(`[data-message-id="${id}"]`)
    if (!el) return false
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlightId(id)
    setTimeout(() => setHighlightId(current => (current === id ? null : current)), 1000)
    return true
  }

  // Scrolls to a replied-to message and flashes it. If it is older than what
  // is loaded, the messages in between are fetched first.
  const jumpToMessage = async (quote: QuoteState, id: string) => {
    if (flashMessage(id)) return
    if (quote.status !== 'ok' || messages.length === 0) return
    const oldest = messages[0]
    if (new Date(quote.message.created_at) >= new Date(oldest.created_at)) return

    const { data } = await supabase
      .from('messages')
      .select(MESSAGE_SELECT)
      .eq('conversation_id', conversationId)
      .or(`deleted_at.is.null,sender_id.eq.${currentUserId}`)
      .gte('created_at', quote.message.created_at)
      .lt('created_at', oldest.created_at)
      .order('created_at', { ascending: true })
      .limit(1000)

    if (!data || data.length === 0) return
    const { data: olderReactions } = await supabase
      .from('message_reactions')
      .select('message_id, user_id, emoji')
      .in('message_id', (data as Message[]).map(m => m.id))
    setReactions(prev => {
      const next = { ...prev }
      olderReactions?.forEach(r => { next[r.message_id] = [...(next[r.message_id] ?? []), { user_id: r.user_id, emoji: r.emoji }] })
      return next
    })
    setMessages(prev => {
      const known = new Set(prev.map(m => m.id))
      return [...(data as Message[]).filter(m => !known.has(m.id)), ...prev]
    })
    setPendingJumpId(id)
  }

  // After older messages render, finish the jump.
  useEffect(() => {
    if (!pendingJumpId) return
    const frame = requestAnimationFrame(() => {
      flashMessage(pendingJumpId)
      setPendingJumpId(null)
    })
    return () => cancelAnimationFrame(frame)
  })

  const eventNames = useMemo(() => {
    const names: Record<string, string | null> = {}
    for (const [id, profile] of Object.entries(senderProfiles)) names[id] = profile.display_name
    return names
  }, [senderProfiles])

  // In a group, a received message gets its sender's name above the bubble
  // and their avatar beside it, on the first message of each run only.
  // Direct chats and your own messages are left as they are.
  const withSender = (item: Message | { type: 'separator' }, node: React.ReactNode) => {
    if ((!isGroup && !isChannel) || 'type' in item) return node
    const msg = item as Message & { startsRun?: boolean }
    if (msg.event || msg.deleted_at) return node
    if (isGroup && msg.sender_id === currentUserId) return node
    // A channel post always names the admin who posted it.
    const showSender = isChannel || msg.startsRun
    const sender = senderProfiles[msg.sender_id]
    return (
      <div className="flex items-start gap-2">
        <div className="w-8 flex-shrink-0">
          {showSender && <Avatar url={sender?.avatar_url} name={sender?.display_name} className="w-8 h-8 text-xs" />}
        </div>
        <div className="flex-1 min-w-0">
          {showSender && (
            <p className={`text-xs font-semibold mb-0.5 ml-1 truncate ${nameColour(msg.sender_id)}`}>
              {sender?.display_name || 'Someone'}
            </p>
          )}
          {node}
        </div>
      </div>
    )
  }

  // Each row sits in a one-row grid; collapsing that row to 0fr animates the
  // height away. Clipping is only applied while collapsing so message menus
  // are never cut off.
  const withCollapse = (item: { id: string }, node: React.ReactNode) => {
    const id = item.id
    const hiding = hidingIds.has(id)
    const msg = 'type' in item ? null : (item as Message)
    return (
      <div
        key={id}
        data-message-id={msg ? id : undefined}
        className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out motion-reduce:transition-none ${
          hiding ? 'grid-rows-[0fr] opacity-0 !mb-0' : 'grid-rows-[1fr]'
        }`}
      >
        <div
          className={`min-h-0 rounded-2xl transition-colors duration-700 motion-reduce:transition-none ${hiding ? 'overflow-hidden' : ''} ${
            highlightId === id ? 'bg-[#0B8A68]/20 dark:bg-[#22C79A]/20' : ''
          }`}
        >
          <SwipeToReply enabled={!!msg && !msg.deleted_at && !msg.event && canPost} onReply={() => msg && startReply(msg)}>
            {node}
          </SwipeToReply>
        </div>
      </div>
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    const text = body
    const replyToId = replyTo?.id ?? null
    setBody('')
    setReplyTo(null)
    
    if (Notification.permission === 'default') {
      Notification.requestPermission()
    }
    
    const result = await sendMessage(conversationId, text, replyToId)
    if (result?.error) {
      setVoiceError(result.error)
      setBody(current => current || text)
    }
  }

  const uploadAttachment = async (prepared: PreparedAttachment, kind: AttachmentKind) => {
    if (prepared.blob.size > 25 * 1024 * 1024) {
      alert('File must be smaller than 25MB')
      return
    }

    const uploadId = crypto.randomUUID()
    const path = `${conversationId}/${uploadId}-${prepared.name}`
    
    setPendingUploads(prev => [...prev, { id: uploadId, name: prepared.name, kind, progress: 0 }])

    let simulatedProgress = 0
    const interval = setInterval(() => {
      simulatedProgress += 10
      if (simulatedProgress <= 90) {
        setPendingUploads(prev => prev.map(p => p.id === uploadId ? { ...p, progress: simulatedProgress } : p))
      }
    }, 100)

    const { error } = await supabase.storage.from('attachments').upload(path, prepared.blob, {
      contentType: prepared.mimeType,
    })
    clearInterval(interval)

    if (error) {
      setPendingUploads(prev => prev.map(p => p.id === uploadId ? { ...p, error: error.message } : p))
      return
    }
    
    setPendingUploads(prev => prev.map(p => p.id === uploadId ? { ...p, progress: 100 } : p))

    try {
      await sendAttachment(conversationId, kind, {
        storage_path: path,
        original_name: prepared.name,
        size_bytes: prepared.blob.size,
        mime_type: prepared.mimeType,
        width: prepared.width,
        height: prepared.height,
        duration_seconds: prepared.durationSeconds,
      }, prepared.caption)
      setPendingUploads(prev => prev.filter(p => p.id !== uploadId))
    } catch (err: any) {
      setPendingUploads(prev => prev.map(p => p.id === uploadId ? { ...p, error: err.message } : p))
    }
  }

  const [voiceError, setVoiceError] = useState<string | null>(null)

  const sendVoice = useCallback(async (recording: VoiceRecording) => {
    const pendingId = crypto.randomUUID()
    setVoiceError(null)
    setPendingUploads(prev => [...prev, { id: pendingId, name: 'Voice message', kind: 'voice', progress: 0, durationSeconds: recording.durationSeconds }])
    const fail = (message: string) => {
      setPendingUploads(prev => prev.filter(p => p.id !== pendingId))
      setVoiceError(message)
    }

    const created = await createVoiceMessage(conversationId)
    if (!created.id) {
      fail(created.error ?? 'Could not send your voice note. Please try again.')
      return
    }

    const extension = recording.mimeType.includes('mp4') ? 'm4a' : recording.mimeType.includes('ogg') ? 'ogg' : 'webm'
    const path = `${conversationId}/${created.id}/${crypto.randomUUID()}.${extension}`
    const { error: uploadError } = await supabase.storage.from('attachments').upload(path, recording.blob, {
      contentType: recording.mimeType,
    })
    if (uploadError) {
      console.error('Voice note upload failed:', uploadError)
      await discardVoiceMessage(created.id)
      fail('Your voice note could not be uploaded. Please try again.')
      return
    }

    const attached = await attachVoiceNote({
      messageId: created.id,
      conversationId,
      storagePath: path,
      sizeBytes: recording.blob.size,
      mimeType: recording.mimeType,
      durationSeconds: recording.durationSeconds,
      waveform: recording.waveform,
    })
    if (attached.error) {
      await supabase.storage.from('attachments').remove([path])
      await discardVoiceMessage(created.id)
      fail(attached.error)
      return
    }

    setPendingUploads(prev => prev.filter(p => p.id !== pendingId))
  }, [conversationId, supabase])

  const recorder = useVoiceRecorder(sendVoice)
  const composerError = recorder.error ?? voiceError
  const clearComposerError = () => {
    recorder.clearError()
    setVoiceError(null)
  }

  // Choosing a file opens the preview sheet; nothing uploads until Send.
  const openPreview = (file: File, kind: AttachmentKind) => {
    setShowAttachMenu(false)

    if (file.size > 25 * 1024 * 1024) {
      alert('File must be smaller than 25MB')
      return
    }

    setPreviewFile({ file, kind })
  }

  const handleMediaSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const kind = file.type.startsWith('video/') ? 'video' : 'image'
    openPreview(file, kind)
    e.target.value = ''
  }
  
  const handleAudioSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) openPreview(file, 'audio')
    e.target.value = ''
  }

  const handleDocSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) openPreview(file, 'document')
    e.target.value = ''
  }

  return (
    <div className="flex flex-col flex-1 overflow-hidden bg-[#F6F7F5] dark:bg-[#0E1318] relative">
      {/* Sits behind the scrolling list, so it stays put while messages scroll. */}
      <WallpaperLayer value={wallpaper} brightness={wallpaperBrightness} />
      <div 
        className={`absolute top-4 left-1/2 -translate-x-1/2 z-20 pointer-events-none transition-opacity duration-300 ${
          isScrolling && floatingDate ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <span className="bg-gray-200/90 dark:bg-white/10 backdrop-blur shadow-md text-gray-600 dark:text-gray-300 text-xs font-semibold px-4 py-1.5 rounded-full border border-gray-100/50 dark:border-gray-800/50">
          {floatingDate}
        </span>
      </div>
      <div 
        className={`relative flex-1 overflow-y-auto p-4 ${isChannel ? 'space-y-6' : 'space-y-4'}`}
        ref={listRef}
        onScroll={handleScroll}
        onTouchStart={handleUserInteraction}
        onWheel={handleUserInteraction}
      >
        {renderItems.map((item) => withCollapse(item, withSender(item, (() => {
          if ('type' in item && item.type === 'separator') {
            return (
              <div key={item.id} data-date={item.label} className="flex justify-center my-4">
                <span className="bg-black/5 dark:bg-white/5 text-gray-500 dark:text-gray-400 text-xs font-medium px-3 py-1 rounded-full">
                  {item.label}
                </span>
              </div>
            )
          }

          const msg = item as Message
          if (msg.event) {
            return (
              <div key={msg.id} data-date={(msg as any).dateLabel} className="flex justify-center px-4">
                <p className="text-center text-xs text-gray-500 dark:text-gray-400 max-w-md">
                  {describeEvent(msg.event, currentUserId, eventNames, isChannel ? 'channel' : 'group')}
                </p>
              </div>
            )
          }
          const isOwn = msg.sender_id === currentUserId
          // A channel reads as a feed: every post left aligned, nobody's in jade.
          const outgoing = isOwn && !isChannel
          const msgTimeMs = new Date(msg.created_at).getTime()
          const isDeleted = !!msg.deleted_at
          const isEditing = editingMessageId === msg.id
          
          let ticks = null
          let overlayTicks = null
          // No delivery or read ticks in a channel.
          if (isOwn && !isChannel) {
            const readTime = otherReadAt ? new Date(otherReadAt).getTime() : 0
            const deliveredTime = otherDeliveredAt ? new Date(otherDeliveredAt).getTime() : 0

            if (readTime >= msgTimeMs) {
              ticks = <DoubleCheck className="text-[#4FC3F7]" />
              overlayTicks = ticks
            } else if (deliveredTime >= msgTimeMs) {
              ticks = <DoubleCheck className="text-gray-400 dark:text-gray-300" />
              overlayTicks = <DoubleCheck className="text-white/90" />
            } else {
              ticks = <SingleCheck className="text-gray-400 dark:text-gray-300" />
              overlayTicks = <SingleCheck className="text-white/90" />
            }
          }

          const quote = msg.reply_to_id && !isDeleted ? resolveQuote(msg.reply_to_id) : null
          const quoteBlock = quote && (
            <QuoteBlock
              quote={quote}
              senderLabel={quoteSenderLabel(quote)}
              variant={outgoing ? 'own' : 'other'}
              supabase={supabase}
              onClick={() => jumpToMessage(quote, msg.reply_to_id!)}
            />
          )

          const messageReactions = isDeleted ? [] : reactions[msg.id] ?? []
          const myReaction = messageReactions.find(r => r.user_id === currentUserId)?.emoji ?? null
          const side = outgoing ? 'right' : 'left'
          const reactionPill = (
            <ReactionPill reactions={messageReactions} currentUserId={currentUserId} side={side} onClick={() => setReactorsFor(msg.id)} />
          )
          const quickBar = reactPickerFor === msg.id && (
            <QuickReactionBar
              align={side}
              currentEmoji={myReaction}
              onPick={emoji => {
                setReactPickerFor(null)
                react(msg.id, emoji)
              }}
              onClose={() => setReactPickerFor(null)}
            />
          )
          // Double tap (touch) applies a thumbs up, ignoring taps on controls.
          const onBubblePointerUp = (e: React.PointerEvent) => {
            if (e.pointerType !== 'touch' || isDeleted) return
            if ((e.target as Element).closest('button, a, input, textarea, video, audio, [role="slider"]')) return
            const now = Date.now()
            const last = lastTapRef.current
            if (last && last.id === msg.id && now - last.time < 300) {
              lastTapRef.current = null
              if (myReaction !== '👍') react(msg.id, '👍')
            } else {
              lastTapRef.current = { id: msg.id, time: now }
            }
          }

          const hasMenu = !isEditing
          const menuOpen = menuFor?.id === msg.id

          // Touch has no hover, so a long press opens the menu, anchored to the bubble.
          const longPress = {
            onTouchStart: (e: React.TouchEvent) => {
              if (!hasMenu) return
              const bubble = e.currentTarget as HTMLElement
              longPressTimeoutRef.current = setTimeout(() => {
                setMenuFor({ id: msg.id, anchor: bubble.getBoundingClientRect() })
              }, 500)
            },
            onTouchEnd: () => {
              if (longPressTimeoutRef.current) clearTimeout(longPressTimeoutRef.current)
            },
            onTouchMove: () => {
              if (longPressTimeoutRef.current) clearTimeout(longPressTimeoutRef.current)
            },
          }

          // Sits in the row beside its own bubble. Shown on hover where the
          // device can hover; touch devices use the long press instead.
          const menu = hasMenu && (
            <button
              type="button"
              onClick={e => {
                const anchor = e.currentTarget.getBoundingClientRect()
                setMenuFor(current => (current?.id === msg.id ? null : { id: msg.id, anchor }))
              }}
              aria-label="Message options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className={`hidden [@media(hover:hover)]:block flex-shrink-0 self-center p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-[#1A2128] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-opacity ${
                menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
              }`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>
            </button>
          )

          const timeLabel = new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          const mediaAttachments = (msg.message_attachments || []).filter(att => att.kind === 'image' || att.kind === 'video')
          const fileAttachments = (msg.message_attachments || []).filter(att => att.kind === 'audio' || att.kind === 'document')
          const voiceAttachments = (msg.message_attachments || []).filter(att => att.kind === 'voice')
          const isVoice = voiceAttachments.length > 0

          // Inside a voice bubble the ticks sit on the bubble colour, so they
          // take the bubble's text colour rather than the grey used outside.
          let voiceMeta = null
          if (isVoice) {
            const readTime = otherReadAt ? new Date(otherReadAt).getTime() : 0
            const deliveredTime = otherDeliveredAt ? new Date(otherDeliveredAt).getTime() : 0
            voiceMeta = (
              <>
                <span className="opacity-80">{timeLabel}</span>
                {outgoing && (readTime >= msgTimeMs
                  ? <DoubleCheck className="text-[#4FC3F7]" />
                  : deliveredTime >= msgTimeMs
                    ? <DoubleCheck className="opacity-80" />
                    : <SingleCheck className="opacity-80" />)}
              </>
            )
          }

          if (isDeleted) {
            return (
              <div key={msg.id} data-date={(msg as any).dateLabel} className={`flex flex-col group ${outgoing ? 'items-end' : 'items-start'}`}>
                <div className={`flex items-end space-x-2 max-w-full ${outgoing ? 'flex-row-reverse space-x-reverse' : ''}`}>
                  <div {...longPress} className="max-w-[85%] sm:max-w-[75%] px-4 py-2 rounded-2xl border border-gray-200 dark:border-gray-800 bg-transparent">
                    <p className="italic text-[15px] text-gray-500 dark:text-gray-400">You deleted this message</p>
                  </div>
                  {menu}
                </div>
                <div className="flex items-center mt-1 mx-1">
                  <span className="text-xs text-gray-500">{timeLabel}</span>
                </div>
              </div>
            )
          }

          if (mediaAttachments.length > 0) {
            const meta = (
              <span className="flex items-center space-x-1 text-[11px] font-medium text-white">
                <span>{timeLabel}</span>
                {overlayTicks}
              </span>
            )
            return (
              <div key={msg.id} data-date={(msg as any).dateLabel} className={`flex items-center group space-x-2 ${outgoing ? 'flex-row-reverse space-x-reverse' : ''}`}>
                <div className="relative pb-3" style={{ width: '100%', maxWidth: isChannel ? 'min(480px, 100%)' : 'min(280px, 70%)' }}>
                <div
                  {...longPress}
                  onPointerUp={onBubblePointerUp}
                  className={`overflow-hidden rounded-2xl ${
                    msg.body || quoteBlock
                      ? outgoing
                        ? 'bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14]'
                        : 'bg-white dark:bg-[#0B0F14] text-[#0B0F14] dark:text-[#F6F7F5]'
                      : ''
                  }`}
                >
                  {quoteBlock && <div className="p-1">{quoteBlock}</div>}
                  {mediaAttachments.map(att => (
                    <MediaAttachment key={att.id} attachment={att} supabase={supabase} meta={meta} />
                  ))}
                  {msg.body && <p className="px-3 py-2 break-words whitespace-pre-wrap text-[15px] leading-relaxed">{msg.body}</p>}
                </div>
                {reactionPill}
                {quickBar}
                </div>
                {menu}
              </div>
            )
          }

          return (
            <div key={msg.id} data-date={(msg as any).dateLabel} className={`flex flex-col group ${outgoing ? 'items-end' : 'items-start'}`}>
              {/* A voice row spans the full width so the bubble's percentage max-width has a definite base. */}
              <div className={`flex items-end ${outgoing ? 'flex-row-reverse space-x-reverse space-x-2' : 'space-x-2'} max-w-full ${isVoice || isChannel ? 'w-full' : ''}`}>
                {/* The wrapper takes the bubble's width limits and reserves room
                    below it, so a reaction pill never widens the bubble or
                    moves the timestamp. */}
                <div className={`relative pb-3 ${isChannel ? 'w-full max-w-2xl min-w-0' : 'max-w-[85%] sm:max-w-[75%]'} ${isVoice && !isChannel ? 'w-72 min-w-0' : ''}`}>
                <div
                  className={`px-4 py-2 rounded-2xl ${isVoice ? 'overflow-hidden' : ''} ${
                    outgoing
                      ? 'bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14]'
                      : 'bg-white dark:bg-[#0B0F14] border border-gray-200 dark:border-gray-800 text-[#0B0F14] dark:text-[#F6F7F5]'
                  }`}
                  {...longPress}
                  onPointerUp={onBubblePointerUp}
                >
                  {isEditing ? (
                    <div className="flex flex-col space-y-2 min-w-[200px] w-full max-w-[calc(100vw-80px)]">
                      <textarea
                        value={editingText}
                        onChange={e => setEditingText(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Escape') setEditingMessageId(null)
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault()
                            saveEdit(msg)
                          }
                        }}
                        disabled={isSavingEdit}
                        className="bg-black/10 dark:bg-black/20 text-inherit p-2 rounded resize-none outline-none w-full text-[15px]"
                        rows={3}
                        autoFocus
                        onFocus={(e) => {
                          const val = e.target.value
                          e.target.value = ''
                          e.target.value = val
                        }}
                      />
                      <div className="flex justify-end space-x-2 text-xs">
                        <button onClick={() => setEditingMessageId(null)} disabled={isSavingEdit} className="px-2 py-1 bg-black/10 hover:bg-black/20 rounded">Cancel</button>
                        <button onClick={() => saveEdit(msg)} disabled={isSavingEdit || !editingText.trim() || editingText === msg.body} className="px-2 py-1 bg-white/20 hover:bg-white/30 rounded font-bold disabled:opacity-50 transition-opacity">Save</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {quoteBlock && <div className="-mx-2 mb-1.5">{quoteBlock}</div>}
                      {voiceAttachments.map(att => (
                        <VoiceAttachment key={att.id} attachment={att} supabase={supabase} isOwn={outgoing} sender={senderProfiles[msg.sender_id]} meta={voiceMeta} />
                      ))}
                      {fileAttachments.length > 0 && (
                        <div className={`flex flex-col space-y-2 ${msg.body ? 'mb-2' : ''}`}>
                          {fileAttachments.map(att => (
                            <FileAttachment key={att.id} attachment={att} supabase={supabase} />
                          ))}
                        </div>
                      )}
                      {msg.body && <p className="break-words whitespace-pre-wrap text-[15px] leading-relaxed">{msg.body}</p>}
                    </>
                  )}
                </div>
                {reactionPill}
                {quickBar}
                </div>

                {menu}
              </div>

              {!isVoice && (
                <div className="flex items-center mt-1 mx-1 space-x-1">
                  {msg.edited_at && <span className="text-[10px] text-gray-400 font-medium uppercase mr-1">Edited</span>}
                  <span className="text-xs text-gray-500">
                    {timeLabel}
                  </span>
                  {isOwn && ticks && <span className="ml-1">{ticks}</span>}
                </div>
              )}
            </div>
          )
        })())))}
        
        {pendingUploads.map(upload => upload.kind === 'voice' ? (
           <div key={upload.id} data-date="Today" className="flex flex-col items-end">
              <div className="max-w-[85%] sm:max-w-[75%] px-4 py-3 rounded-2xl bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] opacity-70">
                <div className="flex items-center space-x-3 text-sm">
                  {upload.error ? (
                    <span className="font-bold">Voice note failed</span>
                  ) : (
                    <>
                      <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin flex-shrink-0" />
                      <span>Voice message · {formatClock(upload.durationSeconds ?? 0)}</span>
                    </>
                  )}
                </div>
              </div>
           </div>
        ) : (
           <div key={upload.id} data-date="Today" className="flex flex-col items-end">
              <div className="max-w-[85%] sm:max-w-[75%] px-4 py-2 rounded-2xl bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] opacity-70">
                <div className="flex items-center space-x-2 text-sm">
                  <span className="truncate max-w-[200px]">Uploading {upload.name}...</span>
                  {upload.error ? (
                    <span className="text-red-300 font-bold whitespace-nowrap">Failed</span>
                  ) : (
                    <span className="whitespace-nowrap">{upload.progress}%</span>
                  )}
                </div>
              </div>
           </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="relative p-4 bg-white dark:bg-[#0B0F14] border-t border-gray-200 dark:border-gray-800 flex-shrink-0">
        {blockedUserId ? (
          <div className="flex items-center justify-between space-x-3 max-w-4xl mx-auto">
            <p className="text-sm text-gray-600 dark:text-gray-400">You blocked this person. Unblock to send messages.</p>
            <button
              onClick={async () => {
                setIsUnblocking(true)
                try {
                  await unblockUser(blockedUserId)
                  router.refresh()
                } catch (err) {
                  alert(err instanceof Error ? err.message : 'Could not unblock')
                } finally {
                  setIsUnblocking(false)
                }
              }}
              disabled={isUnblocking}
              className="py-1.5 px-4 bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] text-sm font-medium rounded-full hover:opacity-90 disabled:opacity-50 transition-opacity flex-shrink-0"
            >
              {isUnblocking ? 'Unblocking...' : 'Unblock'}
            </button>
          </div>
        ) : !canPost ? (
          <p className="text-center text-sm text-gray-500 dark:text-gray-400 max-w-4xl mx-auto py-1">
            Only admins can post in this channel
          </p>
        ) : recorder.status !== 'idle' ? (
          <RecordingBar recorder={recorder} />
        ) : (
        <>
        {replyTo && (
          <div className="max-w-4xl mx-auto mb-2">
            <QuoteBlock
              quote={resolveQuote(replyTo.id)}
              senderLabel={replyTo.sender_id === currentUserId ? 'You' : senderProfiles[replyTo.sender_id]?.display_name || 'Unknown'}
              variant="composer"
              supabase={supabase}
              onCancel={() => setReplyTo(null)}
            />
          </div>
        )}
        {composerError && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400 max-w-4xl mx-auto mb-2">{composerError}</p>
        )}
        <form onSubmit={handleSubmit} className="flex items-center space-x-2 max-w-4xl mx-auto">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAttachMenu(!showAttachMenu)}
              className="p-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 focus:outline-none"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
            </button>
            {showAttachMenu && (
              <>
                <div className="fixed inset-0 z-0" onClick={() => setShowAttachMenu(false)} />
                <div className="absolute bottom-14 left-0 mb-2 w-48 bg-white dark:bg-[#0B0F14] border border-gray-200 dark:border-gray-800 shadow-lg rounded-xl py-1 flex flex-col z-10 overflow-hidden">
                  <label className="flex items-center px-4 py-3 hover:bg-gray-50 dark:hover:bg-[#0E1318] cursor-pointer border-b border-gray-100 dark:border-gray-800/50">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-3 text-[#0B8A68] dark:text-[#22C79A]"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                    <span className="text-sm font-medium">Photos & Videos</span>
                    <input type="file" className="hidden" accept="image/*,video/*" onChange={handleMediaSelect} />
                  </label>
                  <label className="flex items-center px-4 py-3 hover:bg-gray-50 dark:hover:bg-[#0E1318] cursor-pointer border-b border-gray-100 dark:border-gray-800/50">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-3 text-[#0B8A68] dark:text-[#22C79A]"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
                    <span className="text-sm font-medium">Audio</span>
                    <input type="file" className="hidden" accept="audio/*" onChange={handleAudioSelect} />
                  </label>
                  <label className="flex items-center px-4 py-3 hover:bg-gray-50 dark:hover:bg-[#0E1318] cursor-pointer">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-3 text-[#0B8A68] dark:text-[#22C79A]"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                    <span className="text-sm font-medium">Document</span>
                    <input type="file" className="hidden" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip" onChange={handleDocSelect} />
                  </label>
                </div>
              </>
            )}
          </div>
          <EmojiButton
            onSelect={emoji => insertAtCursor(composerRef.current, body, emoji, setBody)}
            className="p-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 focus:outline-none"
          />
          <input
            ref={composerRef}
            type="text"
            value={body}
            onChange={(e) => {
              setBody(e.target.value)
              if (composerError) clearComposerError()
            }}
            onKeyDown={e => {
              // Escape leaves reply mode but keeps whatever has been typed.
              if (e.key === 'Escape' && replyTo) {
                e.preventDefault()
                setReplyTo(null)
              }
            }}
            placeholder="Type a message..."
            className="flex-1 p-3 border border-gray-300 dark:border-gray-700 rounded-full bg-[#F6F7F5] dark:bg-[#0E1318] focus:outline-none focus:border-[#0B8A68] dark:focus:border-[#22C79A]"
          />
          {body.trim() ? (
            <button
              type="submit"
              aria-label="Send message"
              className="p-3 bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] rounded-full hover:opacity-90 transition-opacity flex-shrink-0"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13"></line>
                <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
              </svg>
            </button>
          ) : (
            <button
              type="button"
              aria-label="Record voice note. Hold to record, or tap to record hands-free."
              onPointerDown={e => {
                clearComposerError()
                recorder.onMicPointerDown(e)
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  clearComposerError()
                  recorder.startLocked()
                }
              }}
              style={{ touchAction: 'none' }}
              className="p-3 bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] rounded-full hover:opacity-90 transition-opacity flex-shrink-0"
            >
              <MicIcon />
            </button>
          )}
        </form>
        </>
        )}
      </div>

      {previewFile && (
        <AttachmentPreview
          file={previewFile.file}
          kind={previewFile.kind}
          onCancel={() => setPreviewFile(null)}
          onSend={prepared => {
            const kind = previewFile.kind
            setPreviewFile(null)
            uploadAttachment(prepared, kind)
          }}
        />
      )}

      {menuFor && (() => {
        const msg = messagesById.get(menuFor.id)
        if (!msg) return null
        const isOwn = msg.sender_id === currentUserId
        const isDeleted = !!msg.deleted_at
        const hasAttachments = !!msg.message_attachments?.length
        const canEdit = canPost && isOwn && !isDeleted && !hasAttachments && now.getTime() - new Date(msg.created_at).getTime() < EDIT_TIME_LIMIT_MS
        const items: MessageMenuItem[] = []
        if (!isDeleted) {
          // A reply is itself a post, which a channel refuses from members.
          if (canPost) items.push({ label: 'Reply', onSelect: () => startReply(msg) })
          items.push({
            label: 'React',
            onSelect: () => setReactPickerFor(msg.id),
            icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-2"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>,
          })
        }
        if (canEdit) items.push({ label: 'Edit', onSelect: () => { setEditingMessageId(msg.id); setEditingText(msg.body) } })
        if (!isOwn) items.push({ label: 'Report', destructive: true, onSelect: () => setReportTarget({ messageId: msg.id, senderId: msg.sender_id }) })
        items.push({ label: 'Delete', destructive: true, onSelect: () => setDeleteTarget(msg) })
        return <MessageMenu anchor={menuFor.anchor} align={isOwn && !isChannel ? 'end' : 'start'} items={items} onClose={closeMenu} />
      })()}

      {reactorsFor && (reactions[reactorsFor]?.length ?? 0) > 0 && (
        <ReactorsSheet
          reactions={reactions[reactorsFor]}
          currentUserId={currentUserId}
          people={senderProfiles}
          onRemoveMine={() => {
            const id = reactorsFor
            setReactorsFor(null)
            react(id, null)
          }}
          onClose={() => setReactorsFor(null)}
        />
      )}

      {deleteTarget && (
        <DeleteMessageDialog
          canDeleteForEveryone={canPost && deleteTarget.sender_id === currentUserId && !deleteTarget.deleted_at}
          receivedFrom={deleteTarget.sender_id === currentUserId ? null : (senderProfiles[deleteTarget.sender_id]?.display_name || 'They')}
          onDeleteForEveryone={() => handleDeleteForEveryone(deleteTarget)}
          onDeleteForMe={() => handleDeleteForMe(deleteTarget)}
          onClose={closeDelete}
        />
      )}

      {reportTarget && (
        <ReportDialog
          reportedUserId={reportTarget.senderId}
          reportedName=""
          conversationId={conversationId}
          messageId={reportTarget.messageId}
          onClose={closeReport}
        />
      )}
    </div>
  )
}
