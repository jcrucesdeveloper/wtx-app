import {
  allTimeBestsByExercise,
  detectPersonalRecords,
  type PersonalRecord,
} from '@/lib/sessionRecords'
import { chronological, type HistoryItem } from '@/lib/exerciseStats'
import { toDateStr } from '@/lib/sessionStats'

/**
 * The weight records each session set, by session id: oldest first, each
 * session judged against everything logged before it, with the same rule as
 * the finish screen (a strictly heavier top set than ever before).
 */
export function recordsBySession(items: readonly HistoryItem[]): Map<string, PersonalRecord[]> {
  const out = new Map<string, PersonalRecord[]>()
  const bests = allTimeBestsByExercise([])
  for (const item of chronological(items)) {
    const records = detectPersonalRecords(item.session, bests)
    if (records.length) out.set(item.id, records)
    for (const [name, best] of allTimeBestsByExercise([item.session])) {
      const prior = bests.get(name)
      if (!prior || best.weight > prior.weight) bests.set(name, best)
    }
  }
  return out
}

function mondayOf(date: Date): Date {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return monday
}

function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1)
}

const monthPrefix = (year: number, month: number) =>
  `${year}-${String(month + 1).padStart(2, '0')}-`

/** The month's sessions. @param month 0-based. */
export function inMonth(items: readonly HistoryItem[], year: number, month: number): HistoryItem[] {
  const prefix = monthPrefix(year, month)
  return items.filter((item) => item.session.date.startsWith(prefix))
}

export interface MonthSummary {
  workouts: number
  /** Monday-first weeks touching the month (up to today) with at least one workout. */
  weeksTrained: number
  weeksSoFar: number
  sets: number
  /** Exercises that set a weight record this month, in the order they did. */
  records: string[]
  /** Volume change in percent against the month before; null when either has none. */
  volumeChange: number | null
}

/** The month card's numbers. @param month 0-based. */
export function monthSummary(
  items: readonly HistoryItem[],
  year: number,
  month: number,
  records: Map<string, PersonalRecord[]>,
  now: Date = new Date(),
): MonthSummary {
  const these = inMonth(items, year, month)
  const before = inMonth(items, month === 0 ? year - 1 : year, (month + 11) % 12)

  const today = toDateStr(now)
  const weeks = new Set<number>()
  const cursor = mondayOf(new Date(year, month, 1))
  while (cursor.getMonth() === month || cursor < new Date(year, month, 1)) {
    if (toDateStr(cursor) > today) break
    weeks.add(cursor.getTime())
    cursor.setDate(cursor.getDate() + 7)
  }
  const trained = new Set(these.map((item) => mondayOf(parseDate(item.session.date)).getTime()))

  const volume = (list: HistoryItem[]) =>
    list.reduce((sum, item) => sum + item.session.totalVolume, 0)
  const current = volume(these)
  const prev = volume(before)

  const names: string[] = []
  for (const item of chronological(these)) {
    for (const record of records.get(item.id) ?? []) {
      if (!names.includes(record.exerciseName)) names.push(record.exerciseName)
    }
  }

  return {
    workouts: these.length,
    weeksTrained: [...weeks].filter((w) => trained.has(w)).length,
    weeksSoFar: weeks.size,
    sets: these.reduce((sum, item) => sum + item.session.totalWorkingSets, 0),
    records: names,
    volumeChange: current > 0 && prev > 0 ? Math.round(((current - prev) / prev) * 100) : null,
  }
}

/**
 * Working sets per muscle group, biggest first. `groupOf` names an
 * exercise's group (the catalog's tag), or undefined for "other".
 */
export function setsByGroup(
  items: readonly HistoryItem[],
  groupOf: (exerciseName: string) => string | undefined,
): { group: string | null; sets: number }[] {
  const counts = new Map<string | null, number>()
  for (const item of items) {
    for (const exercise of item.session.exercises) {
      const sets = exercise.workingSets.length
      if (!sets) continue
      const group = groupOf(exercise.name) ?? null
      counts.set(group, (counts.get(group) ?? 0) + sets)
    }
  }
  return [...counts.entries()]
    .map(([group, sets]) => ({ group, sets }))
    .sort((a, b) => Number(a.group === null) - Number(b.group === null) || b.sets - a.sets)
}

/** Working sets in each of the last `weeks` Monday-first weeks, oldest first. */
export function setsPerWeek(
  items: readonly HistoryItem[],
  weeks = 12,
  now: Date = new Date(),
): { monday: string; sets: number }[] {
  const counts = new Map<number, number>()
  for (const item of items) {
    const week = mondayOf(parseDate(item.session.date)).getTime()
    counts.set(week, (counts.get(week) ?? 0) + item.session.totalWorkingSets)
  }
  const thisMonday = mondayOf(now)
  return Array.from({ length: weeks }, (_, i) => {
    const monday = new Date(thisMonday)
    monday.setDate(thisMonday.getDate() - (weeks - 1 - i) * 7)
    return { monday: toDateStr(monday), sets: counts.get(monday.getTime()) ?? 0 }
  })
}
