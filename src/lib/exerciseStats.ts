import type { WorkoutSession } from '@/lib/wtx'
import { estimatedOneRepMax } from '@/lib/exerciseProgress'
import { formatSetValue, isTimeExercise } from '@/lib/sessionTime'
import { formatDurationInput } from '@/lib/durationInput'
import { formatNumber } from '@/lib/format'

/** A logged session with the id it's stored under, for links back to it. */
export interface HistoryItem {
  id: string
  session: WorkoutSession
  /** Epoch millis it was saved; orders same-day sessions. */
  addedAt: number
}

/**
 * How an exercise is measured: weight × reps, reps alone (bodyweight, never
 * any weight logged), or seconds (timed). Follows the most recent session.
 */
export type ExerciseKind = 'weight' | 'reps' | 'seconds'

/** What the chart can plot for an exercise of each kind. */
export type ExerciseMetric = 'e1rm' | 'heaviest' | 'volume' | 'reps' | 'totalReps' | 'seconds'

export const METRICS: Record<ExerciseKind, ExerciseMetric[]> = {
  weight: ['e1rm', 'heaviest', 'volume'],
  reps: ['reps', 'totalReps'],
  seconds: ['seconds'],
}

/** The rep counts the records table shows: the heaviest weight lifted for at least this many. */
export const REP_RECORD_COUNTS = [1, 3, 5, 8, 10] as const

const LB_PER_KG = 2.20462

/** One session of one exercise, its working sets in the exercise's current unit. */
export interface ExerciseSession {
  id: string
  date: string
  routine: string
  sets: { weight: number; reps: number }[]
  /** Index in `sets` of the session's best set (highest estimate, longest hold or most reps). */
  topIndex: number
  values: Record<ExerciseMetric, number>
  /** Beat every earlier session on the kind's main measure. The first session never counts. */
  record: boolean
}

export interface ExerciseDetail {
  name: string
  kind: ExerciseKind
  /** The unit everything is shown in: the most recent session's. */
  unit: string
  /** Oldest first. */
  sessions: ExerciseSession[]
  /** Sessions logged in the other unit and converted. */
  converted: number
  repRecords: { reps: number; weight: number; date: string }[]
}

const key = (name: string) => name.trim().toLowerCase()
const round1 = (value: number) => Math.round(value * 10) / 10

function convert(weight: number, from: string, to: string): number {
  const a = from.toLowerCase()
  const b = to.toLowerCase()
  if (!weight || a === b) return weight
  if (a === 'lb' && b === 'kg') return round1(weight / LB_PER_KG)
  if (a === 'kg' && b === 'lb') return round1(weight * LB_PER_KG)
  return weight
}

/** Oldest first; same-day sessions in the order they were saved. */
export function chronological(items: readonly HistoryItem[]): HistoryItem[] {
  return [...items].sort(
    (a, b) => a.session.date.localeCompare(b.session.date) || a.addedAt - b.addedAt,
  )
}

/** The main measure of a kind: what the headline, records and trend lines use. */
export function mainMetric(kind: ExerciseKind): ExerciseMetric {
  return METRICS[kind][0]!
}

/**
 * Everything History shows about one exercise: every session that logged
 * it (warm-ups left out), each measure per session, which sessions set a
 * record, and the heaviest weight for 1, 3, 5, 8 and 10+ reps. Matched by
 * trimmed, case-insensitive name, as everywhere else. Null if never logged.
 */
