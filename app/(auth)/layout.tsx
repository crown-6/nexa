export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F7F5] px-4 dark:bg-[#0E1318]">
      <h1 className="mb-8 font-display text-3xl font-bold text-[#0B0F14] dark:text-[#F6F7F5]">
        Nexa
      </h1>
      <div className="w-full max-w-sm">{children}</div>
    </div>
  )
}