'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { startConversation } from '@/app/chat/actions'
import Avatar from '@/app/components/Avatar'

export default function NewChatPage() {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return
      setCurrentUserId(user.id)
      supabase
        .from('blocks')
        .select('blocked_id')
        .eq('blocker_id', user.id)
        .then(({ data }) => {
          if (data) setBlockedIds(new Set(data.map(b => b.blocked_id)))
        })
    })
  }, [])

  useEffect(() => {
    if (!term.trim()) {
      setResults([])
      return
    }

    const timer = setTimeout(async () => {
      setLoading(true)
      const supabase = createClient()
      const { data } = await supabase
        .from('public_profiles')
        .select('id, display_name, username, avatar_url')
        .or(`username.ilike.%${term}%,display_name.ilike.%${term}%`)
        .limit(20)

      if (data) {
        setResults(data.filter(u => u.id !== currentUserId && !blockedIds.has(u.id)))
      }
      setLoading(false)
    }, 300)

    return () => clearTimeout(timer)
  }, [term, currentUserId, blockedIds])

  return (
    <div className="flex-1 flex flex-col p-4 w-full max-w-2xl mx-auto overflow-y-auto">
      <h1 className="text-2xl font-bold font-display mb-6 mt-2">New Chat</h1>
      <input
        type="text"
        placeholder="Search by username or display name..."
        value={term}
        onChange={e => setTerm(e.target.value)}
        className="w-full p-3 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-[#0B0F14] focus:outline-none focus:border-[#0B8A68] dark:focus:border-[#22C79A] mb-6"
      />
      {loading && <p className="text-sm text-gray-500 px-2">Searching...</p>}
      <div className="flex flex-col space-y-2 pb-8">
        {results.map(user => (
          <div key={user.id} className="flex items-center justify-between p-4 bg-white dark:bg-[#0B0F14] rounded-lg shadow-sm border border-gray-200 dark:border-gray-800">
            <div className="flex items-center">
              <Avatar url={user.avatar_url} name={user.display_name} className="w-10 h-10 mr-4 text-sm" />
              <div>
                <p className="font-semibold text-base">{user.display_name}</p>
                <p className="text-sm text-gray-500">@{user.username}</p>
              </div>
            </div>
            <button
              onClick={() => startConversation(user.id)}
              className="py-1.5 px-4 bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] text-sm font-medium rounded hover:opacity-90 transition-opacity"
            >
              Message
            </button>
          </div>
        ))}
        {term.trim() && !loading && results.length === 0 && (
          <p className="text-center text-gray-500 p-8">No users found.</p>
        )}
      </div>
    </div>
  )
}
