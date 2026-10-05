'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Avatar from '@/app/components/Avatar'
import MemberPicker, { type Person } from '@/app/chat/member-picker'
import AttachmentPreview from '@/app/chat/[id]/attachment-preview'
import { ConfirmDialog } from '@/app/chat/[id]/dialogs'
import {
  updateGroupDetails, addGroupMembers, removeGroupMember, setMemberRole, leaveGroup,
  type GroupDetailsField,
} from '@/app/chat/actions'
import { uploadGroupIcon } from '@/app/chat/group-icon-storage'
import { GROUP_TITLE_MAX, GROUP_DESCRIPTION_MAX } from '@/app/chat/group-utils'
import { bioLength } from '@/app/chat/settings/profile/bio'

export interface GroupMember {
  id: string
  role: 'owner' | 'admin' | 'member'
  display_name: string | null
  username: string | null
  avatar_url: string | null
}

const inputBase = 'w-full rounded-md border bg-white px-3 py-2 text-[#0B0F14] outline-none dark:bg-[#0E1318] dark:text-[#F6F7F5]'
const inputOk = 'border-[#D8DCD6] focus:border-[#0B8A68] dark:border-[#2A323B] dark:focus:border-[#22C79A]'
const inputBad = 'border-red-500 focus:border-red-500'

function counterColour(count: number, max: number) {
  if (count > max) return 'text-red-600 dark:text-red-400'
  if (count > max * 0.875) return 'text-amber-600 dark:text-amber-400'
  return 'text-gray-500'
}

