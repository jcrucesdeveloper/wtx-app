import { describe, expect, it } from 'vitest'
import { isRoomFull, orderRooms, partnerRows, roomProgress, weekStartStr } from '../partners'

// Wednesday 16 December 2026, local time.
const NOW = new Date(2026, 11, 16, 12)

const post = (posterId: string, date: string, createdAt = `${date}T10:00:00Z`) => ({
  posterId,
  createdAt,
  session: { date },
})

const people = [
  { id: 'ana', displayName: 'Ana' },
  { id: 'leo', displayName: 'Leo' },
  { id: 'sam', displayName: 'Sam' },
  { id: 'zoe', displayName: 'Zoe' },
]

describe('weekStartStr', () => {
  it('is the Monday of the week, Sunday included', () => {
    expect(weekStartStr(NOW)).toBe('2026-12-14')
    expect(weekStartStr(new Date(2026, 11, 20))).toBe('2026-12-14')
    expect(weekStartStr(new Date(2026, 11, 21))).toBe('2026-12-21')
  })
})

describe('partnerRows', () => {
  const posts = [
    post('ana', '2026-12-14'),
    post('ana', '2026-12-16'),
    post('ana', '2026-12-16', '2026-12-16T18:00:00Z'),
    post('leo', '2026-12-15'),
    post('sam', '2026-12-08'),
  ]

  it('orders by most recent workout, never by how much, and nothing shared goes last', () => {
    const rows = partnerRows(people, posts, new Set(), new Set(), NOW)
    expect(rows.map((r) => r.id)).toEqual(['ana', 'leo', 'sam', 'zoe'])
  })

  it('puts favourites first', () => {
    const rows = partnerRows(people, posts, new Set(['sam']), new Set(), NOW)
    expect(rows.map((r) => r.id)).toEqual(['sam', 'ana', 'leo', 'zoe'])
    expect(rows[0]!.favorite).toBe(true)
  })

  it('fills this week only, one square per day, and keeps the newest workout', () => {
    const rows = partnerRows(people, posts, new Set(), new Set(['leo']), NOW)
    const ana = rows.find((r) => r.id === 'ana')!
    expect(ana.days.sort()).toEqual(['2026-12-14', '2026-12-16'])
    expect(ana.last?.createdAt).toBe('2026-12-16T18:00:00Z')
    expect(rows.find((r) => r.id === 'sam')!.days).toEqual([])
    expect(rows.find((r) => r.id === 'leo')!.inRoom).toBe(true)
  })
})

const ROUTINE = `# Push Day
unit: kg

Bench Press | reps 3x8 | 60
Overhead Press | reps 3x8 | 40
Dips | reps 3x10 | 0
`

describe('roomProgress', () => {
  const room = {
    status: 'active' as const,
    routine_wtt: ROUTINE,
    exercise_order: null,
    removed_slots: null,
    added_exercises: null,
    focus_slot: null,
  }

  it('is the first exercise before the host moves, and nothing in the lobby', () => {
    expect(roomProgress(room)).toEqual({ current: 1, total: 3 })
    expect(roomProgress({ ...room, status: 'lobby' })).toBeNull()
  })

  it('follows the host through their order, removals and additions', () => {
    expect(roomProgress({ ...room, focus_slot: 2 })).toEqual({ current: 3, total: 3 })
    expect(roomProgress({ ...room, exercise_order: [2, 0, 1], focus_slot: 0 })).toEqual({
      current: 2,
      total: 3,
    })
    expect(roomProgress({ ...room, removed_slots: [1], focus_slot: 2 })).toEqual({
      current: 2,
      total: 2,
    })
    expect(roomProgress({ ...room, added_exercises: ['Fly'], focus_slot: 3 })).toEqual({
      current: 4,
      total: 4,
    })
  })
})

describe('orderRooms', () => {
  const room = (id: string, extra: Partial<Parameters<typeof orderRooms>[0][number]> = {}) => ({
    id,
    status: 'active' as 'lobby' | 'active' | 'finished',
    partner_ids: ['x'],
    created_at: '2026-12-16T10:00:00Z',
    started_at: '2026-12-16T10:05:00Z' as string | null,
    ...extra,
  })

  it('waiting first, then more partners, then a favourite, then the latest start', () => {
    const rooms = [
      room('old', { started_at: '2026-12-16T09:00:00Z' }),
      room('fav', { partner_ids: ['ana'] }),
      room('two', { partner_ids: ['a', 'b'] }),
      room('lobby', { status: 'lobby', started_at: null }),
      room('new', { started_at: '2026-12-16T11:00:00Z' }),
    ]
    expect(orderRooms(rooms, new Set(['ana'])).map((r) => r.id)).toEqual([
      'lobby',
      'two',
      'fav',
      'new',
      'old',
    ])
  })

  it('is full at eight', () => {
    expect(isRoomFull({ member_count: 7 })).toBe(false)
    expect(isRoomFull({ member_count: 8 })).toBe(true)
  })
})
