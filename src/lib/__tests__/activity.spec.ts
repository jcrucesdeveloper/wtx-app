import { describe, expect, it } from 'vitest'
import { ACTIVITY_LIMIT, countUnread, mergeActivity, workoutName, type ActivityItem } from '../activity'

const item = (at: string, kind: ActivityItem['kind'] = 'kudos'): ActivityItem => ({
  kind,
  userId: 'u',
  name: 'Ana',
  at,
})

describe('mergeActivity', () => {
  it('puts both kinds in one list, newest first, capped', () => {
    const follows = [item('2026-12-10T10:00:00Z', 'follow')]
    const kudos = [item('2026-12-12T10:00:00Z'), item('2026-12-01T10:00:00Z')]
    expect(mergeActivity(follows, kudos).map((i) => i.at)).toEqual([
      '2026-12-12T10:00:00Z',
      '2026-12-10T10:00:00Z',
      '2026-12-01T10:00:00Z',
    ])
    const many = Array.from({ length: 40 }, (_, i) => item(new Date(Date.UTC(2026, 0, i + 1)).toISOString()))
    expect(mergeActivity(many)).toHaveLength(ACTIVITY_LIMIT)
  })
})

describe('countUnread', () => {
  it('counts what happened after the list was last opened', () => {
    const items = [item('2026-12-12T10:00:00Z'), item('2026-12-10T10:00:00Z')]
    expect(countUnread(items, Date.parse('2026-12-11T00:00:00Z'))).toBe(1)
    expect(countUnread(items, Date.parse('2026-12-13T00:00:00Z'))).toBe(0)
  })
})

describe('workoutName', () => {
  it('reads the title line without its date', () => {
    expect(workoutName('# Push Day - 2026-09-01\nunit: kg\n')).toBe('Push Day')
    expect(workoutName('# Legs\n')).toBe('Legs')
    expect(workoutName('unit: kg')).toBe('')
  })
})
