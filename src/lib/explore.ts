import { parseTemplateText } from '@/lib/parseRoutine'
import {
  findCatalogEntryByName,
  type EquipmentType,
  type MuscleGroup,
} from '@/lib/exercises/exerciseCatalog'
import type { WorkoutSession, WorkoutTemplate } from '@/lib/wtx'

/**
 * Explore's "Fits you today": which shared routines to suggest, and the one
 * reason shown for each. Worked out on the phone from the user's own log;
 * nothing here leaves it. The rules, in the order they're tried:
 *
 * 1. gap        "No back workout in 9 days": a muscle group you usually
 *               train (3+ workouts in 8 weeks) has gone 7+ days without
 *               work. The longest gap wins.
 * 2. followee   "Leo shared it": shared by someone you follow.
 * 3. known      "You know 5 of its 6 exercises": 60%+ of it you've done
 *               before, and at least one is new.
 * 4. equipment  "Uses only dumbbells, like your last workouts": your last
 *               three workouts used one kind of equipment, and so does it.
 *
 * Each pick uses a different reason, so there are at most three, and fewer
 * when fewer fit: no fillers. Never picked: one that needs equipment you
 * haven't used in 8 weeks, one you saved or marked "Not for me", or two by
 * the same person (WTX's own routines aren't a person). Ties go to the newer
 * routine; how many people trained it never decides.
 *
 * The numbers are starting guesses, kept here so they're easy to change.
 */
export const USUAL_WORKOUTS = 3
export const WINDOW_DAYS = 56
export const GAP_DAYS = 7
export const KNOWN_SHARE = 0.6
export const RECENT_WORKOUTS = 3
/** Fewer workouts than this, or mostly hand-typed exercises: the new-user questions instead. */
export const NEW_USER_WORKOUTS = 3
export const MAX_PICKS = 3

const DAY_MS = 24 * 60 * 60 * 1000

/** A routine on Explore, as the app holds it. */
export interface ExploreRoutine {
  id: string
  /** null: written by WTX. */
  authorId: string | null
  authorName: string
  name: string
  rawText: string
  /** ISO time it was shared. */
  createdAt: string
  trainedCount: number
  byFollowee: boolean
}

export type PickReason =
  | { kind: 'gap'; group: MuscleGroup; days: number }
  | { kind: 'followee'; name: string }
  | { kind: 'known'; known: number; total: number }
  | { kind: 'equipment'; equipment: EquipmentType }

export interface Pick {
  routineId: string
  reason: PickReason
}

/** Groups a gap can be about: the muscles. Cardio and stretching aren't "skipped". */
const GAP_GROUPS: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Arms', 'Abs', 'Legs']

/** Equipment you don't need to own. */
const FREE_EQUIPMENT: EquipmentType[] = ['Bodyweight', 'Other']

/** What a routine is made of, from its text and the exercise catalog. */
export interface RoutineFacts {
  template: WorkoutTemplate
  /** Every exercise's catalog name, lowercased, or null when it's hand-typed. */
  catalogNames: (string | null)[]
  /** The muscle group with the most sets. */
  mainGroup: MuscleGroup | null
  /** Groups it works, by catalog. */
  groups: Set<MuscleGroup>
  /** Equipment it needs (bodyweight and "other" left out). */
  needs: Set<EquipmentType>
  /** Every catalog-matched exercise's equipment, free ones included. */
  equipment: Set<EquipmentType>
}

const factsCache = new Map<string, RoutineFacts | null>()

