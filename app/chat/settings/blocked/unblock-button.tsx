'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { unblockUser } from '@/app/chat/actions'

export default function UnblockButton({ userId }: { userId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  return (
    <button
      onClick={async () => {
        setBusy(true)
        try {
          await unblockUser(userId)
          router.refresh()
        } catch (err) {
          alert(err instanceof Error ? err.message : 'Could not unblock')
          setBusy(false)
        }
      }}
      disabled={busy}
      className="py-1.5 px-4 ml-3 flex-shrink-0 border border-gray-300 dark:border-gray-700 text-sm font-medium rounded hover:bg-gray-50 dark:hover:bg-[#0E1318] disabled:opacity-50 transition-colors"
    >
      {busy ? 'Unblocking...' : 'Unblock'}
    </button>
  )
}
