/**
 * Something that happened on Friends: a new follower, kudos on one of your
 * workouts, or a partner working out in a group room you could join.
 */
export interface ActivityItem {
  kind: 'follow' | 'kudos' | 'room' | 'trained'
  userId: string
  name: string
  /** ISO time it happened. */
  at: string
  /** Kudos: the workout that got them. */
  sessionId?: string
  /** Kudos: that workout's name. Room: the routine they're doing. Trained: your shared routine. */
  workout?: string
  /** Trained: how many people trained your shared routine this week. */
  count?: number
  /** Trained: your routine it's a copy of. */
  routineId?: string
}

/** How many the list keeps: the newest, both kinds together. */
export const ACTIVITY_LIMIT = 30

/** Never opened the list on this device: only the last week counts as new, not years of it. */
export const FIRST_SEEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

/** Both kinds in one list, newest first. */
export function mergeActivity(...lists: ActivityItem[][]): ActivityItem[] {
  return lists
    .flat()
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, ACTIVITY_LIMIT)
}

/** How many happened after `seenAt` (ms), the last time the list was opened. */
export function countUnread(items: ActivityItem[], seenAt: number): number {
  return items.filter((item) => Date.parse(item.at) > seenAt).length
}

/** A workout's name from its `.wts` text: the title line, `# Push Day - 2026-09-01`. */
export function workoutName(rawText: string): string {
  const title = rawText.match(/^#\s*(.+?)(?:\s+-\s+\d{4}-\d{2}-\d{2})?\s*$/m)
  return title?.[1] ?? ''
}
