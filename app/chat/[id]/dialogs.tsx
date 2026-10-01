'use client'

import { useState, useEffect, useRef } from 'react'
import { reportUser } from '@/app/chat/actions'

function Dialog({ title, onClose, children }: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 dark:bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-sm rounded-xl bg-white dark:bg-[#141A20] border border-gray-200 dark:border-gray-800 shadow-xl p-5 text-[#0B0F14] dark:text-[#F6F7F5]"
      >
        <h2 className="font-display text-lg font-semibold mb-2">{title}</h2>
        {children}
      </div>
    </div>
  )
}

export function ConfirmDialog({ title, message, confirmLabel, destructive, onConfirm, onClose }: {
  title: string
  message?: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => Promise<void>
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setBusy(false)
    }
  }

  return (
    <Dialog title={title} onClose={busy ? () => {} : onClose}>
      {message && <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{message}</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400 mb-3">{error}</p>}
      <div className="flex justify-end space-x-2">
        <button
          onClick={onClose}
          disabled={busy}
          className="px-4 py-2 text-sm font-medium rounded-lg hover:bg-gray-100 dark:hover:bg-[#1A2128] disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          onClick={confirm}
          disabled={busy}
          className={`px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-50 ${
            destructive
              ? 'bg-red-600 text-white hover:bg-red-700'
              : 'bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] hover:opacity-90'
          }`}
        >
          {busy ? 'Please wait...' : confirmLabel}
        </button>
      </div>
    </Dialog>
  )
}

const REPORT_REASONS = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'inappropriate_content', label: 'Inappropriate content' },
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'other', label: 'Other' },
] as const

type ReportReason = typeof REPORT_REASONS[number]['value']

export function ReportDialog({ reportedUserId, reportedName, conversationId, messageId, onClose }: {
  reportedUserId: string
  reportedName: string
  conversationId: string
  messageId?: string
  onClose: () => void
}) {
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  // The thread re-renders often, so keep the latest onClose in a ref rather
  // than restarting the timer every time it changes.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => onCloseRef.current(), 1800)
    return () => clearTimeout(timer)
  }, [done])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reason) return
    setBusy(true)
    setError(null)
    try {
      await reportUser({ reportedUserId, conversationId, messageId, reason, details })
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your report')
      setBusy(false)
    }
  }

  if (done) {
    return (
      <Dialog title="Report sent" onClose={onClose}>
        <p className="text-sm text-gray-600 dark:text-gray-400">Thanks, your report has been received.</p>
      </Dialog>
    )
  }

  return (
    <Dialog title={messageId ? 'Report message' : `Report ${reportedName}`} onClose={busy ? () => {} : onClose}>
      <form onSubmit={submit}>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">Why are you reporting this?</p>
        <div className="flex flex-col space-y-1 mb-3">
          {REPORT_REASONS.map(r => (
            <label key={r.value} className="flex items-center px-2 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-[#1A2128] cursor-pointer text-sm">
              <input
                type="radio"
                name="reason"
                value={r.value}
                checked={reason === r.value}
                onChange={() => setReason(r.value)}
                className="mr-3 accent-[#0B8A68] dark:accent-[#22C79A]"
              />
              {r.label}
            </label>
          ))}
        </div>
        <textarea
          value={details}
          onChange={e => setDetails(e.target.value)}
          placeholder="Add details (optional)"
          rows={3}
          maxLength={1000}
          className="w-full p-2 mb-3 text-sm rounded-lg resize-none border border-gray-300 dark:border-gray-700 bg-[#F6F7F5] dark:bg-[#0E1318] focus:outline-none focus:border-[#0B8A68] dark:focus:border-[#22C79A]"
        />
        {error && <p className="text-sm text-red-600 dark:text-red-400 mb-3">{error}</p>}
        <div className="flex justify-end space-x-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium rounded-lg hover:bg-gray-100 dark:hover:bg-[#1A2128] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!reason || busy}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
          >
            {busy ? 'Sending...' : 'Submit'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function DeleteMessageDialog({ canDeleteForEveryone, receivedFrom, onDeleteForEveryone, onDeleteForMe, onClose }: {
  canDeleteForEveryone: boolean
  // The sender's name when the message was received rather than sent.
  receivedFrom?: string | null
  onDeleteForEveryone: () => void
  onDeleteForMe: () => void
  onClose: () => void
}) {
  const optionClass = 'w-full px-4 py-2.5 text-sm font-medium rounded-lg text-left'

  return (
    <Dialog title={receivedFrom ? 'Delete this message?' : 'Delete message?'} onClose={onClose}>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        {receivedFrom
          ? `It will be removed for you only. ${receivedFrom} will still see it.`
          : canDeleteForEveryone
            ? 'Delete for everyone removes it from this chat for both of you. Delete for me only removes it from your view.'
            : 'This removes the message from your view. Others in the chat still see it.'}
      </p>
      <div className="flex flex-col space-y-1">
        {canDeleteForEveryone && (
          <button onClick={onDeleteForEveryone} className={`${optionClass} text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/10`}>
            Delete for everyone
          </button>
        )}
        <button onClick={onDeleteForMe} className={`${optionClass} text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/10`}>
          Delete for me
        </button>
        <button onClick={onClose} className={`${optionClass} hover:bg-gray-100 dark:hover:bg-[#1A2128]`}>
          Cancel
        </button>
      </div>
    </Dialog>
  )
}
