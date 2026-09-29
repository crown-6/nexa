export default function Avatar({ url, name, className = "w-10 h-10" }: { url?: string | null, name?: string | null, className?: string }) {
  if (url) {
    return <img src={url} alt={name || ''} className={`${className} rounded-full object-cover bg-gray-200 dark:bg-gray-800 flex-shrink-0`} />
  }
  return (
    <div className={`${className} rounded-full bg-gray-200 dark:bg-gray-800 flex items-center justify-center font-bold text-gray-600 dark:text-gray-300 flex-shrink-0 uppercase`}>
      {name ? name.charAt(0) : '?'}
    </div>
  )
}