/** {@link RoutineFacts} for a routine's text, or null when it doesn't parse. Cached by text. */
export function routineFacts(rawText: string): RoutineFacts | null {
  const cached = factsCache.get(rawText)
  if (cached !== undefined) return cached
  const result = parseTemplateText(rawText)
  let facts: RoutineFacts | null = null
  if (result.ok) {
    const template = result.template
    const setsByGroup = new Map<MuscleGroup, number>()
    const groups = new Set<MuscleGroup>()
    const needs = new Set<EquipmentType>()
    const equipment = new Set<EquipmentType>()
    const catalogNames = template.exercises.map((exercise) => {
      const entry = findCatalogEntryByName(exercise.name)
      if (!entry) return null
      groups.add(entry.muscleGroup)
      equipment.add(entry.equipment)
      if (!FREE_EQUIPMENT.includes(entry.equipment)) needs.add(entry.equipment)
      setsByGroup.set(entry.muscleGroup, (setsByGroup.get(entry.muscleGroup) ?? 0) + exercise.sets)
      return entry.name.toLowerCase()
    })
    let mainGroup: MuscleGroup | null = null
    for (const [group, sets] of setsByGroup) {
      if (!mainGroup || sets > setsByGroup.get(mainGroup)!) mainGroup = group
    }
    facts = { template, catalogNames, mainGroup, groups, needs, equipment }
  }
  factsCache.set(rawText, facts)
  return facts
}

/** What the log says about how someone trains. */
export interface TrainingProfile {
  workouts: number
  /** Too little to go on: show the two new-user questions. */
  isNew: boolean
  /** Days since each usually-trained group was last worked, from today. */
  gaps: { group: MuscleGroup; days: number }[]
  /** Equipment used in the last 8 weeks. */
  recentEquipment: Set<EquipmentType>
  /** Every exercise ever logged that's in the catalog, lowercased. */
  known: Set<string>
  /** The one kind of equipment the last three workouts used, if they did. */
  onlyEquipment: EquipmentType | null
}

function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Math.floor(Date.UTC(y!, (m ?? 1) - 1, d ?? 1) / DAY_MS)
}

/**
 * Reads the log (any order) as of `today` (`YYYY-MM-DD`). Exercises typed by
 * hand that aren't in the catalog can't count toward anything; if they're
 * most of the log, it's treated as new.
 */
export function trainingProfile(sessions: WorkoutSession[], today: string): TrainingProfile {
  const now = dayNumber(today)
  const sorted = [...sessions].sort((a, b) => dayNumber(b.date) - dayNumber(a.date))
  const workoutsWith = new Map<MuscleGroup, number>()
  const lastDay = new Map<MuscleGroup, number>()
  const recentEquipment = new Set<EquipmentType>()
  const known = new Set<string>()
  let matched = 0
  let total = 0

  for (const session of sorted) {
    const day = dayNumber(session.date)
    const recent = now - day < WINDOW_DAYS
    const groups = new Set<MuscleGroup>()
    for (const exercise of session.exercises) {
      total++
      const entry = findCatalogEntryByName(exercise.name)
      if (!entry) continue
      matched++
      known.add(entry.name.toLowerCase())
      groups.add(entry.muscleGroup)
      if (recent && !FREE_EQUIPMENT.includes(entry.equipment)) recentEquipment.add(entry.equipment)
    }
    for (const group of groups) {
      if (!lastDay.has(group)) lastDay.set(group, day)
      if (recent) workoutsWith.set(group, (workoutsWith.get(group) ?? 0) + 1)
    }
  }

  const gaps = GAP_GROUPS.filter((g) => (workoutsWith.get(g) ?? 0) >= USUAL_WORKOUTS)
    .map((group) => ({ group, days: now - lastDay.get(group)! }))
    .sort((a, b) => b.days - a.days)

  let onlyEquipment: EquipmentType | null = null
  const last = sorted.slice(0, RECENT_WORKOUTS)
  if (last.length === RECENT_WORKOUTS) {
    const kinds = new Set<EquipmentType>()
    let unmatched = false
    for (const session of last) {
      for (const exercise of session.exercises) {
        const entry = findCatalogEntryByName(exercise.name)
        if (entry) kinds.add(entry.equipment)
        else unmatched = true
      }
    }
    const [only] = kinds
    if (!unmatched && kinds.size === 1 && only !== 'Other') onlyEquipment = only!
  }

  return {
    workouts: sessions.length,
    isNew: sessions.length < NEW_USER_WORKOUTS || matched < total / 2,
    gaps,
    recentEquipment,
    known,
    onlyEquipment,
  }
}