export function exerciseDetail(items: readonly HistoryItem[], name: string): ExerciseDetail | null {
  const wanted = key(name)
  const found = chronological(items).flatMap((item) => {
    const exercise = item.session.exercises.find((e) => key(e.name) === wanted)
    return exercise ? [{ item, exercise }] : []
  })
  const latest = found[found.length - 1]
  if (!latest) return null

  const timed = isTimeExercise(latest.exercise.note)
  const unit = latest.item.session.unit ?? ''
  const anyWeight = found.some(({ exercise }) =>
    exercise.workingSets.some((s) => Number(s.weight) > 0),
  )
  const kind: ExerciseKind = timed ? 'seconds' : anyWeight ? 'weight' : 'reps'
  const main = mainMetric(kind)

  let converted = 0
  let best = 0
  const sessions: ExerciseSession[] = []
  for (const { item, exercise } of found) {
    if (isTimeExercise(exercise.note) !== timed) continue
    const from = item.session.unit ?? ''
    if (from && unit && from.toLowerCase() !== unit.toLowerCase()) converted++
    const sets = exercise.workingSets
      .map((s) => ({
        weight: convert(Number(s.weight) || 0, from, unit),
        reps: Number(s.reps) || 0,
      }))
      .filter((s) => s.reps > 0)
    if (!sets.length) continue

    const e1rms = sets.map((s) => estimatedOneRepMax(s.weight, s.reps))
    const values: Record<ExerciseMetric, number> = {
      e1rm: Math.max(...e1rms),
      heaviest: Math.max(...sets.map((s) => s.weight)),
      volume: Math.round(sets.reduce((sum, s) => sum + s.weight * s.reps, 0)),
      reps: Math.max(...sets.map((s) => s.reps)),
      totalReps: sets.reduce((sum, s) => sum + s.reps, 0),
      seconds: Math.max(...sets.map((s) => s.reps)),
    }
    const score = (i: number) => (kind === 'weight' ? e1rms[i]! : sets[i]!.reps)
    const topIndex = sets.reduce((top, _, i) => (score(i) > score(top) ? i : top), 0)
    const value = values[main]
    sessions.push({
      id: item.id,
      date: item.session.date,
      routine: item.session.name,
      sets,
      topIndex,
      values,
      record: sessions.length > 0 && value > best,
    })
    best = Math.max(best, value)
  }
  if (!sessions.length) return null

  const repRecords =
    kind === 'weight'
      ? REP_RECORD_COUNTS.map((reps) => {
          let top = { reps, weight: 0, date: '' }
          for (const s of sessions) {
            for (const set of s.sets) {
              if (set.reps >= reps && set.weight > top.weight)
                top = { reps, weight: set.weight, date: s.date }
            }
          }
          return top
        })
      : []

  return { name: latest.exercise.name, kind, unit, sessions, converted, repRecords }
}

export type ChartRange = '1m' | '3m' | '1y' | 'all'
export const RANGES: ChartRange[] = ['1m', '3m', '1y', 'all']
const RANGE_MONTHS: Record<ChartRange, number> = { '1m': 1, '3m': 3, '1y': 12, all: Infinity }

/** The sessions within the last `range` (by date), oldest first. */
export function inRange(
  sessions: readonly ExerciseSession[],
  range: ChartRange,
  now: Date = new Date(),
): ExerciseSession[] {
  const months = RANGE_MONTHS[range]
  if (!Number.isFinite(months)) return [...sessions]
  const from = new Date(now.getFullYear(), now.getMonth() - months, now.getDate())
  const fromStr = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`
  return sessions.filter((s) => s.date >= fromStr)
}

/** One row of the Exercises list. */
export interface ExerciseSummary {
  name: string
  kind: ExerciseKind
  unit: string
  lastDate: string
  count: number
  /** The latest session's best set. */
  last: { weight: number; reps: number }
  /** The main measure over the last few sessions, oldest first, for the trend line. */
  trend: number[]
  /** Last value of the trend minus its first; 0 with a single session. */
  change: number
}

const TREND_SESSIONS = 8

/** Every exercise ever logged, most recently done first. */
export function exerciseSummaries(items: readonly HistoryItem[]): ExerciseSummary[] {
  const names = new Map<string, string>()
  for (const item of chronological(items)) {
    for (const exercise of item.session.exercises) names.set(key(exercise.name), exercise.name)
  }
  const rows: ExerciseSummary[] = []
  for (const name of names.values()) {
    const detail = exerciseDetail(items, name)
    if (!detail) continue
    const main = mainMetric(detail.kind)
    const lastSession = detail.sessions[detail.sessions.length - 1]!
    const trend = detail.sessions.slice(-TREND_SESSIONS).map((s) => s.values[main])
    rows.push({
      name: detail.name,
      kind: detail.kind,
      unit: detail.unit,
      lastDate: lastSession.date,
      count: detail.sessions.length,
      last: lastSession.sets[lastSession.topIndex]!,
      trend,
      change: round1(trend[trend.length - 1]! - trend[0]!),
    })
  }
  return rows.sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name))
}

/** A measure as text: `103 kg`, `1:30`, `12`, `5 120 kg`. One decimal only where it says something. */
export function formatMetric(metric: ExerciseMetric, value: number, unit: string): string {
  if (metric === 'seconds') return formatDurationInput(value)
  if (metric === 'reps' || metric === 'totalReps') return String(value)
  if (metric === 'volume') return `${formatNumber(value)} ${unit}`.trim()
  return `${Number.isInteger(value) ? value : value.toFixed(1)} ${unit}`.trim()
}

/** A set as text for its kind: `82.5 kg × 8`, `1:30`, `12`, or `+10 kg × 6` on a bodyweight lift. */
export function formatSet(
  set: { weight: number; reps: number },
  kind: ExerciseKind,
  unit: string,
): string {
  if (kind === 'seconds') return formatSetValue(set, unit, true)
  if (kind === 'reps')
    return set.weight > 0 ? `+${formatSetValue(set, unit, false)}` : String(set.reps)
  return formatSetValue(set, unit, false)
}
