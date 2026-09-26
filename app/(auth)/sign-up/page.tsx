'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { signUp } from '../../auth/actions'

const USERNAME_RE = /^[a-z0-9_]{3,20}$/

const labelClass =
  'mb-1 block text-sm font-medium text-[#0B0F14] dark:text-[#F6F7F5]'
const inputBase =
  'w-full rounded-md border bg-white px-3 py-2 text-[#0B0F14] outline-none dark:bg-[#0E1318] dark:text-[#F6F7F5]'
const inputOk =
  'border-[#D8DCD6] focus:border-[#0B8A68] dark:border-[#2A323B] dark:focus:border-[#22C79A]'
const inputBad = 'border-red-500 focus:border-red-500'

function SubmitButton() {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-md bg-[#0B8A68] px-4 py-2.5 font-medium text-white transition hover:bg-[#097355] disabled:opacity-60 dark:bg-[#22C79A] dark:text-[#0B0F14]"
    >
      {pending ? 'Creating account...' : 'Sign up'}
    </button>
  )
}

export default function SignUpPage() {
  const [state, formAction] = useActionState(signUp, null)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [usernameTouched, setUsernameTouched] = useState(false)

  const usernameBad =
    usernameTouched && username.length > 0 && !USERNAME_RE.test(username)

  return (
    <div className="rounded-xl border border-[#E2E5E0] bg-white p-6 dark:border-[#232A32] dark:bg-[#141A20]">
      <h2 className="mb-5 text-xl font-semibold text-[#0B0F14] dark:text-[#F6F7F5]">
        Create your account
      </h2>

      <form action={formAction} className="flex flex-col gap-4">
        <div className="flex gap-3">
          <div className="flex-1">
            <label htmlFor="firstName" className={labelClass}>First name</label>
            <input
              id="firstName"
              name="firstName"
              type="text"
              required
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className={`${inputBase} ${inputOk}`}
            />
          </div>
          <div className="flex-1">
            <label htmlFor="lastName" className={labelClass}>Last name</label>
            <input
              id="lastName"
              name="lastName"
              type="text"
              required
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className={`${inputBase} ${inputOk}`}
            />
          </div>
        </div>

        <div>
          <label htmlFor="username" className={labelClass}>Username</label>
          <input
            id="username"
            name="username"
            type="text"
            required
            autoComplete="username"
            aria-invalid={usernameBad}
            aria-describedby="username-help"
            value={username}
            onChange={(e) =>
              setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))
            }
            onBlur={() => setUsernameTouched(true)}
            className={`${inputBase} ${usernameBad ? inputBad : inputOk}`}
          />
          <p
            id="username-help"
            className={`mt-1 text-xs ${
              usernameBad
                ? 'text-red-600 dark:text-red-400'
                : 'text-[#5A6270] dark:text-[#9BA5B2]'
            }`}
          >
            3 to 20 characters. Lowercase letters, numbers and underscores only.
          </p>
        </div>

        <div>
          <label htmlFor="email" className={labelClass}>Email</label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${inputBase} ${inputOk}`}
          />
        </div>

        <div>
          <label htmlFor="password" className={labelClass}>Password</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${inputBase} ${inputOk}`}
          />
          <p className="mt-1 text-xs text-[#5A6270] dark:text-[#9BA5B2]">
            At least 8 characters.
          </p>
        </div>

        {state?.error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {state.error}
          </p>
        )}

        <SubmitButton />
      </form>

      <p className="mt-4 text-center text-sm text-[#3F4650] dark:text-[#9BA5B2]">
        Already have an account?{' '}
        <Link href="/sign-in" className="text-[#0B8A68] hover:underline dark:text-[#22C79A]">
          Sign in
        </Link>
      </p>
    </div>
  )
}