import { parseTemplateText } from '@/lib/parseRoutine'
import { normalizeAdded, normalizeFocus, normalizeOrder, normalizeRemoved } from '@/lib/roomOrder'
import { toDateStr } from '@/lib/sessionStats'
import type { PartnerRoomRow } from '@/lib/supabase/database.types'

/** How many people a room holds (join_room's limit). */
export const ROOM_MAX = 8
/** How many partners the Friends tab lists before "See all". */
export const PARTNERS_SHOWN = 10

/** Monday of the week `now` is in, as local `YYYY-MM-DD`. */
export function weekStartStr(now: Date = new Date()): string {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return toDateStr(monday)
}

/** What the partner list needs from a shared workout. */
export interface PartnerPost {
  posterId: string
  createdAt: string
  session: { date: string }
}

export interface PartnerRow<P extends PartnerPost> {
  id: string
  name: string
  favorite: boolean
  inRoom: boolean
  /** Their newest shared workout we know of. */
  last?: P
  /** Days they trained this week (local `YYYY-MM-DD`). */
  days: string[]
}

const newestFirst = (a: PartnerPost, b: PartnerPost) =>
  b.session.date.localeCompare(a.session.date) || b.createdAt.localeCompare(a.createdAt)

/**
 * Everyone you follow as a row of the week: favourites first, then whoever
 * trained most recently, and the ones with nothing shared lately last, by
 * name. Never ordered by how much anyone trained, so no one is shown last
 * for training less.
 */
export function partnerRows<P extends PartnerPost>(
  following: readonly { id: string; displayName: string }[],
  posts: readonly P[],
  favorites: ReadonlySet<string>,
  inRoom: ReadonlySet<string>,
  now: Date = new Date(),
): PartnerRow<P>[] {
  const monday = weekStartStr(now)
  const today = toDateStr(now)
  const sorted = [...posts].sort(newestFirst)

  const rows = following.map((person) => {
    const theirs = sorted.filter((post) => post.posterId === person.id)
    const days = [
      ...new Set(theirs.map((p) => p.session.date).filter((d) => d >= monday && d <= today)),
    ]
    return {
      id: person.id,
      name: person.displayName,
      favorite: favorites.has(person.id),
      inRoom: inRoom.has(person.id),
      last: theirs[0],
      days,
    }
  })

  return rows.sort(
    (a, b) =>
      Number(b.favorite) - Number(a.favorite) ||
      (a.last && b.last ? newestFirst(a.last, b.last) : Number(!!b.last) - Number(!!a.last)) ||
      a.name.localeCompare(b.name),
  )
}

/** Which exercise of how many the host is on, for a room in progress. */
export function roomProgress(
  room: Pick<
    PartnerRoomRow,
    'status' | 'routine_wtt' | 'exercise_order' | 'removed_slots' | 'added_exercises' | 'focus_slot'
  >,
): { current: number; total: number } | null {
  if (room.status !== 'active') return null
  const parsed = parseTemplateText(room.routine_wtt)
  const count =
    (parsed.ok ? parsed.template.exercises.length : 0) + normalizeAdded(room.added_exercises).length
  if (!count) return null
  const removed = new Set(normalizeRemoved(room.removed_slots, count))
  const order = normalizeOrder(room.exercise_order, count).filter((slot) => !removed.has(slot))
  if (!order.length) return null
  const focus = normalizeFocus(room.focus_slot, count)
  // Before the host moves, everyone is on the first exercise.
  if (focus === null) return { current: 1, total: order.length }
  const at = order.indexOf(focus)
  return at < 0 ? null : { current: at + 1, total: order.length }
}

export const isRoomFull = (room: Pick<PartnerRoomRow, 'member_count'>) =>
  room.member_count >= ROOM_MAX

/**
 * Partner rooms in the order the card lists them: still waiting first (the
 * moment to join runs out), then the one with more of your partners, then one
 * with a favourite in it, then the most recently started.
 */
export function orderRooms<
  R extends Pick<PartnerRoomRow, 'status' | 'partner_ids' | 'created_at' | 'started_at'>,
>(rooms: readonly R[], favorites: ReadonlySet<string>): R[] {
  const hasFavorite = (room: R) => room.partner_ids.some((id) => favorites.has(id))
  const since = (room: R) => room.started_at ?? room.created_at
  return [...rooms].sort(
    (a, b) =>
      Number(b.status === 'lobby') - Number(a.status === 'lobby') ||
      b.partner_ids.length - a.partner_ids.length ||
      Number(hasFavorite(b)) - Number(hasFavorite(a)) ||
      since(b).localeCompare(since(a)),
  )
}
