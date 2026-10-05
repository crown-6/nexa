'use client'

import { useEffect, useState, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { isMuted } from '@/app/chat/group-utils'

export default function Notifications({ currentUserId }: { currentUserId: string }) {
  const [unreadTotal, setUnreadTotal] = useState(0)
  const router = useRouter()
  
  const supabaseRef = useRef(createClient())
  const supabase = supabaseRef.current

  useEffect(() => {
    let lastRefresh = 0
    let refreshTimer: NodeJS.Timeout | null = null

    const debouncedRefresh = () => {
      const now = Date.now()
      if (now - lastRefresh >= 1000) {
        router.refresh()
        lastRefresh = now
      } else {
        if (refreshTimer) clearTimeout(refreshTimer)
        refreshTimer = setTimeout(() => {
          router.refresh()
          lastRefresh = Date.now()
        }, 1000 - (now - lastRefresh))
      }
    }

    const onFocus = () => {
      router.refresh()
    }
    window.addEventListener('focus', onFocus)

    // Muted conversations stay silent: no browser notification and no
    // contribution to the unread count in the tab title.
    let mutedIds = new Set<string>()

    const fetchTotal = async () => {
      const { data } = await supabase
        .from('conversation_overview')
        .select('conversation_id, unread_count, muted_until')
        .eq('user_id', currentUserId)
      
      if (data) {
        mutedIds = new Set(data.filter(row => isMuted(row.muted_until)).map(row => row.conversation_id))
        const total = data
          .filter(row => !mutedIds.has(row.conversation_id))
          .reduce((sum, row) => sum + (row.unread_count || 0), 0)
        setUnreadTotal(total)
      }
    }

    fetchTotal()

    const channel = supabase
      .channel(`notify:${currentUserId}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        async (payload) => {
          debouncedRefresh()

          const msg = payload.new as any
          // System notices (group events) are not messages from anyone.
          if (msg.event) return
          if (mutedIds.has(msg.conversation_id)) return
          if (msg.sender_id !== currentUserId) {
            setUnreadTotal(prev => prev + 1)
            
            if (document.hidden && Notification.permission === 'granted') {
              const { data: profile } = await supabase
                .from('public_profiles')
                .select('display_name')
                .eq('id', msg.sender_id)
                .single()
              
              const name = profile?.display_name || 'Someone'
              new Notification(name, { body: msg.body || 'Sent an attachment' })
            }
          }
        })
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversation_members', filter: `user_id=eq.${currentUserId}` },
        () => {
          fetchTotal()
        })
      .subscribe((status) => console.log(`notify:${currentUserId} channel:`, status))

    return () => {
      window.removeEventListener('focus', onFocus)
      if (refreshTimer) clearTimeout(refreshTimer)
      supabase.removeChannel(channel)
    }
  }, [currentUserId, supabase, router])

  useEffect(() => {
    if (unreadTotal > 0) {
      document.title = `(${unreadTotal}) Nexa`
    } else {
      document.title = 'Nexa'
    }
  }, [unreadTotal])

  return null
}
