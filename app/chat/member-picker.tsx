'use client'

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import Avatar from '@/app/components/Avatar'

export interface Person {
  id: string
  display_name: string | null
  username: string | null
  avatar_url: string | null
}

// Multi-select of people: your contacts (people you have a direct chat
// with) by default, anyone by search. Blocked people and anyone in
// excludeIds never appear.
export default function MemberPicker({ currentUserId, excludeIds = [], selected, onChange }: {
  currentUserId: string
  excludeIds?: string[]
  selected: Person[]
  onChange: (next: Person[]) => void
}) {
  const supabaseRef = useRef(createClient())
  const [contacts, setContacts] = useState<Person[] | null>(null)
  const [blocked, setBlocked] = useState<Set<string>>(new Set())
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<Person[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    const supabase = supabaseRef.current
    const load = async () => {
      const { data: blocks } = await supabase.from('blocks').select('blocked_id').eq('blocker_id', currentUserId)
      setBlocked(new Set((blocks ?? []).map(b => b.blocked_id as string)))

      const { data: mine } = await supabase.from('conversation_members').select('conversation_id').eq('user_id', currentUserId)
      const ids = (mine ?? []).map(m => m.conversation_id as string)
      if (ids.length === 0) return setContacts([])
      const { data: directs } = await supabase.from('conversations').select('id').in('id', ids).eq('type', 'direct')
      const directIds = (directs ?? []).map(c => c.id as string)
      if (directIds.length === 0) return setContacts([])
      const { data: others } = await supabase
        .from('conversation_members')
        .select('user_id')
        .in('conversation_id', directIds)
        .neq('user_id', currentUserId)
      const peopleIds = [...new Set((others ?? []).map(o => o.user_id as string))]
      if (peopleIds.length === 0) return setContacts([])
      const { data: people } = await supabase
        .from('public_profiles')
        .select('id, display_name, username, avatar_url')
        .in('id', peopleIds)
      setContacts(((people ?? []) as Person[]).sort((a, b) => (a.display_name ?? '').localeCompare(b.display_name ?? '')))
    }
    load()
  }, [currentUserId])

  useEffect(() => {
    const query = term.trim()
    if (!query) return
    const timer = setTimeout(async () => {
      setSearching(true)
      const { data } = await supabaseRef.current
        .from('public_profiles')
        .select('id, display_name, username, avatar_url')
        .or(`username.ilike.%${query}%,display_name.ilike.%${query}%`)
        .limit(20)
      setResults((data ?? []) as Person[])
      setSearching(false)
    }, 300)
    return () => clearTimeout(timer)
  }, [term])

  const hidden = new Set([currentUserId, ...excludeIds, ...blocked])
  const source = term.trim() ? results : contacts ?? []
  const shown = source.filter(p => !hidden.has(p.id))
  const isSelected = (id: string) => selected.some(p => p.id === id)
  const toggle = (person: Person) =>
    onChange(isSelected(person.id) ? selected.filter(p => p.id !== person.id) : [...selected, person])

  return (
    <div className="flex flex-col min-h-0">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-3">
          {selected.map(person => (
            <span key={person.id} className="inline-flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full bg-[#0B8A68]/10 dark:bg-[#22C79A]/15 text-sm">
              <Avatar url={person.avatar_url} name={person.display_name} className="w-6 h-6 text-[10px]" />
              <span className="max-w-[10rem] truncate">{person.display_name}</span>
              <button
                type="button"
                onClick={() => toggle(person)}
                aria-label={`Remove ${person.display_name}`}
                className="ml-0.5 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </span>
          ))}
        </div>
      )}

      <input
        type="search"
        value={term}
        onChange={e => setTerm(e.target.value)}
        placeholder="Search by name or username"
        aria-label="Search people"
        className="w-full p-3 mb-3 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#0B0F14] focus:outline-none focus:border-[#0B8A68] dark:focus:border-[#22C79A]"
      />

      {!term.trim() && contacts !== null && (
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Your contacts</p>
      )}

      <ul className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800/60">
        {shown.map(person => {
          const checked = isSelected(person.id)
          return (
            <li key={person.id}>
              <label className="flex items-center gap-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(person)}
                  className="w-4 h-4 accent-[#0B8A68] dark:accent-[#22C79A]"
                />
                <Avatar url={person.avatar_url} name={person.display_name} className="w-10 h-10 text-sm" />
                <span className="min-w-0">
                  <span className="block font-medium truncate">{person.display_name}</span>
                  {person.username && <span className="block text-sm text-gray-500 truncate">@{person.username}</span>}
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      {(contacts === null || searching) && <p className="text-sm text-gray-500 py-2">Loading...</p>}
      {!searching && contacts !== null && shown.length === 0 && (
        <p className="text-sm text-gray-500 py-4 text-center">
          {term.trim() ? 'No one found.' : 'No contacts yet. Search for people by name or username.'}
        </p>
      )}
    </div>
  )
}