export default function GroupInfo({
  conversationId, currentUserId, myRole, title, description, avatarUrl, createdAt, members, memberCount, kind,
}: {
  conversationId: string
  currentUserId: string
  myRole: GroupMember['role']
  title: string
  description: string
  avatarUrl: string | null
  createdAt: string
  // Everyone in a group; in a channel, only admins see subscribers, so a
  // member receives just the admins here and the total in memberCount.
  members: GroupMember[]
  memberCount: number
  kind: 'group' | 'channel'
}) {
  const isChannel = kind === 'channel'
  const noun = isChannel ? 'channel' : 'group'
  const people = (n: number) => `${n} ${isChannel ? (n === 1 ? 'subscriber' : 'subscribers') : (n === 1 ? 'member' : 'members')}`
  const router = useRouter()
  // The interface only offers what your role allows; the database enforces it.
  const isAdmin = myRole === 'admin' || myRole === 'owner'

  const [editing, setEditing] = useState(false)
  const [draftTitle, setDraftTitle] = useState(title)
  const [draftDescription, setDraftDescription] = useState(description)
  const [detailsError, setDetailsError] = useState<{ message: string, field: GroupDetailsField | null } | null>(null)
  const [saving, setSaving] = useState(false)

  const [iconFile, setIconFile] = useState<File | null>(null)
  const [iconBusy, setIconBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [toAdd, setToAdd] = useState<Person[]>([])
  const [actionsFor, setActionsFor] = useState<GroupMember | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<GroupMember | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const titleCount = bioLength(draftTitle.trim())
  const descriptionCount = bioLength(draftDescription.trim())
  const flagged = detailsError?.field ?? null
  const othersRemain = members.some(m => m.id !== currentUserId)
  const nameOf = (m: GroupMember) => (m.id === currentUserId ? 'You' : m.display_name || 'Someone')

  const run = async (action: () => Promise<{ error?: string }>) => {
    setError(null)
    const result = await action()
    if (result.error) setError(result.error)
    else router.refresh()
    return !result.error
  }

  const saveDetails = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setDetailsError(null)
    const result = await updateGroupDetails(conversationId, draftTitle, draftDescription)
    setSaving(false)
    if (result.error) {
      setDetailsError({ message: result.error, field: result.field ?? null })
      return
    }
    setEditing(false)
    router.refresh()
  }

  return (
    <div className="flex-1 flex flex-col p-4 w-full max-w-2xl mx-auto overflow-y-auto">
      <div className="flex items-center mb-6 mt-2">
        <Link href={`/chat/${conversationId}`} aria-label="Back to the chat" className="mr-3 text-gray-500 hover:text-gray-900 dark:hover:text-gray-100">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        </Link>
        <h1 className="text-2xl font-bold font-display">{isChannel ? 'Channel info' : 'Group info'}</h1>
      </div>

      <div className="flex flex-col items-center text-center mb-6">
        <div className="relative mb-3">
          <Avatar group url={avatarUrl} name={title} className="w-24 h-24" />
          {iconBusy && (
            <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center">
              <span className="w-8 h-8 border-[3px] border-white border-t-transparent rounded-full animate-spin" />
            </div>
          )}
          {isAdmin && (
            <label className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full flex items-center justify-center bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] border-2 border-[#F6F7F5] dark:border-[#0E1318] cursor-pointer hover:brightness-110 focus-within:ring-2 focus-within:ring-[#0B8A68]">
              <span className="sr-only">Change {noun} icon</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={iconBusy}
                onChange={e => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file?.type.startsWith('image/')) setIconFile(file)
                }}
              />
            </label>
          )}
        </div>

        {editing ? (
          <form onSubmit={saveDetails} className="w-full flex flex-col gap-3 text-left">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="group-title" className="text-sm font-medium">{isChannel ? 'Channel name' : 'Group name'}</label>
                <span className={`text-xs tabular-nums ${counterColour(titleCount, GROUP_TITLE_MAX)}`}>{titleCount}/{GROUP_TITLE_MAX}</span>
              </div>
              <input
                id="group-title"
                value={draftTitle}
                onChange={e => { setDraftTitle(e.target.value); if (flagged === 'title') setDetailsError(null) }}
                aria-invalid={flagged === 'title'}
                className={`${inputBase} ${flagged === 'title' ? inputBad : inputOk}`}
              />
              {flagged === 'title' && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{detailsError?.message}</p>}
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="group-description" className="text-sm font-medium">Description</label>
                <span className={`text-xs tabular-nums ${counterColour(descriptionCount, GROUP_DESCRIPTION_MAX)}`}>{descriptionCount}/{GROUP_DESCRIPTION_MAX}</span>
              </div>
              <textarea
                id="group-description"
                rows={3}
                value={draftDescription}
                onChange={e => { setDraftDescription(e.target.value); if (flagged === 'description') setDetailsError(null) }}
                aria-invalid={flagged === 'description'}
                className={`${inputBase} resize-none ${flagged === 'description' ? inputBad : inputOk}`}
              />
              {flagged === 'description' && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{detailsError?.message}</p>}
            </div>
            {detailsError && detailsError.field === null && <p className="text-sm text-red-600 dark:text-red-400">{detailsError.message}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setEditing(false); setDraftTitle(title); setDraftDescription(description); setDetailsError(null) }}
                className="px-4 py-2 text-sm font-medium rounded-lg hover:bg-gray-100 dark:hover:bg-[#1A2128]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || titleCount < 1 || titleCount > GROUP_TITLE_MAX || descriptionCount > GROUP_DESCRIPTION_MAX}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <h2 className="font-display text-xl font-semibold break-words [overflow-wrap:anywhere]">{title}</h2>
            {/* A channel's description is what tells people what it is. */}
            {description && (
              <p className={`mt-2 whitespace-pre-wrap [overflow-wrap:anywhere] max-w-md ${isChannel ? 'text-base' : 'text-sm'}`}>{description}</p>
            )}
            <p className="mt-2 text-xs text-gray-500">
              Created {new Date(createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
              {' · '}
              {people(memberCount)}
            </p>
            {isAdmin && (
              <button onClick={() => setEditing(true)} className="mt-3 text-sm font-medium text-[#0B8A68] dark:text-[#22C79A] hover:underline">
                Edit name and description
              </button>
            )}
          </>
        )}
      </div>

      {error && <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

      <section className="mb-6">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            {isChannel && !isAdmin ? 'Admins' : people(memberCount)}
          </h3>
          {isAdmin && (
            <button onClick={() => { setToAdd([]); setAdding(true) }} className="text-sm font-medium text-[#0B8A68] dark:text-[#22C79A] hover:underline">
              {isChannel ? 'Add subscribers' : 'Add members'}
            </button>
          )}
        </div>
        <ul className="bg-white dark:bg-[#0B0F14] rounded-lg border border-gray-200 dark:border-gray-800 divide-y divide-gray-200 dark:divide-gray-800">
          {members.map(member => {
            // Admins manage everyone except themselves and the owner, whose
            // role nobody can change.
            const manageable = isAdmin && member.id !== currentUserId && member.role !== 'owner'
            const row = (
              <>
                <Avatar url={member.avatar_url} name={member.display_name} className="w-10 h-10 text-sm flex-shrink-0" />
                <span className="flex-1 min-w-0 text-left">
                  <span className="block font-medium truncate">{nameOf(member)}</span>
                  {member.username && <span className="block text-sm text-gray-500 truncate">@{member.username}</span>}
                </span>
                {member.role !== 'member' && (
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[#0B8A68]/10 dark:bg-[#22C79A]/15 text-[#0B8A68] dark:text-[#22C79A] flex-shrink-0">
                    {member.role === 'owner' ? 'Owner' : 'Admin'}
                  </span>
                )}
              </>
            )
            return (
              <li key={member.id}>
                {manageable ? (
                  <button onClick={() => setActionsFor(member)} className="w-full flex items-center gap-3 p-3 hover:bg-gray-50 dark:hover:bg-[#0E1318]">
                    {row}
                  </button>
                ) : (
                  <div className="flex items-center gap-3 p-3">{row}</div>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <button
        onClick={() => setConfirmLeave(true)}
        className="self-start mb-8 text-sm font-medium text-red-600 dark:text-red-400 hover:underline"
      >
        {isChannel ? 'Unfollow' : 'Leave group'}
      </button>

      {/* Actions on one member, admins only. */}
      {actionsFor && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40 dark:bg-black/60" onClick={() => setActionsFor(null)} />
          <div role="menu" aria-label={`Manage ${nameOf(actionsFor)}`} className="relative w-full sm:max-w-xs rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#141A20] border border-gray-200 dark:border-gray-800 shadow-xl py-2">
            <p className="px-4 py-2 text-sm font-semibold truncate">{nameOf(actionsFor)}</p>
            <button
              role="menuitem"
              onClick={() => {
                const member = actionsFor
                setActionsFor(null)
                run(() => setMemberRole(conversationId, member.id, member.role === 'admin' ? 'member' : 'admin'))
              }}
              className="w-full text-left px-4 py-3 text-sm font-medium hover:bg-gray-50 dark:hover:bg-[#1A2128]"
            >
              {actionsFor.role === 'admin' ? 'Dismiss as admin' : 'Make group admin'}
            </button>
            <button
              role="menuitem"
              onClick={() => { setConfirmRemove(actionsFor); setActionsFor(null) }}
              className="w-full text-left px-4 py-3 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/10"
            >
              Remove from {noun}
            </button>
          </div>
        </div>
      )}

      {confirmRemove && (
        <ConfirmDialog
          title={`Remove ${confirmRemove.display_name || 'this person'} from the ${noun}?`}
          confirmLabel="Remove"
          destructive
          onConfirm={async () => {
            const result = await removeGroupMember(conversationId, confirmRemove.id)
            if (result.error) throw new Error(result.error)
            router.refresh()
          }}
          onClose={() => setConfirmRemove(null)}
        />
      )}

      {confirmLeave && (
        <ConfirmDialog
          title={isChannel ? 'Unfollow this channel?' : 'Leave this group?'}
          message={myRole === 'owner' && othersRemain
            ? 'You are the owner. Leaving will pass ownership to another member.'
            : isChannel ? 'You will stop seeing new posts from this channel.' : 'You will stop receiving messages from this group.'}
          confirmLabel={isChannel ? 'Unfollow' : 'Leave'}
          destructive
          onConfirm={async () => {
            const result = await leaveGroup(conversationId)
            if (result.error) throw new Error(result.error)
            router.push('/chat')
          }}
          onClose={() => setConfirmLeave(false)}
        />
      )}

      {adding && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40 dark:bg-black/60" onClick={() => setAdding(false)} />
          <div role="dialog" aria-modal="true" aria-label={isChannel ? 'Add subscribers' : 'Add members'} className="relative w-full sm:max-w-md max-h-[85vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#141A20] border border-gray-200 dark:border-gray-800 shadow-xl p-4">
            <h2 className="font-display text-lg font-semibold mb-3">{isChannel ? 'Add subscribers' : 'Add members'}</h2>
            <div className="flex-1 min-h-0 overflow-y-auto">
              <MemberPicker
                currentUserId={currentUserId}
                excludeIds={members.map(m => m.id)}
                selected={toAdd}
                onChange={setToAdd}
              />
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button onClick={() => setAdding(false)} className="px-4 py-2 text-sm font-medium rounded-lg hover:bg-gray-100 dark:hover:bg-[#1A2128]">
                Cancel
              </button>
              <button
                disabled={toAdd.length === 0}
                onClick={async () => {
                  const ok = await run(() => addGroupMembers(conversationId, toAdd.map(p => p.id)))
                  if (ok) setAdding(false)
                }}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#0B8A68] dark:bg-[#22C79A] text-white dark:text-[#0B0F14] disabled:opacity-60"
              >
                Add{toAdd.length > 0 ? ` ${toAdd.length}` : ''}
              </button>
            </div>
          </div>
        </div>
      )}

      {iconFile && (
        <AttachmentPreview
          avatar
          file={iconFile}
          kind="image"
          onCancel={() => setIconFile(null)}
          onSend={async prepared => {
            setIconFile(null)
            setIconBusy(true)
            setError(null)
            try {
              await uploadGroupIcon(conversationId, prepared.blob)
              router.refresh()
            } catch (err) {
              setError(err instanceof Error ? err.message : `Could not change the ${noun} icon.`)
            } finally {
              setIconBusy(false)
            }
          }}
        />
      )}
    </div>
  )
}