export interface PickContext {
  /** Shared routine ids never to pick: saved, or marked "Not for me". */
  excluded: Set<string>
}

function newerFirst(a: ExploreRoutine, b: ExploreRoutine): number {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt)
}

/** How many of a routine's exercises are in `known`, out of all of them. */
export function knownCount(
  facts: RoutineFacts,
  known: Set<string>,
): { known: number; total: number } {
  return {
    known: facts.catalogNames.filter((name) => name && known.has(name)).length,
    total: facts.catalogNames.length,
  }
}

/** Up to {@link MAX_PICKS} picks, each with a different reason; see the top of this file. */
export function pickRoutines(
  routines: ExploreRoutine[],
  profile: TrainingProfile,
  ctx: PickContext,
): Pick[] {
  const usable = routines
    .filter((r) => !ctx.excluded.has(r.id))
    .map((r) => ({ routine: r, facts: routineFacts(r.rawText) }))
    .filter((x): x is { routine: ExploreRoutine; facts: RoutineFacts } => !!x.facts)
    .filter((x) => [...x.facts.needs].every((e) => profile.recentEquipment.has(e)))
    .sort((a, b) => newerFirst(a.routine, b.routine))

  const picks: Pick[] = []
  const authors = new Set<string>()
  const taken = new Set<string>()
  const free = (r: ExploreRoutine) => !taken.has(r.id) && !(r.authorId && authors.has(r.authorId))
  function take(routine: ExploreRoutine, reason: PickReason) {
    picks.push({ routineId: routine.id, reason })
    taken.add(routine.id)
    if (routine.authorId) authors.add(routine.authorId)
  }

  // 1. The longest gap in a usual group that some routine fills.
  for (const gap of profile.gaps) {
    if (gap.days < GAP_DAYS) break
    const hit = usable.find((x) => free(x.routine) && x.facts.mainGroup === gap.group)
    if (hit) {
      take(hit.routine, { kind: 'gap', group: gap.group, days: gap.days })
      break
    }
  }

  // 2. Someone you follow shared it.
  const followed = usable.find((x) => free(x.routine) && x.routine.byFollowee && x.routine.authorId)
  if (followed) take(followed.routine, { kind: 'followee', name: followed.routine.authorName })

  // 3. Mostly exercises you know, at least one new: the most familiar first.
  if (picks.length < MAX_PICKS) {
    const familiar = usable
      .filter((x) => free(x.routine))
      .map((x) => ({ ...x, count: knownCount(x.facts, profile.known) }))
      .filter(
        (x) =>
          x.count.total > 0 &&
          x.count.known < x.count.total &&
          x.count.known / x.count.total >= KNOWN_SHARE,
      )
      .sort((a, b) => b.count.known / b.count.total - a.count.known / a.count.total)[0]
    if (familiar) take(familiar.routine, { kind: 'known', ...familiar.count })
  }

  // 4. The one kind of equipment you've been using, and nothing else.
  const only = profile.onlyEquipment
  if (picks.length < MAX_PICKS && only) {
    const same = usable.find(
      (x) =>
        free(x.routine) &&
        x.facts.equipment.size === 1 &&
        x.facts.equipment.has(only) &&
        x.facts.catalogNames.every(Boolean),
    )
    if (same) take(same.routine, { kind: 'equipment', equipment: only })
  }

  return picks.slice(0, MAX_PICKS)
}

/** The new-user questions' answers. */
export type StartFocus = 'full' | 'Chest' | 'Back' | 'Legs'
export type StartEquipment = 'gym' | 'dumbbells' | 'none'
export const START_FOCUS: StartFocus[] = ['full', 'Chest', 'Back', 'Legs']
export const START_EQUIPMENT: StartEquipment[] = ['gym', 'dumbbells', 'none']

function fitsEquipment(facts: RoutineFacts, equipment: StartEquipment): boolean {
  if (equipment === 'none') return facts.needs.size === 0
  if (equipment === 'dumbbells') return [...facts.needs].every((e) => e === 'Dumbbell')
  return true
}

