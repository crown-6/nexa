'use client'

import { useState, useRef, useEffect } from 'react'
import Avatar from '@/app/components/Avatar'
import { formatClock } from './voice-recorder'

const SPEEDS = [1, 1.5, 2]

// Only one voice note plays at a time across the page.
let activeAudio: HTMLAudioElement | null = null

export default function VoiceNotePlayer({ url, durationSeconds, waveform, isOwn, avatarUrl, name, meta }: {
  url: string | null
  durationSeconds: number
  waveform: number[] | null
  isOwn: boolean
  avatarUrl: string | null
  name: string | null
  // Time and ticks, shown inside the bubble at the bottom right.
  meta?: React.ReactNode
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const objectUrlRef = useRef<string | null>(null)
  const loadingRef = useRef<Promise<boolean> | null>(null)
  const rafRef = useRef<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [position, setPosition] = useState(0)
  const [speedIndex, setSpeedIndex] = useState(0)
  const [failed, setFailed] = useState(false)

  const duration = Math.max(1, durationSeconds)
  const bars = waveform && waveform.length > 0 ? waveform : Array.from({ length: 40 }, () => 30)
  const progress = Math.min(1, position / duration)

  // MediaRecorder WebM files often have no seek index, so seeking a
  // streamed file can fail. Loading the whole note first makes every
  // position seekable; voice notes are small.
  const ensureLoaded = () => {
    if (loadingRef.current) return loadingRef.current
    if (!url) return Promise.resolve(false)
    setLoading(true)
    loadingRef.current = fetch(url)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.blob()
      })
      .then(blob => {
        objectUrlRef.current = URL.createObjectURL(blob)
        audioRef.current!.src = objectUrlRef.current
        audioRef.current!.playbackRate = SPEEDS[speedIndex]
        setLoading(false)
        return true
      })
      .catch(err => {
        console.error('Could not load voice note:', err)
        loadingRef.current = null
        setLoading(false)
        setFailed(true)
        return false
      })
    return loadingRef.current
  }

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    if (activeAudio === audioRef.current) activeAudio = null
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
  }, [])

  const followPlayback = () => {
    const audio = audioRef.current
    if (!audio) return
    setPosition(audio.currentTime)
    rafRef.current = requestAnimationFrame(followPlayback)
  }

  const togglePlay = async () => {
    const audio = audioRef.current
    if (!audio) return
    if (playing) {
      audio.pause()
      return
    }
    if (!(await ensureLoaded())) return
    audio.play().catch(err => console.error('Playback failed:', err))
  }

  const seek = async (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const fraction = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
    if (!(await ensureLoaded())) return
    const audio = audioRef.current!
    audio.currentTime = fraction * duration
    setPosition(fraction * duration)
  }

  const cycleSpeed = () => {
    const next = (speedIndex + 1) % SPEEDS.length
    setSpeedIndex(next)
    if (audioRef.current) audioRef.current.playbackRate = SPEEDS[next]
  }

  const playedColour = isOwn ? 'fill-white dark:fill-[#0B0F14]' : 'fill-[#0B8A68] dark:fill-[#22C79A]'
  const unplayedColour = isOwn ? 'fill-white/40 dark:fill-[#0B0F14]/30' : 'fill-gray-300 dark:fill-gray-600'

  // Bars are placed in viewBox units from the array length alone, so the
  // waveform fits whatever width the bubble gives it.
  const slot = 100 / bars.length
  const barWidth = 100 / (bars.length * 1.6)

  return (
    <div className="flex items-center space-x-3 w-full min-w-0">
      <Avatar url={avatarUrl} name={name} className="w-10 h-10 text-sm flex-shrink-0" />

      <button
        type="button"
        onClick={togglePlay}
        disabled={!url || failed}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className="w-9 h-9 flex-shrink-0 flex items-center justify-center rounded-full disabled:opacity-50"
      >
        {loading ? (
          <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
        ) : playing ? (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
        ) : (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
        )}
      </button>

      {/* min-width:0 lets this column shrink below its content; it is the only part that flexes. */}
      <div className="min-w-0" style={{ flex: '1 1 auto' }}>
        <div
          role="slider"
          aria-label="Voice note position"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(position)}
          tabIndex={0}
          onClick={seek}
          className="cursor-pointer"
        >
          <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden style={{ width: '100%', height: 28, display: 'block' }}>
            {bars.map((value, i) => {
              const height = Math.max(3, (Math.min(100, Math.max(0, value)) / 100) * 32)
              return (
                <rect
                  key={i}
                  x={i * slot}
                  y={(32 - height) / 2}
                  width={barWidth}
                  height={height}
                  rx={barWidth / 2}
                  className={i / bars.length < progress ? playedColour : unplayedColour}
                />
              )
            })}
          </svg>
        </div>
        <div className="flex items-center justify-between mt-0.5 text-[11px] tabular-nums">
          <div className="flex items-center space-x-1.5 flex-shrink-0 opacity-80">
            <span className="flex-shrink-0">{failed ? "Couldn't load" : formatClock(playing || position > 0 ? position : duration)}</span>
            <button type="button" onClick={cycleSpeed} className="flex-shrink-0 px-1.5 rounded-full bg-black/10 dark:bg-black/20 font-semibold">
              {SPEEDS[speedIndex]}x
            </button>
          </div>
          {meta && <div className="flex items-center space-x-1 flex-shrink-0 ml-2">{meta}</div>}
        </div>
      </div>

      <audio
        ref={audioRef}
        preload="none"
        onPlay={() => {
          const audio = audioRef.current
          if (activeAudio && activeAudio !== audio) activeAudio.pause()
          activeAudio = audio
          setPlaying(true)
          followPlayback()
        }}
        onPause={() => {
          setPlaying(false)
          if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
          rafRef.current = null
          if (audioRef.current) setPosition(audioRef.current.currentTime)
        }}
        onEnded={() => {
          if (audioRef.current) audioRef.current.currentTime = 0
          setPosition(0)
        }}
        className="hidden"
      />
    </div>
  )
}
