// Helpers shared by the group chat, group info screen and chat list.

export const GROUP_TITLE_MAX = 60
export const GROUP_DESCRIPTION_MAX = 300

// System notices are written by database triggers with these shapes.
export interface MessageEvent {
  type: 'group_created' | 'member_added' | 'member_removed' | 'member_left' | 'title_changed' | 'icon_changed' | string
  actor?: string | null
  target?: string | null
  targets?: string[] | null
  value?: string | null
}

// Sender name colours for group chats, readable on white and on ink.
const NAME_COLOURS = [
  'text-[#0B8A68] dark:text-[#22C79A]',
  'text-[#B4531B] dark:text-[#F0965A]',
  'text-[#6D3FC0] dark:text-[#B794F4]',
  'text-[#1D6FB8] dark:text-[#63B3ED]',
  'text-[#B8326B] dark:text-[#F687B3]',
  'text-[#8A6D0B] dark:text-[#E9C46A]',
  'text-[#2F7D32] dark:text-[#81C784]',
  'text-[#A2302F] dark:text-[#FC8181]',
]

// Derived from the user id, so a person keeps the same colour across reloads.
export function nameColour(userId: string) {
  let hash = 0
  for (let i = 0; i < userId.length; i++) hash = (hash * 31 + userId.charCodeAt(i)) | 0
  return NAME_COLOURS[Math.abs(hash) % NAME_COLOURS.length]
}

export function firstName(displayName: string | null | undefined) {
  return displayName?.trim().split(/\s+/)[0] || 'Someone'
}

// The text of a system notice. Names come from public_profiles; anyone who
// cannot be resolved reads "Someone" rather than a raw id.
export function describeEvent(
  event: MessageEvent,
  currentUserId: string,
  names: Record<string, string | null | undefined>,
  kind: 'group' | 'channel' = 'group'
) {
  const who = (id: string | null | undefined) =>
    !id ? 'Someone' : id === currentUserId ? 'You' : names[id] || 'Someone'
  const list = (ids: string[]) => {
    const shown = ids.map(who)
    return shown.length <= 1 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
  }

  switch (event.type) {
    case 'group_created': {
      const targets = (event.targets ?? []).filter(id => id !== event.actor)
      if (kind === 'channel') return `${who(event.actor)} created this channel`
      return `${who(event.actor)} created this group${targets.length ? ` and added ${list(targets)}` : ''}`
    }
    case 'member_added':
      return `${who(event.actor)} added ${who(event.target)}`
    case 'member_removed':
      return `${who(event.actor)} removed ${who(event.target)}`
    case 'member_left':
      return `${who(event.target)} left`
    case 'title_changed':
      return `${who(event.actor)} changed the name to ${event.value ?? ''}`
    case 'icon_changed':
      return `${who(event.actor)} changed the group icon`
    default:
      return 'The group was updated'
  }
}

// Every user id a notice refers to, so their names can be looked up.
export function eventUserIds(event: MessageEvent) {
  return [event.actor, event.target, ...(event.targets ?? [])].filter((id): id is string => !!id)
}

// "Aanu, Michael, Justin and 4 others"
export function memberSummary(names: string[], max = 3) {
  if (names.length <= max) {
    return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  }
  const rest = names.length - max
  return `${names.slice(0, max).join(', ')} and ${rest} ${rest === 1 ? 'other' : 'others'}`
}

// A channel shows only these notices. Joins and departures are still
// written, but a channel with hundreds of subscribers would be mostly them.
const CHANNEL_EVENTS = new Set(['group_created', 'title_changed', 'icon_changed'])

export function isEventShown(event: MessageEvent, kind: 'direct' | 'group' | 'channel') {
  return kind !== 'channel' || CHANNEL_EVENTS.has(event.type)
}

// muted_until in the future means muted; null or past means not.
export function isMuted(mutedUntil: string | null | undefined) {
  return !!mutedUntil && new Date(mutedUntil).getTime() > Date.now()
}

// "Always" is stored as a far-future time rather than Postgres infinity,
// which JavaScript dates cannot represent.
export const MUTE_ALWAYS = '2999-12-31T23:59:59Z'

// The database's refusal for a non-admin posting in a channel.
export const CHANNEL_POST_REFUSED = 'Only admins can post in a channel'
