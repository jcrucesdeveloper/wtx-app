import { describe, it, expect } from 'vitest'
import { monthSummary, recordsBySession, setsByGroup, setsPerWeek } from '../historyStats'
import type { HistoryItem } from '../exerciseStats'
import { parseSessionText } from '../parseSession'

let n = 0
function item(date: string, lines: string): HistoryItem {
  const result = parseSessionText(`# W - ${date}\nunit: kg\n\n${lines}\n`)
  if (!result.ok) throw new Error(result.error)
  n++
  return { id: `s${n}`, session: result.session, addedAt: n }
}

const bench = (date: string, weight: number) =>
  item(date, `Bench Press | 2x5 | ${weight}\n1 | ${weight} | 5\n2 | ${weight} | 5`)

describe('recordsBySession', () => {
  it('judges each session against everything before it', () => {
    const items = [
      bench('2026-11-02', 80),
      bench('2026-11-09', 85),
      bench('2026-11-16', 82.5),
      bench('2026-12-01', 87.5),
    ]
    const records = recordsBySession(items)
    expect([...records.keys()]).toEqual([items[1]!.id, items[3]!.id])
  })
})

describe('monthSummary', () => {
  it('counts workouts, weeks trained so far, sets, records and the volume change', () => {
    const items = [
      bench('2026-11-10', 100),
      bench('2026-12-01', 100),
      bench('2026-12-03', 105),
      bench('2026-12-15', 105),
    ]
    const summary = monthSummary(items, 2026, 11, recordsBySession(items), new Date(2026, 11, 18))
    expect(summary.workouts).toBe(3)
    // Weeks of Nov 30, Dec 7 and Dec 14 so far; Dec 7 was empty.
    expect(summary.weeksSoFar).toBe(3)
    expect(summary.weeksTrained).toBe(2)
    expect(summary.sets).toBe(6)
    expect(summary.records).toEqual(['Bench Press'])
    expect(summary.volumeChange).toBe(210)
  })

  it('has no volume change without a month before', () => {
    const items = [bench('2026-12-01', 100)]
    expect(monthSummary(items, 2026, 11, new Map(), new Date(2026, 11, 18)).volumeChange).toBeNull()
  })
})

describe('setsByGroup and setsPerWeek', () => {
  const items = [
    item(
      '2026-12-14',
      'Bench Press | 2x5 | 80\n1 | 80 | 5\n2 | 80 | 5\nMy Curl | 1x10 | 10\n1 | 10 | 10',
    ),
    item('2026-12-01', 'Squat | 3x5 | 100\n1 | 100 | 5\n2 | 100 | 5\n3 | 100 | 5'),
  ]

  it('groups working sets by muscle, unknown exercises last', () => {
    const groups = setsByGroup(items, (name) => ({ 'Bench Press': 'Chest', Squat: 'Legs' })[name])
    expect(groups).toEqual([
      { group: 'Legs', sets: 3 },
      { group: 'Chest', sets: 2 },
      { group: null, sets: 1 },
    ])
  })

  it('counts working sets per week, oldest first', () => {
    const weeks = setsPerWeek(items, 3, new Date(2026, 11, 18))
    expect(weeks).toEqual([
      { monday: '2026-11-30', sets: 3 },
      { monday: '2026-12-07', sets: 0 },
      { monday: '2026-12-14', sets: 3 },
    ])
  })
})
