'use client'

import { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Avatar from '@/app/components/Avatar'
import MemberPicker, { type Person } from '@/app/chat/member-picker'
import AttachmentPreview from '@/app/chat/[id]/attachment-preview'
import { createGroup, type GroupDetailsField } from '@/app/chat/actions'
import { uploadGroupIcon } from '@/app/chat/group-icon-storage'
import { GROUP_TITLE_MAX, GROUP_DESCRIPTION_MAX } from '@/app/chat/group-utils'
import { bioLength } from '@/app/chat/settings/profile/bio'

const inputBase = 'w-full rounded-md border bg-white px-3 py-2 text-[#0B0F14] outline-none dark:bg-[#0E1318] dark:text-[#F6F7F5]'
const inputOk = 'border-[#D8DCD6] focus:border-[#0B8A68] dark:border-[#2A323B] dark:focus:border-[#22C79A]'
const inputBad = 'border-red-500 focus:border-red-500'

function counterColour(count: number, max: number) {
  if (count > max) return 'text-red-600 dark:text-red-400'
  if (count > max * 0.875) return 'text-amber-600 dark:text-amber-400'
  return 'text-gray-500'
}

export default function NewGroupForm({ currentUserId, kind = 'group' }: {
  currentUserId: string
  kind?: 'group' | 'channel'
}) {
  const isChannel = kind === 'channel'
  const noun = isChannel ? 'channel' : 'group' 
  const router = useRouter()
  const [step, setStep] = useState<1 | 2>(1)
  const [members, setMembers] = useState<Person[]>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [iconFile, setIconFile] = useState<File | null>(null)
  const [icon, setIcon] = useState<Blob | null>(null)
  const [error, setError] = useState<{ message: string, field: GroupDetailsField | null } | null>(null)
  const [busy, setBusy] = useState(false)

  const iconPreview = useMemo(() => (icon ? URL.createObjectURL(icon) : null), [icon])
  useEffect(() => () => { if (iconPreview) URL.revokeObjectURL(iconPreview) }, [iconPreview])

  const titleCount = bioLength(title.trim())
  const descriptionCount = bioLength(description.trim())
  const flagged = error?.field ?? null

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const result = await createGroup(title, description, members.map(m => m.id), kind)
    if (!result.id) {
      setError({ message: result.error ?? `Could not create the ${noun}.`, field: result.field ?? null })
      setBusy(false)
      return
    }
    // The icon goes up once the group exists and you are its owner.
    if (icon) {
      try {
        await uploadGroupIcon(result.id, icon)
      } catch (err) {
        console.error('Group icon upload failed:', err)
      }
    }
    router.push(`/chat/${result.id}`)
  }

  return (
    <div className="flex-1 flex flex-col p-4 w-full max-w-2xl mx-auto overflow-y-auto">
      <div className="flex items-center mb-6 mt-2">
        {step === 1 ? (
          <Link href="/chat/new" aria-label="Back" className="mr-3 text-gray-500 hover:text-gray-900 dark:hover:text-gray-100">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          </Link>
        ) : (
          <button type="button" onClick={() => setStep(1)} aria-label="Back to members" className="mr-3 text-gray-500 hover:text-gray-900 dark:hover:text-gray-100">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
        )}
        <div>
          <h1 className="text-2xl font-bold font-display">{isChannel ? 'New channel' : 'New group'}</h1>
          <p className="text-sm text-gray-500">{step === 1 ? (isChannel ? 'Add subscribers' : 'Add members') : `Name your ${noun}`}</p>
        </div>
      </div>

      {step === 1 ? (
        <>
          {isChannel && (
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">Only admins can post in a channel. Everyone else can read and react.</p>
          )}
          <MemberPicker currentUserId={currentUserId} selected={members} onChange={setMembers} />
          <div className="sticky bottom-0 pt-4 pb-2 mt-auto bg-[#F6F7F5] dark:bg-[#0E1318] flex justify-end">
            <button
              type="button"
              disabled={!isChannel && members.length === 0}
              onClick={() => setStep(2)}
              className="rounded-md bg-[#0B8A68] px-5 py-2.5 font-medium text-white hover:bg-[#097355] disabled:opacity-60 dark:bg-[#22C79A] dark:text-[#0B0F14]"
            >
              Next{members.length > 0 ? ` (${members.length})` : ''}
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={create} className="flex flex-col gap-4">
          <div className="flex flex-col items-center">
            <label className="relative cursor-pointer group" aria-label={`Choose a ${noun} icon`}>
              {iconPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={iconPreview} alt="" className="w-24 h-24 rounded-full object-cover" />
              ) : (
                <Avatar group name={title} className="w-24 h-24" />
              )}
              <span className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full flex items-center justify-center bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] border-2 border-[#F6F7F5] dark:border-[#0E1318] group-hover:brightness-110">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file?.type.startsWith('image/')) setIconFile(file)
                }}
              />
            </label>
            <span className="text-xs text-gray-500 mt-2">{isChannel ? 'Channel' : 'Group'} icon (optional)</span>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="group-title" className="text-sm font-medium">{isChannel ? 'Channel name' : 'Group name'}</label>
              <span className={`text-xs tabular-nums ${counterColour(titleCount, GROUP_TITLE_MAX)}`}>{titleCount}/{GROUP_TITLE_MAX}</span>
            </div>
            <input
              id="group-title"
              required
              value={title}
              onChange={e => { setTitle(e.target.value); if (flagged === 'title') setError(null) }}
              aria-invalid={flagged === 'title'}
              className={`${inputBase} ${flagged === 'title' ? inputBad : inputOk}`}
            />
            {flagged === 'title' && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error?.message}</p>}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="group-description" className="text-sm font-medium">Description <span className="text-gray-500 font-normal">(optional)</span></label>
              <span className={`text-xs tabular-nums ${counterColour(descriptionCount, GROUP_DESCRIPTION_MAX)}`}>{descriptionCount}/{GROUP_DESCRIPTION_MAX}</span>
            </div>
            <textarea
              id="group-description"
              rows={3}
              value={description}
              onChange={e => { setDescription(e.target.value); if (flagged === 'description') setError(null) }}
              aria-invalid={flagged === 'description'}
              className={`${inputBase} resize-none ${flagged === 'description' ? inputBad : inputOk}`}
            />
            {flagged === 'description' && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error?.message}</p>}
          </div>

          {isChannel ? (
            <p className="text-sm text-gray-500">
              {members.length} {members.length === 1 ? 'subscriber' : 'subscribers'}. Only admins can post in a channel. Everyone else can read and react.
            </p>
          ) : (
            <p className="text-sm text-gray-500">{members.length} {members.length === 1 ? 'member' : 'members'} plus you</p>
          )}

          {error && error.field === null && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error.message}</p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || titleCount < 1 || titleCount > GROUP_TITLE_MAX || descriptionCount > GROUP_DESCRIPTION_MAX}
              className="rounded-md bg-[#0B8A68] px-5 py-2.5 font-medium text-white hover:bg-[#097355] disabled:opacity-60 dark:bg-[#22C79A] dark:text-[#0B0F14]"
            >
              {busy ? 'Creating...' : `Create ${noun}`}
            </button>
          </div>
        </form>
      )}

      {iconFile && (
        <AttachmentPreview
          avatar
          file={iconFile}
          kind="image"
          onCancel={() => setIconFile(null)}
          onSend={prepared => {
            setIconFile(null)
            setIcon(prepared.blob)
          }}
        />
      )}
    </div>
  )
}
