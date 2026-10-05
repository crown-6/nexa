'use client'

import { useState, useEffect, useRef, useTransition } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { startConversation } from '@/app/chat/actions'
import Avatar from '@/app/components/Avatar'

interface Profile {
  id: string
  display_name: string | null
  username: string | null
  avatar_url: string | null
  bio: string | null
}

interface Suggestion extends Profile {
  mutual_groups: number
  mutual_contacts: number
}

const DISMISSED_KEY = 'nexa:dismissed-suggestions'
const MIN_SEARCH = 2

function readDismissed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}

// Quoted for PostgREST so commas or brackets in a search cannot change the
// filter, with % and _ escaped so they match literally rather than as wildcards.
function ilikeAnywhere(term: string) {
  const escaped = term.replace(/[\\%_]/g, c => `\\${c}`).replace(/"/g, '\\"')
  return `"%${escaped}%"`
}

// Groups win over contacts when both apply. Never a bare score or number.
function reason(s: Suggestion) {
  if (s.mutual_groups >= 1) return `In ${s.mutual_groups} ${s.mutual_groups === 1 ? 'group' : 'groups'} with you`
  return `${s.mutual_contacts} mutual ${s.mutual_contacts === 1 ? 'contact' : 'contacts'}`
}

export default function NewChatPage() {
  const supabaseRef = useRef(createClient())
  const searchRef = useRef<HTMLInputElement>(null)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set())

  const [term, setTerm] = useState('')
  const [results, setResults] = useState<Profile[]>([])
  const [searchedFor, setSearchedFor] = useState('')
  const [searching, setSearching] = useState(false)

  // null while loading; fetched once for the life of the screen.
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null)
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  useEffect(() => {
    const supabase = supabaseRef.current
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      setCurrentUserId(user.id)
      setDismissed(readDismissed())

      const { data: blocks } = await supabase.from('blocks').select('blocked_id').eq('blocker_id', user.id)
      if (blocks) setBlockedIds(new Set(blocks.map(b => b.blocked_id as string)))

      // Ids and counts only, best first. Profiles come in one query by id,
      // then are put back in the order the function returned.
      const { data: rows, error } = await supabase.rpc('suggested_people', { p_limit: 20 })
      if (error) console.error('suggested_people failed:', error)
      const ranked = (rows ?? []) as { user_id: string, mutual_groups: number, mutual_contacts: number }[]
      if (ranked.length === 0) return setSuggestions([])

      const { data: profiles } = await supabase
        .from('public_profiles')
        .select('id, display_name, username, avatar_url, bio')
        .in('id', ranked.map(r => r.user_id))
      const byId = new Map(((profiles ?? []) as Profile[]).map(p => [p.id, p]))
      setSuggestions(
        ranked
          .filter(r => byId.has(r.user_id))
          .map(r => ({ ...byId.get(r.user_id)!, mutual_groups: r.mutual_groups, mutual_contacts: r.mutual_contacts }))
      )
    }
    load()
  }, [])

  const query = term.trim()
  const isSearching = query.length >= MIN_SEARCH

  useEffect(() => {
    if (query.length < MIN_SEARCH) return
    const timer = setTimeout(async () => {
      setSearching(true)
      const pattern = ilikeAnywhere(query)
      const { data } = await supabaseRef.current
        .from('public_profiles')
        .select('id, display_name, username, avatar_url, bio')
        .or(`username.ilike.${pattern},display_name.ilike.${pattern}`)
        .limit(20)
      setResults(((data ?? []) as Profile[]).filter(p => p.id !== currentUserId && !blockedIds.has(p.id)))
      setSearchedFor(query)
      setSearching(false)
    }, 300)
    return () => clearTimeout(timer)
  }, [query, currentUserId, blockedIds])

  const visibleSuggestions = (suggestions ?? []).filter(s => !dismissed.has(s.id))
  const noSuggestions = suggestions !== null && visibleSuggestions.length === 0

  // With nothing to suggest, point the person at the search field.
  useEffect(() => {
    if (noSuggestions && !isSearching) searchRef.current?.focus()
  }, [noSuggestions, isSearching])

  const dismiss = (id: string) => {
    setDismissed(prev => {
      const next = new Set(prev).add(id)
      try {
        localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next]))
      } catch {
        // Storage blocked: dismissal lasts for this visit only.
      }
      return next
    })
  }

  const message = (id: string) => {
    setOpeningId(id)
    startTransition(() => startConversation(id))
  }

  const messageButton = (id: string) => (
    <button
      onClick={() => message(id)}
      disabled={openingId !== null}
      className="py-1.5 px-4 bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] text-sm font-medium rounded hover:opacity-90 transition-opacity disabled:opacity-60 flex-shrink-0"
    >
      {openingId === id ? 'Opening...' : 'Message'}
    </button>
  )

  const personText = (p: Profile, extra?: string) => (
    <div className="min-w-0 flex-1">
      <p className="font-semibold text-base truncate">{p.display_name}</p>
      {p.username && <p className="text-sm text-gray-500 truncate">@{p.username}</p>}
      {extra && <p className="text-sm text-[#0B8A68] dark:text-[#22C79A] truncate">{extra}</p>}
      {p.bio && <p className="text-sm text-gray-600 dark:text-gray-400 truncate">{p.bio}</p>}
    </div>
  )

  const card = 'flex items-center gap-4 p-4 bg-white dark:bg-[#0B0F14] rounded-lg shadow-sm border border-gray-200 dark:border-gray-800'

  return (
    <div className="flex-1 flex flex-col p-4 w-full max-w-2xl mx-auto overflow-y-auto">
      <h1 className="text-2xl font-bold font-display mb-6 mt-2">New Chat</h1>
      <Link
        href="/chat/new-group"
        className="flex items-center gap-4 p-4 mb-4 bg-white dark:bg-[#0B0F14] rounded-lg shadow-sm border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-[#0E1318] transition-colors"
      >
        <span className="w-10 h-10 rounded-full bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] flex items-center justify-center flex-shrink-0">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        </span>
        <span className="font-semibold">New group</span>
      </Link>
      <Link
        href="/chat/new-channel"
        className="flex items-center gap-4 p-4 mb-4 -mt-2 bg-white dark:bg-[#0B0F14] rounded-lg shadow-sm border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-[#0E1318] transition-colors"
      >
        <span className="w-10 h-10 rounded-full bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] flex items-center justify-center flex-shrink-0">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>
        </span>
        <span className="font-semibold">New channel</span>
      </Link>

      <input
        ref={searchRef}
        type="search"
        aria-label="Search people"
        placeholder="Search by username or name"
        value={term}
        onChange={e => setTerm(e.target.value)}
        className="w-full p-3 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#0B0F14] focus:outline-none focus:border-[#0B8A68] dark:focus:border-[#22C79A] mb-6"
      />

      {isSearching ? (
        <section aria-label="Search results" className="flex flex-col space-y-2 pb-8">
          {searching && <p className="text-sm text-gray-500 px-2">Searching...</p>}
          {results.map(p => (
            <div key={p.id} className={card}>
              <Avatar url={p.avatar_url} name={p.display_name} className="w-10 h-10 text-sm flex-shrink-0" />
              {personText(p)}
              {messageButton(p.id)}
            </div>
          ))}
          {!searching && searchedFor === query && results.length === 0 && (
            <p className="text-center text-gray-500 p-8">No one found matching {query}</p>
          )}
        </section>
      ) : (
        <section aria-labelledby="suggestions-heading" className="flex flex-col pb-8">
          {suggestions === null ? (
            <p className="text-sm text-gray-500 px-2">Loading suggestions...</p>
          ) : noSuggestions ? (
            <p className="text-center text-gray-500 p-8">
              No suggestions yet. Search for someone by their username to start a chat.
            </p>
          ) : (
            <>
              <h2 id="suggestions-heading" className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-2">People you may know</h2>
              <div className="flex flex-col space-y-2">
                {visibleSuggestions.map(s => (
                  <div key={s.id} className={card}>
                    <Avatar url={s.avatar_url} name={s.display_name} className="w-10 h-10 text-sm flex-shrink-0" />
                    {personText(s, reason(s))}
                    {messageButton(s.id)}
                    <button
                      onClick={() => dismiss(s.id)}
                      aria-label={`Dismiss ${s.display_name ?? 'suggestion'}`}
                      className="p-1 -mr-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:text-gray-200 dark:hover:bg-[#1A2128] flex-shrink-0"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  )
}
