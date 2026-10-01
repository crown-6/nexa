import Link from 'next/link'

const ITEMS = [
  {
    href: '/chat/settings/profile',
    label: 'Profile',
    description: 'Your name, username, bio and privacy',
  },
  {
    href: `/chat/settings/wallpaper?from=${encodeURIComponent('/chat/settings')}`,
    label: 'Chat wallpaper',
    description: 'Your default background for every chat',
  },
  {
    href: '/chat/settings/blocked',
    label: 'Blocked users',
    description: 'People who cannot message you',
  },
]

export default function SettingsPage() {
  return (
    <div className="flex-1 flex flex-col p-4 w-full max-w-2xl mx-auto overflow-y-auto">
      <div className="flex items-center mb-6 mt-2">
        <Link href="/chat" aria-label="Back to chats" className="mr-3 text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 transition-colors">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        </Link>
        <h1 className="text-2xl font-bold font-display">Settings</h1>
      </div>

      <div className="flex flex-col bg-white dark:bg-[#0B0F14] rounded-lg border border-gray-200 dark:border-gray-800 divide-y divide-gray-200 dark:divide-gray-800 overflow-hidden">
        {ITEMS.map(item => (
          <Link key={item.href} href={item.href} className="flex items-center justify-between p-4 hover:bg-gray-50 dark:hover:bg-[#0E1318] transition-colors">
            <div className="min-w-0">
              <p className="font-medium">{item.label}</p>
              <p className="text-sm text-gray-500">{item.description}</p>
            </div>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400 flex-shrink-0 ml-3"><path d="M9 18l6-6-6-6"/></svg>
          </Link>
        ))}
      </div>
    </div>
  )
}