function fitsFocus(facts: RoutineFacts, focus: StartFocus): boolean {
  if (focus === 'full')
    return ['Chest', 'Back', 'Legs'].every((g) => facts.groups.has(g as MuscleGroup))
  return facts.mainGroup === focus
}

/**
 * "Good to start with": one of WTX's routines for the two answers. Equipment
 * must fit; if nothing has the chosen focus too, any routine with that
 * equipment does.
 */
export function startingRoutine(
  routines: ExploreRoutine[],
  focus: StartFocus,
  equipment: StartEquipment,
): ExploreRoutine | undefined {
  const wtx = routines
    .filter((r) => r.authorId === null)
    .map((r) => ({ routine: r, facts: routineFacts(r.rawText) }))
    .filter(
      (x): x is { routine: ExploreRoutine; facts: RoutineFacts } =>
        !!x.facts && fitsEquipment(x.facts, equipment),
    )
  return (wtx.find((x) => fitsFocus(x.facts, focus)) ?? wtx[0])?.routine
}

/** The list's filter chips: everything, or a routine's main muscle group. */
export const LIST_FILTERS = ['all', 'Chest', 'Back', 'Legs', 'Arms', 'Shoulders'] as const
export type ListFilter = (typeof LIST_FILTERS)[number]

export function matchesFilter(routine: ExploreRoutine, filter: ListFilter): boolean {
  if (filter === 'all') return true
  return routineFacts(routine.rawText)?.mainGroup === filter
}

/** The card's exercise line: the first few names, then "+2". */
export function exerciseLine(names: string[], shown = 4): { names: string[]; more: number } {
  return { names: names.slice(0, shown), more: Math.max(0, names.length - shown) }
}

/**
 * About how long it takes, in minutes rounded to 5: the planned rest and
 * timed exercises, plus 40 seconds of work per set.
 */
export function estimatedMinutes(template: WorkoutTemplate): number {
  const sets = template.exercises.reduce((sum, e) => sum + (e.kind === 'reps' ? e.sets : 0), 0)
  const minutes = (template.totalTime + sets * 40) / 60
  return Math.max(5, Math.round(minutes / 5) * 5)
}

/** Your last top weight per exercise (catalog or typed name, lowercased), newest workout first. */
export function lastWeights(
  sessions: WorkoutSession[],
): Map<string, { weight: number; unit: string }> {
  const sorted = [...sessions].sort((a, b) => dayNumber(b.date) - dayNumber(a.date))
  const weights = new Map<string, { weight: number; unit: string }>()
  for (const session of sorted) {
    for (const exercise of session.exercises) {
      const key = exercise.name.trim().toLowerCase()
      const top = exercise.topSet
      if (weights.has(key) || !top || !(Number(top.weight) > 0)) continue
      weights.set(key, { weight: Number(top.weight), unit: session.unit ?? '' })
    }
  }
  return weights
}

/** Whether someone has done this exercise before (by name). */
export function hasDone(known: Set<string>, name: string): boolean {
  const entry = findCatalogEntryByName(name)
  return known.has((entry?.name ?? name).trim().toLowerCase())
}

/**
 * The one real example shown before signing in: WTX's "Back and biceps",
 * the same text as in the database. Nobody's data, nothing fetched.
 */
export const LOGGED_OUT_EXAMPLE: ExploreRoutine = {
  id: 'example',
  authorId: null,
  authorName: 'WTX',
  name: 'Back and biceps',
  rawText: `# Back and biceps
unit: kg
description: Rows and pulldowns, then curls.

Bent Over Barbell Row | reps 4x8 | rest 2m
Wide-Grip Lat Pulldown | reps 3x10 | rest 1m30s
Seated Cable Rows | reps 3x12 | rest 1m30s
Face Pull | reps 3x15 | rest 45s
Barbell Curl | reps 3x10 | rest 1m
Hammer Curls | reps 3x12 | rest 1m
`,
  createdAt: '2026-12-23T00:00:00Z',
  trainedCount: 0,
  byFollowee: false,
}
