'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { useRouter } from 'next/navigation'
import { updateProfile, type ProfileField, type ProfileFormState } from '@/app/chat/actions'
import EmojiButton from '@/app/components/emoji/EmojiButton'
import { insertAtCursor } from '@/app/components/emoji/insertAtCursor'
import { BIO_MAX_CHARS, bioLength } from './bio'

const USERNAME_RE = /^[a-z0-9_]{3,20}$/
const BIO_WARN_AT = 140

// Same field styles as the sign-up form.
const labelClass = 'mb-1 block text-sm font-medium text-[#0B0F14] dark:text-[#F6F7F5]'
const inputBase = 'w-full rounded-md border bg-white px-3 py-2 text-[#0B0F14] outline-none dark:bg-[#0E1318] dark:text-[#F6F7F5]'
const inputOk = 'border-[#D8DCD6] focus:border-[#0B8A68] dark:border-[#2A323B] dark:focus:border-[#22C79A]'
const inputBad = 'border-red-500 focus:border-red-500'

function SaveButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="rounded-md bg-[#0B8A68] px-5 py-2.5 font-medium text-white transition hover:bg-[#097355] disabled:opacity-60 dark:bg-[#22C79A] dark:text-[#0B0F14]"
    >
      {pending ? 'Saving...' : 'Save'}
    </button>
  )
}

export default function ProfileForm({ initial }: {
  initial: { firstName: string, lastName: string, username: string, phone: string, bio: string }
}) {
  const router = useRouter()
  const [state, formAction] = useActionState<ProfileFormState, FormData>(updateProfile, null)

  // Every field lives in state so a failed save leaves what was typed in place.
  const [firstName, setFirstName] = useState(initial.firstName)
  const [lastName, setLastName] = useState(initial.lastName)
  const [username, setUsername] = useState(initial.username)
  const [phone, setPhone] = useState(initial.phone)
  const [bio, setBio] = useState(initial.bio)
  const [usernameTouched, setUsernameTouched] = useState(false)
  const bioRef = useRef<HTMLTextAreaElement>(null)

  // The server's flag stays on its field until that field is edited.
  const [clearedFlagFor, setClearedFlagFor] = useState<ProfileFormState>(null)
  const flagged: ProfileField | null =
    state && 'field' in state && clearedFlagFor !== state ? state.field : null
  const clearFlag = (field: ProfileField) => {
    if (flagged === field) setClearedFlagFor(state)
  }

  useEffect(() => {
    if (state && 'saved' in state) router.refresh()
  }, [state, router])

  const bioCount = bioLength(bio)
  const counterColour = bioCount >= BIO_MAX_CHARS
    ? 'text-red-600 dark:text-red-400'
    : bioCount > BIO_WARN_AT
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-gray-500'

  // The browser stops at 160 characters; the database check stays the real guard.
  const setBioWithinLimit = (next: string) => {
    setBio(bioLength(next) > BIO_MAX_CHARS ? [...next].slice(0, BIO_MAX_CHARS).join('') : next)
    clearFlag('bio')
  }

  const usernameBad = flagged === 'username' || (usernameTouched && username.length > 0 && !USERNAME_RE.test(username))
  const fieldClass = (field: ProfileField, bad = flagged === field) => `${inputBase} ${bad ? inputBad : inputOk}`
  const fieldError = (field: ProfileField) =>
    flagged === field && state && 'error' in state
      ? <p className="mt-1 text-xs text-red-600 dark:text-red-400">{state.error}</p>
      : null

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex gap-3">
        <div className="flex-1 min-w-0">
          <label htmlFor="firstName" className={labelClass}>First name</label>
          <input
            id="firstName"
            name="firstName"
            type="text"
            required
            autoComplete="given-name"
            aria-invalid={flagged === 'firstName'}
            value={firstName}
            onChange={e => { setFirstName(e.target.value); clearFlag('firstName') }}
            className={fieldClass('firstName')}
          />
          {fieldError('firstName')}
        </div>
        <div className="flex-1 min-w-0">
          <label htmlFor="lastName" className={labelClass}>Last name</label>
          <input
            id="lastName"
            name="lastName"
            type="text"
            required
            autoComplete="family-name"
            aria-invalid={flagged === 'lastName'}
            value={lastName}
            onChange={e => { setLastName(e.target.value); clearFlag('lastName') }}
            className={fieldClass('lastName')}
          />
          {fieldError('lastName')}
        </div>
      </div>

      <div>
        <label htmlFor="bio" className={labelClass}>Bio</label>
        <div className="relative">
          <textarea
            ref={bioRef}
            id="bio"
            name="bio"
            rows={1}
            aria-invalid={flagged === 'bio'}
            aria-describedby="bio-count"
            value={bio}
            onChange={e => setBioWithinLimit(e.target.value)}
            placeholder="Tell people a little about yourself"
            className={`${fieldClass('bio')} block resize-none [field-sizing:content] min-h-[2.75rem] max-h-[6.5rem] overflow-y-auto pr-24 whitespace-pre-wrap [overflow-wrap:anywhere]`}
          />
          <div className="absolute bottom-1 right-1 flex items-center">
            <span id="bio-count" aria-live="polite" className={`text-xs tabular-nums mr-1 ${counterColour}`}>
              {bioCount}/{BIO_MAX_CHARS}
            </span>
            <EmojiButton
              align="right"
              onSelect={emoji => {
                if (bioLength(bio) + bioLength(emoji) > BIO_MAX_CHARS) return
                insertAtCursor(bioRef.current, bio, emoji, setBioWithinLimit)
              }}
              className="p-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 focus:outline-none"
            />
          </div>
        </div>
        {fieldError('bio')}
        <p className="mt-1 text-xs text-[#5A6270] dark:text-[#9BA5B2]">Leave it empty for no bio.</p>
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
          onChange={e => {
            setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))
            clearFlag('username')
          }}
          onBlur={() => setUsernameTouched(true)}
          className={fieldClass('username', usernameBad)}
        />
        {fieldError('username')}
        <p id="username-help" className={`mt-1 text-xs ${usernameBad ? 'text-red-600 dark:text-red-400' : 'text-[#5A6270] dark:text-[#9BA5B2]'}`}>
          3 to 20 characters. Lowercase letters, numbers and underscores only.
        </p>
      </div>

      <div>
        <label htmlFor="phone" className={labelClass}>Phone number</label>
        <input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          aria-invalid={flagged === 'phone'}
          value={phone}
          onChange={e => { setPhone(e.target.value); clearFlag('phone') }}
          placeholder="Optional"
          className={fieldClass('phone')}
        />
        {fieldError('phone')}
      </div>

      {state && 'error' in state && state.field === null && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{state.error}</p>
      )}

      <div className="flex items-center justify-end gap-3">
        {state && 'saved' in state && <span className="text-sm text-[#0B8A68] dark:text-[#22C79A]">Saved</span>}
        <SaveButton disabled={bioCount > BIO_MAX_CHARS} />
      </div>
    </form>
  )
}
