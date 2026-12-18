import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { i18n } from '@/i18n'
import type { PartnerRoomRow } from '@/lib/supabase/database.types'
import PartnerRooms from '../PartnerRooms.vue'

const push = vi.hoisted(() => vi.fn<(to: unknown) => void>())
const join = vi.hoisted(() => vi.fn<(code: string) => Promise<{ id: string }>>())
const loadRooms = vi.hoisted(() => vi.fn<() => Promise<void>>())

vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/stores/partners', () => ({ usePartnersStore: () => ({ loadRooms }) }))
vi.mock('@/stores/room', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/room')>()
  return { ...actual, useRoomStore: () => ({ join }) }
})

const ROUTINE = `# Push Day
unit: kg

Bench Press | reps 3x8 | 60
Overhead Press | reps 3x8 | 40
Dips | reps 3x10 | 0
`

function room(extra: Partial<PartnerRoomRow> = {}): PartnerRoomRow {
  return {
    id: 'r1',
    code: 'ABC234',
    status: 'active',
    routine_name: 'Push Day',
    routine_wtt: ROUTINE,
    created_at: new Date(Date.now() - 20 * 60_000).toISOString(),
    started_at: new Date(Date.now() - 12 * 60_000).toISOString(),
    exercise_order: null,
    removed_slots: null,
    added_exercises: null,
    focus_slot: 1,
    member_count: 2,
    partner_ids: ['ana'],
    partner_names: ['Ana'],
    ...extra,
  }
}

function mountRooms(rooms: PartnerRoomRow[], busy = false) {
  return mount(PartnerRooms, {
    props: { rooms, busy },
    global: { plugins: [i18n], stubs: { UserAvatar: true } },
  })
}

describe('PartnerRooms', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    push.mockReset()
    join.mockReset()
    loadRooms.mockReset().mockResolvedValue()
  })

  it('one room in progress: who, where they are, how many, and Join', async () => {
    const w = mountRooms([room()])
    expect(w.text()).toContain('Ana is training now')
    expect(w.text()).toContain('Exercise 2 of 3')
    expect(w.text()).toContain('2 of 8 in')
    expect(w.text()).toContain('Started 12 min ago')
    join.mockResolvedValue({ id: 'r1' })
    await w.get('button').trigger('click')
    await flushPromises()
    expect(join).toHaveBeenCalledWith('ABC234')
    expect(push).toHaveBeenCalledWith({ name: 'room-lobby', params: { id: 'r1' } })
  })

  it('a room not started yet asks you in before it starts', () => {
    const w = mountRooms([
      room({
        status: 'lobby',
        started_at: null,
        partner_names: ['Ana', 'Leo'],
        partner_ids: ['ana', 'leo'],
      }),
    ])
    expect(w.text()).toContain('Ana and Leo are about to start')
    expect(w.text()).toContain('Waiting to start')
    expect(w.get('button').text()).toBe('Join before it starts')
  })

  it('a full room cannot be joined', async () => {
    const w = mountRooms([room({ member_count: 8 })])
    expect(w.get('button').text()).toBe('Room full')
    expect(w.get('button').attributes('disabled')).toBeDefined()
  })

  it('while you train, Join waits for you to finish', () => {
    const w = mountRooms([room()], true)
    expect(w.get('button').text()).toBe('Finish yours to join')
    expect(w.get('button').attributes('disabled')).toBeDefined()
  })

  it('two rooms become one Live now card, each with its own Join', () => {
    const w = mountRooms([
      room(),
      room({
        id: 'r2',
        code: 'XYZ789',
        routine_name: 'Leg Day',
        partner_names: ['Leo'],
        partner_ids: ['leo'],
      }),
    ])
    expect(w.text()).toContain('Live now · 2 rooms')
    expect(w.findAll('li')).toHaveLength(2)
    expect(w.findAll('li')[1]!.text()).toContain('Leg Day · Leo')
  })

  it('a room that ended meanwhile says so and refreshes the cards', async () => {
    const { RoomError } = await import('@/stores/room')
    join.mockRejectedValue(new RoomError('room_not_found'))
    const w = mountRooms([room()])
    await w.get('button').trigger('click')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toBe('No open room with that code.')
    expect(loadRooms).toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })
})
