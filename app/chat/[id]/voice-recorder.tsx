'use client'

import { useState, useRef, useEffect, useCallback } from 'react'

export const MAX_RECORDING_MS = 5 * 60 * 1000
const WAVEFORM_BARS = 50
const HOLD_THRESHOLD_MS = 300
const SLIDE_TO_CANCEL_PX = 100
const PREFERRED_MIME = 'audio/webm;codecs=opus'
export const MIC_DENIED_MESSAGE = 'Nexa needs microphone access to record a voice note'

export interface VoiceRecording {
  blob: Blob
  mimeType: string
  durationSeconds: number
  waveform: number[]
}

type Status = 'idle' | 'starting' | 'recording' | 'stopped'
type Mode = 'hold' | 'locked'

export function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

// Reduces one peak per animation frame to about 50 bars, scaled 0-100
// against the loudest moment so quiet recordings still show a shape.
function buildWaveform(peaks: number[]) {
  if (peaks.length === 0) return []
  const bars = Math.min(WAVEFORM_BARS, peaks.length)
  const size = peaks.length / bars
  const buckets: number[] = []
  for (let i = 0; i < bars; i++) {
    let max = 0
    for (let j = Math.floor(i * size); j < Math.floor((i + 1) * size); j++) max = Math.max(max, peaks[j])
    buckets.push(max)
  }
  const loudest = Math.max(...buckets)
  return buckets.map(v => (loudest > 0 ? Math.round((v / loudest) * 100) : 0))
}

export function useVoiceRecorder(onSend: (recording: VoiceRecording) => void) {
  const [status, setStatus] = useState<Status>('idle')
  const [mode, setMode] = useState<Mode>('hold')
  const [elapsedMs, setElapsedMs] = useState(0)
  const [levels, setLevels] = useState<number[]>([])
  const [slideX, setSlideX] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const statusRef = useRef<Status>('idle')
  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const audioContextRef = useRef<AudioContext | null>(null)
  const rafRef = useRef<number | null>(null)
  const startedAtRef = useRef(0)
  const peaksRef = useRef<number[]>([])
  const reviewRef = useRef<VoiceRecording | null>(null)
  const abortStartRef = useRef(false)
  const onSendRef = useRef(onSend)
  useEffect(() => { onSendRef.current = onSend }, [onSend])

  const setStatusBoth = (next: Status) => {
    statusRef.current = next
    setStatus(next)
  }

  // Releases the microphone and audio graph. Runs on every ending path so
  // the tab's mic indicator never stays on.
  const releaseDevices = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    audioContextRef.current?.close().catch(() => {})
    audioContextRef.current = null
  }, [])

  const resetToIdle = useCallback(() => {
    recorderRef.current = null
    chunksRef.current = []
    peaksRef.current = []
    reviewRef.current = null
    setElapsedMs(0)
    setLevels([])
    setSlideX(0)
    setMode('hold')
    setStatusBoth('idle')
  }, [])

  // Stops the recorder and collects what it captured. Devices are released
  // whether or not the result is kept.
  const finish = useCallback((): Promise<VoiceRecording | null> => {
    const recorder = recorderRef.current
    const durationMs = Math.min(performance.now() - startedAtRef.current, MAX_RECORDING_MS)
    const waveform = buildWaveform(peaksRef.current)
    releaseDevices()

    if (!recorder || recorder.state === 'inactive') return Promise.resolve(null)

    return new Promise(resolve => {
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: mimeType })
        resolve(blob.size > 0 ? { blob, mimeType, durationSeconds: Math.max(1, Math.round(durationMs / 1000)), waveform } : null)
      }
      recorder.stop()
    })
  }, [releaseDevices])

  // Stops at the 5 minute cap or on Stop, keeping the recording for review.
  const stopForReview = useCallback(async () => {
    if (statusRef.current !== 'recording') return
    const result = await finish()
    if (!result) {
      resetToIdle()
      return
    }
    reviewRef.current = result
    setStatusBoth('stopped')
  }, [finish, resetToIdle])

  const start = useCallback(async () => {
    if (statusRef.current !== 'idle') return
    setError(null)
    abortStartRef.current = false
    setStatusBoth('starting')

    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError("This browser can't record voice notes")
      setStatusBoth('idle')
      return
    }

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      // Denied permission and a missing microphone both end here.
      setError(MIC_DENIED_MESSAGE)
      setStatusBoth('idle')
      return
    }

    // Cancelled while the permission prompt was open.
    if (abortStartRef.current) {
      stream.getTracks().forEach(track => track.stop())
      resetToIdle()
      return
    }

    try {
      streamRef.current = stream
      const recorder = MediaRecorder.isTypeSupported(PREFERRED_MIME)
        ? new MediaRecorder(stream, { mimeType: PREFERRED_MIME })
        : new MediaRecorder(stream)
      recorderRef.current = recorder
      chunksRef.current = []
      recorder.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data) }

      const audioContext = new AudioContext()
      audioContextRef.current = audioContext
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 2048
      audioContext.createMediaStreamSource(stream).connect(analyser)
      const samples = new Uint8Array(analyser.fftSize)

      peaksRef.current = []
      recorder.start(250)
      startedAtRef.current = performance.now()
      setStatusBoth('recording')

      let lastUiUpdate = 0
      const tick = (now: number) => {
        analyser.getByteTimeDomainData(samples)
        let peak = 0
        for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i] - 128) / 128)
        peaksRef.current.push(peak)

        const elapsed = now - startedAtRef.current
        if (now - lastUiUpdate > 100) {
          lastUiUpdate = now
          setElapsedMs(elapsed)
          setLevels(prev => [...prev.slice(-29), peak])
        }
        if (elapsed >= MAX_RECORDING_MS) {
          setElapsedMs(MAX_RECORDING_MS)
          stopForReview()
          return
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
    } catch (err) {
      console.error('Could not start recording:', err)
      releaseDevices()
      setError("Couldn't start recording. Please try again.")
      resetToIdle()
    }
  }, [releaseDevices, resetToIdle, stopForReview])

  const cancel = useCallback(async () => {
    if (statusRef.current === 'starting') {
      abortStartRef.current = true
      resetToIdle()
      return
    }
    if (statusRef.current === 'recording') await finish()
    releaseDevices()
    resetToIdle()
  }, [finish, releaseDevices, resetToIdle])

  const send = useCallback(async () => {
    let result: VoiceRecording | null = null
    if (statusRef.current === 'recording') result = await finish()
    else if (statusRef.current === 'stopped') result = reviewRef.current
    releaseDevices()
    resetToIdle()
    if (result) onSendRef.current(result)
  }, [finish, releaseDevices, resetToIdle])

  // Press and hold records and sends on release; a quick tap locks the
  // recording on with Stop and Cancel controls. Listeners live on window
  // because the mic button is replaced by the recording bar once it starts.
  const onMicPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0 || statusRef.current !== 'idle') return
    e.preventDefault()
    const downAt = performance.now()
    const startX = e.clientX
    let cancelled = false

    const onMove = (ev: PointerEvent) => {
      const dx = Math.min(0, ev.clientX - startX)
      setSlideX(dx)
      if (dx < -SLIDE_TO_CANCEL_PX && !cancelled) {
        cancelled = true
        cleanup()
        cancel()
      }
    }
    // If the browser takes the pointer away (a scroll, say), keep recording
    // in locked mode rather than sending a half-finished note.
    const onCancelPointer = () => {
      cleanup()
      if (cancelled) return
      setSlideX(0)
      setMode('locked')
    }
    const onUp = () => {
      cleanup()
      if (cancelled) return
      setSlideX(0)
      const held = performance.now() - downAt
      if (held < HOLD_THRESHOLD_MS || statusRef.current === 'starting') {
        setMode('locked')
      } else {
        send()
      }
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancelPointer)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancelPointer)
    start()
  }, [start, cancel, send])

  // Keyboard users get the locked mode straight away.
  const startLocked = useCallback(() => {
    setMode('locked')
    start()
  }, [start])

  // Never leave the microphone on if the chat unmounts mid-recording.
  useEffect(() => () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    releaseDevices()
  }, [releaseDevices])

  return {
    status,
    mode,
    elapsedMs,
    levels,
    slideX,
    error,
    clearError: () => setError(null),
    onMicPointerDown,
    startLocked,
    stopForReview,
    cancel,
    send,
  }
}

