import { redirect } from 'next/navigation'
import { createClient } from '../../lib/supabase/server'
import { signOut } from '../auth/actions'

export default async function ChatPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/sign-in')

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, username')
    .eq('id', user.id)
    .single()

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F6F7F5] px-4 dark:bg-[#0E1318]">
      <div className="w-full max-w-sm rounded-xl border border-[#E2E5E0] bg-white p-6 text-center dark:border-[#232A32] dark:bg-[#141A20]">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#5A6270]">
          Signed in as
        </p>
        <h1 className="mt-2 text-2xl font-bold text-[#0B0F14] dark:text-[#F6F7F5]">
          {profile?.display_name ?? 'Unknown'}
        </h1>
        <p className="mt-1 text-[#0B8A68] dark:text-[#22C79A]">
          @{profile?.username ?? 'unknown'}
        </p>

        <form action={signOut} className="mt-6">
          <button
            type="submit"
            className="w-full rounded-md border border-[#D8DCD6] px-4 py-2.5 font-medium text-[#0B0F14] transition hover:bg-[#F0F1EE] dark:border-[#2A323B] dark:text-[#F6F7F5] dark:hover:bg-[#1A2128]"
          >
            Sign out
          </button>
        </form>
      </div>
    </main>
  )
}