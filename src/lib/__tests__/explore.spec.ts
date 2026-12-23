import { describe, expect, it } from 'vitest'
import { WorkoutParser } from '@/lib/wtx'
import {
  estimatedMinutes,
  exerciseLine,
  lastWeights,
  matchesFilter,
  pickRoutines,
  routineFacts,
  startingRoutine,
  trainingProfile,
  type ExploreRoutine,
} from '../explore'

const TODAY = '2026-12-23'

/** A logged workout on `date` with one 3-set block per exercise at `weight`. */
function session(date: string, names: string[], weight = 50) {
  const blocks = names.map(
    (n) => `${n} | 3x8 | ${weight}\n1 | ${weight} | 8\n2 | ${weight} | 8\n3 | ${weight} | 8\n`,
  )
  return WorkoutParser.parseSession(`# Workout - ${date}\nunit: kg\n\n${blocks.join('\n')}`)
}

let seq = 0
function routine(
  name: string,
  names: string[],
  over: Partial<ExploreRoutine> = {},
): ExploreRoutine {
  seq++
  return {
    id: over.id ?? `r${seq}`,
    authorId: 'authorId' in over ? over.authorId! : `u${seq}`,
    authorName: over.authorName ?? `Person ${seq}`,
    name,
    rawText: `# ${name}\nunit: kg\n\n${names.map((n) => `${n} | reps 3x8 | rest 1m`).join('\n')}\n`,
    createdAt: over.createdAt ?? `2026-12-${String(10 + (seq % 10)).padStart(2, '0')}T10:00:00Z`,
    trainedCount: over.trainedCount ?? 0,
    byFollowee: over.byFollowee ?? false,
  }
}

const BACK = [
  'Bent Over Barbell Row',
  'Wide-Grip Lat Pulldown',
  'Seated Cable Rows',
  'Barbell Curl',
]
const CHEST = ['Bench Press', 'Incline Dumbbell Press', 'Cable Crossover', 'Triceps Pushdown']
const LEGS = ['Squat', 'Leg Press', 'Romanian Deadlift', 'Seated Leg Curl']

/** Back three times in 8 weeks, last 9 days ago; chest and legs recently. */
function regularLog() {
  return [
    session('2026-12-22', CHEST),
    session('2026-12-20', LEGS),
    session('2026-12-18', CHEST),
    session('2026-12-14', BACK),
    session('2026-12-10', BACK),
    session('2026-12-05', BACK),
    session('2026-12-03', LEGS),
  ]
}

describe('trainingProfile', () => {
  it('finds the longest gap in a usual group', () => {
    const profile = trainingProfile(regularLog(), TODAY)
    expect(profile.isNew).toBe(false)
    expect(profile.gaps[0]).toEqual({ group: 'Back', days: 9 })
  })

  it('ignores groups you train less than three times in 8 weeks', () => {
    const profile = trainingProfile(
      [
        session('2026-12-22', CHEST),
        session('2026-12-20', CHEST),
        session('2026-12-18', CHEST),
        session('2026-11-01', LEGS),
      ],
      TODAY,
    )
    expect(profile.gaps.map((g) => g.group)).toEqual(['Chest', 'Arms'])
  })

  it('is new with fewer than three workouts', () => {
    expect(trainingProfile([session('2026-12-22', CHEST)], TODAY).isNew).toBe(true)
  })

  it('is new when most exercises are typed by hand', () => {
    const typed = ['My Press', 'Thing', 'Other thing']
    const log = [
      session('2026-12-22', typed),
      session('2026-12-20', typed),
      session('2026-12-18', typed),
    ]
    expect(trainingProfile(log, TODAY).isNew).toBe(true)
  })

  it('notices the last three workouts used only dumbbells', () => {
    const db = ['Bench Press (Dumbbell)', 'One-Arm Dumbbell Row', 'Hammer Curls']
    const log = [
      session('2026-12-22', db),
      session('2026-12-20', db),
      session('2026-12-18', db),
      session('2026-12-01', LEGS),
    ]
    expect(trainingProfile(log, TODAY).onlyEquipment).toBe('Dumbbell')
    expect(trainingProfile(regularLog(), TODAY).onlyEquipment).toBeNull()
  })
})