export function MicIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
      <line x1="12" y1="18" x2="12" y2="22" />
    </svg>
  )
}

export function RecordingBar({ recorder }: { recorder: ReturnType<typeof useVoiceRecorder> }) {
  const { status, mode, elapsedMs, levels, slideX } = recorder
  const stopped = status === 'stopped'
  const atCap = elapsedMs >= MAX_RECORDING_MS

  return (
    <div className="flex items-center space-x-3 max-w-4xl mx-auto select-none">
      <button
        type="button"
        onClick={recorder.cancel}
        aria-label="Cancel voice note"
        className="p-3 text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 focus:outline-none"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
      </button>

      <span className={`w-2.5 h-2.5 rounded-full bg-red-600 flex-shrink-0 ${stopped ? '' : 'animate-pulse'}`} />
      <span className="tabular-nums text-sm font-medium w-12 flex-shrink-0">{formatClock(elapsedMs / 1000)}</span>

      <div className="flex-1 min-w-0 flex items-center h-8 space-x-[2px] overflow-hidden" aria-hidden>
        {levels.map((level, i) => (
          <span
            key={i}
            className="w-[3px] rounded-full bg-gray-400 dark:bg-gray-500 flex-shrink-0"
            style={{ height: `${Math.max(12, Math.min(100, level * 250))}%` }}
          />
        ))}
      </div>

      {mode === 'hold' && status !== 'stopped' && (
        <span className="text-xs text-gray-500 whitespace-nowrap flex-shrink-0" style={{ transform: `translateX(${slideX}px)` }}>
          ‹ Slide to cancel
        </span>
      )}

      {atCap && <span className="text-xs text-gray-500 flex-shrink-0">5 min limit</span>}

      {mode === 'locked' && status === 'recording' && (
        <button
          type="button"
          onClick={recorder.stopForReview}
          aria-label="Stop recording"
          className="p-3 text-red-600 dark:text-red-400 focus:outline-none flex-shrink-0"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
        </button>
      )}

      <button
        type="button"
        onClick={recorder.send}
        disabled={status === 'starting'}
        aria-label="Send voice note"
        className="p-3 bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] rounded-full disabled:opacity-50 hover:opacity-90 transition-opacity flex-shrink-0"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="22" y1="2" x2="11" y2="13"></line>
          <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
        </svg>
      </button>
    </div>
  )
}
