export default function Avatar({ url, name, className = "w-10 h-10", group = false }: { url?: string | null, name?: string | null, className?: string, group?: boolean }) {
  if (url) {
    return <img src={url} alt={name || ''} className={`${className} rounded-full object-cover bg-gray-200 dark:bg-gray-800 flex-shrink-0`} />
  }
  if (group) {
    // Placeholder for a group with no icon.
    return (
      <div className={`${className} rounded-full bg-gray-200 dark:bg-gray-800 flex items-center justify-center text-gray-500 dark:text-gray-400 flex-shrink-0`} aria-label={name || 'Group'}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-1/2 h-1/2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
      </div>
    )
  }
  return (
    <div className={`${className} rounded-full bg-gray-200 dark:bg-gray-800 flex items-center justify-center font-bold text-gray-600 dark:text-gray-300 flex-shrink-0 uppercase`}>
      {name ? name.charAt(0) : '?'}
    </div>
  )
}
