'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { signIn } from '../../auth/actions'

const labelClass =
  'mb-1 block text-sm font-medium text-[#0B0F14] dark:text-[#F6F7F5]'
const inputClass =
  'w-full rounded-md border border-[#D8DCD6] bg-white px-3 py-2 text-[#0B0F14] outline-none focus:border-[#0B8A68] dark:border-[#2A323B] dark:bg-[#0E1318] dark:text-[#F6F7F5] dark:focus:border-[#22C79A]'

function SubmitButton() {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-md bg-[#0B8A68] px-4 py-2.5 font-medium text-white transition hover:bg-[#097355] disabled:opacity-60 dark:bg-[#22C79A] dark:text-[#0B0F14]"
    >
      {pending ? 'Signing in...' : 'Sign in'}
    </button>
  )
}

export default function SignInPage() {
  const [state, formAction] = useActionState(signIn, null)
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')

  return (
    <div className="rounded-xl border border-[#E2E5E0] bg-white p-6 dark:border-[#232A32] dark:bg-[#141A20]">
      <h2 className="mb-5 text-xl font-semibold text-[#0B0F14] dark:text-[#F6F7F5]">
        Welcome back
      </h2>

      <form action={formAction} className="flex flex-col gap-4">
        <div>
          <label htmlFor="identifier" className={labelClass}>
            Email or username
          </label>
          <input
            id="identifier"
            name="identifier"
            type="text"
            required
            autoComplete="username"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="password" className={labelClass}>Password</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </div>

        {state?.error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {state.error}
          </p>
        )}

        <SubmitButton />
      </form>

      <p className="mt-4 text-center text-sm text-[#3F4650] dark:text-[#9BA5B2]">
        Don&apos;t have an account?{' '}
        <Link href="/sign-up" className="text-[#0B8A68] hover:underline dark:text-[#22C79A]">
          Sign up
        </Link>
      </p>
    </div>
  )
}