describe('pickRoutines', () => {
  const profile = trainingProfile(regularLog(), TODAY)

  it('picks a back routine for a 9-day back gap, a followee, then a familiar one', () => {
    const back = routine('Back and biceps', [
      'Bent Over Barbell Row',
      'Wide-Grip Lat Pulldown',
      'Face Pull',
      'Barbell Curl',
    ])
    const leo = routine('Leo legs', ['Squat', 'Leg Press', 'Leg Extensions'], {
      byFollowee: true,
      authorName: 'Leo',
    })
    const familiar = routine('Chest day', [
      'Bench Press',
      'Incline Dumbbell Press',
      'Cable Crossover',
      'Butterfly',
    ])
    const picks = pickRoutines([back, leo, familiar], profile, { excluded: new Set() })
    expect(picks).toEqual([
      { routineId: back.id, reason: { kind: 'gap', group: 'Back', days: 9 } },
      { routineId: leo.id, reason: { kind: 'followee', name: 'Leo' } },
      { routineId: familiar.id, reason: { kind: 'known', known: 3, total: 4 } },
    ])
  })

  it('shows only what fits, with no fillers', () => {
    const back = routine('Back', BACK.slice(0, 3).concat('Face Pull'))
    const odd = routine('Kettlebells', ['Goblet Squat', 'One-Arm Kettlebell Swings'])
    const picks = pickRoutines([back, odd], profile, { excluded: new Set() })
    expect(picks.map((p) => p.routineId)).toEqual([back.id])
  })

  it('never picks equipment you have not used in 8 weeks', () => {
    const kb = routine('Kettlebell back', ['One-Arm Kettlebell Row', 'Bent Over Barbell Row'], {
      byFollowee: true,
    })
    expect(pickRoutines([kb], profile, { excluded: new Set() })).toEqual([])
  })

  it('never picks excluded routines or two by the same person', () => {
    const a = routine('Back A', ['Bent Over Barbell Row', 'Face Pull', 'Seated Cable Rows'], {
      authorId: 'same',
    })
    const b = routine('Chest B', ['Bench Press', 'Incline Dumbbell Press', 'Butterfly'], {
      authorId: 'same',
    })
    const c = routine('Back C', ['Wide-Grip Lat Pulldown', 'Face Pull', 'Seated Cable Rows'])
    const picks = pickRoutines([a, b, c], profile, { excluded: new Set([c.id]) })
    expect(picks.map((p) => p.routineId)).toEqual([a.id])
  })

  it('breaks ties by the newer routine, not by how many trained it', () => {
    const old = routine('Old back', BACK, { createdAt: '2026-11-01T00:00:00Z', trainedCount: 500 })
    const fresh = routine('New back', BACK, { createdAt: '2026-12-20T00:00:00Z', trainedCount: 0 })
    const picks = pickRoutines([old, fresh], profile, { excluded: new Set() })
    expect(picks[0]!.routineId).toBe(fresh.id)
  })

  it('does not call a routine familiar when every exercise is already known', () => {
    const same = routine('Chest again', CHEST)
    const picks = pickRoutines([same], trainingProfile(regularLog().slice(0, 3), TODAY), {
      excluded: new Set(),
    })
    expect(picks.find((p) => p.reason.kind === 'known')).toBeUndefined()
  })
})

describe('startingRoutine', () => {
  const wtx = (name: string, names: string[]) =>
    routine(name, names, { authorId: null, authorName: 'WTX' })
  const list = [
    wtx('Full body', ['Squat', 'Bench Press', 'Bent Over Barbell Row']),
    wtx('Dumbbells', ['Squat (Dumbbell)', 'Bench Press (Dumbbell)', 'One-Arm Dumbbell Row']),
    wtx('Nothing', ['Pushups', 'Inverted Row', 'Walking Lunge (Bodyweight)']),
  ]

  it('matches the equipment you have', () => {
    expect(startingRoutine(list, 'full', 'none')?.name).toBe('Nothing')
    expect(startingRoutine(list, 'full', 'dumbbells')?.name).toBe('Dumbbells')
    expect(startingRoutine(list, 'full', 'gym')?.name).toBe('Full body')
  })
})

describe('helpers', () => {
  it('filters by main muscle group', () => {
    expect(matchesFilter(routine('b', BACK), 'Back')).toBe(true)
    expect(matchesFilter(routine('b', BACK), 'Legs')).toBe(false)
  })

  it('writes the exercise line with a count of the rest', () => {
    expect(exerciseLine(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual({
      names: ['a', 'b', 'c', 'd'],
      more: 2,
    })
  })

  it('estimates minutes rounded to 5', () => {
    const facts = routineFacts(routine('x', BACK).rawText)!
    expect(estimatedMinutes(facts.template)).toBe(20)
  })

  it('remembers your last top weight per exercise', () => {
    const w = lastWeights([
      session('2026-12-01', ['Squat'], 60),
      session('2026-12-20', ['Squat'], 70),
    ])
    expect(w.get('squat')).toEqual({ weight: 70, unit: 'kg' })
  })
})
