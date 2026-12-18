import { describe, it, expect } from 'vitest'
import { exerciseDetail, exerciseSummaries, inRange, type HistoryItem } from '../exerciseStats'
import { parseSessionText } from '../parseSession'

let n = 0
function item(text: string): HistoryItem {
  const result = parseSessionText(text)
  if (!result.ok) throw new Error(result.error)
  n++
  return { id: `s${n}`, session: result.session, addedAt: n }
}

const push = (date: string, sets: string, unit = 'kg') =>
  item(`# Push - ${date}
unit: ${unit}

Bench Press | 3x8 | 60
${sets}
`)

describe('exerciseDetail', () => {
  const items = [
    push('2026-10-01', '1 | 70 | 8\n2 | 70 | 6'),
    push('2026-10-08', '1 | 75 | 5\n2 | 72.5 | 8'),
    push('2026-10-15', '1 | 72.5 | 8'),
    push('2026-10-22', '1 | 80 | 3\n2 | 60 | 12'),
  ]

  it('measures each session and marks records against everything before', () => {
    const detail = exerciseDetail(items, 'bench press')!
    expect(detail.kind).toBe('weight')
    expect(detail.sessions.map((s) => s.values.e1rm)).toEqual([88.7, 91.8, 91.8, 88])
    expect(detail.sessions.map((s) => s.record)).toEqual([false, true, false, false])
    expect(detail.sessions[0]!.values.volume).toBe(70 * 8 + 70 * 6)
    expect(detail.sessions[3]!.values.heaviest).toBe(80)
    expect(detail.sessions[1]!.topIndex).toBe(1)
  })

  it('keeps the heaviest weight for at least 1, 3, 5, 8 and 10 reps', () => {
    const detail = exerciseDetail(items, 'Bench Press')!
    expect(detail.repRecords.map((r) => [r.reps, r.weight])).toEqual([
      [1, 80],
      [3, 80],
      [5, 75],
      [8, 72.5],
      [10, 60],
    ])
  })

  it('converts sessions logged in the other unit to the latest one', () => {
    const detail = exerciseDetail(
      [push('2026-09-01', '1 | 220.5 | 5', 'lb'), push('2026-10-01', '1 | 105 | 5')],
      'bench press',
    )!
    expect(detail.unit).toBe('kg')
    expect(detail.converted).toBe(1)
    expect(detail.sessions[0]!.values.heaviest).toBe(100)
  })

  it('measures bodyweight work in reps and timed work in seconds', () => {
    const pullups = exerciseDetail(
      [item(`# Pull - 2026-10-01\n\nPull-up | 3x8 | 0\n1 | 0 | 8\n2 | 0 | 10\n`)],
      'pull-up',
    )!
    expect(pullups.kind).toBe('reps')
    expect(pullups.sessions[0]!.values.reps).toBe(10)
    expect(pullups.sessions[0]!.values.totalReps).toBe(18)
    expect(pullups.repRecords).toEqual([])

    const plank = exerciseDetail(
      [item(`# Core - 2026-10-01\n\nPlank | 3x60 | 0 | time\n1 | 0 | 45\n2 | 0 | 75\n`)],
      'plank',
    )!
    expect(plank.kind).toBe('seconds')
    expect(plank.sessions[0]!.values.seconds).toBe(75)
  })

  it('is null for an exercise never logged', () => {
    expect(exerciseDetail(items, 'Squat')).toBeNull()
  })
})

describe('inRange', () => {
  it('keeps the sessions within the range', () => {
    const detail = exerciseDetail(
      [
        push('2026-06-01', '1 | 60 | 8'),
        push('2026-11-01', '1 | 70 | 8'),
        push('2026-12-10', '1 | 75 | 8'),
      ],
      'bench press',
    )!
    const now = new Date(2026, 11, 18)
    expect(inRange(detail.sessions, '1m', now)).toHaveLength(1)
    expect(inRange(detail.sessions, '3m', now)).toHaveLength(2)
    expect(inRange(detail.sessions, 'all', now)).toHaveLength(3)
  })
})

describe('exerciseSummaries', () => {
  it('lists every exercise, most recently done first, with its trend and change', () => {
    const rows = exerciseSummaries([
      push('2026-10-01', '1 | 60 | 8'),
      item(`# Legs - 2026-10-05\nunit: kg\n\nSquat | 3x5 | 100\n1 | 100 | 5\n`),
      push('2026-10-08', '1 | 65 | 8'),
    ])
    expect(rows.map((r) => r.name)).toEqual(['Bench Press', 'Squat'])
    expect(rows[0]!.count).toBe(2)
    expect(rows[0]!.last).toEqual({ weight: 65, reps: 8 })
    expect(rows[0]!.trend).toEqual([76, 82.3])
    expect(rows[0]!.change).toBe(6.3)
    expect(rows[1]!.change).toBe(0)
  })
})
