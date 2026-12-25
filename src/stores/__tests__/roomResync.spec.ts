import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Session } from '@supabase/supabase-js'

type Row = Record<string, unknown>

/** What the fake server holds and how it answers writes. */
const server = {
  room: null as Row | null,
  logs: [] as Row[],
  /** Answers the next set-log reads in turn; once empty, `logs` is used. */
  logReads: [] as Row[][],
  writeError: null as { message: string; code: string } | null,
  writes: [] as { op: 'upsert' | 'delete'; id: string }[],
  onSubscribe: null as ((status: string) => void) | null,
}

vi.mock('@/services/supabase', () => {
  const result = (data: unknown, error: unknown = null) => Promise.resolve({ data, error })
  function from(table: string) {
    return {
      select() {
        return {
          eq() {
            return {
              maybeSingle: () => result(server.room),
              order: () => {
                if (table === 'room_members') {
                  return result([
                    { user_id: 'me', joined_at: '2026-10-16T10:00:00Z', finished_at: null, profiles: { display_name: 'Me' } },
                    { user_id: 'friend', joined_at: '2026-10-16T10:00:01Z', finished_at: null, profiles: { display_name: 'Ana' } },
                  ])
                }
                return result(structuredClone(server.logReads.shift() ?? server.logs))
              },
            }
          },
        }
      },
      upsert(row: Row) {
        server.writes.push({ op: 'upsert', id: row.id as string })
        return result(null, server.writeError)
      },
      delete() {
        return {
          eq(_column: string, id: string) {
            server.writes.push({ op: 'delete', id })
            return result(null, server.writeError)
          },
        }
      },
    }
  }
  const channel = {
    on: () => channel,
    subscribe(cb: (status: string) => void) {
      server.onSubscribe = cb
      return channel
    },
    track: () => Promise.resolve(),
    send: () => Promise.resolve(),
    presenceState: () => ({}),
  }
  const client = {
    from,
    rpc: () => result(null),
    channel: () => channel,
    removeChannel: () => Promise.resolve(),
    realtime: { setAuth: () => Promise.resolve() },
  }
  return { supabase: client, isSupabaseConfigured: true, requireSupabase: () => client }
})
vi.mock('@/lib/exercises/imageCache', () => ({ warmExerciseImages: () => Promise.resolve() }))
vi.mock('@/services/analytics', () => ({ track: () => {} }))

import { useRoomStore } from '@/stores/room'
import { useAuthStore } from '@/stores/auth'
import { useActiveSessionStore } from '@/stores/activeSession'
import { WorkoutParser } from '@/lib/wtx'
import type { StoredRoutine } from '@/stores/routines'

const ROUTINE = `# Push Day
unit: kg

Bench Press | reps 2x8 | 60
`

const ROOM = {
  id: 'room-1',
  code: 'ABC123',
  host_id: 'friend',
  routine_wtt: ROUTINE,
  routine_name: 'Push Day',
  unit: 'kg',
  status: 'active',
  started_at: '2026-10-16T10:00:05Z',
  created_at: '2026-10-16T10:00:00Z',
}

function friendSet(id: string): Row {
  return {
    id,
    room_id: 'room-1',
    user_id: 'friend',
    exercise_name: 'Bench Press',
    set_type: 'N',
    weight: 60,
    reps: 8,
    completed_at: '2026-10-16T10:05:00Z',
  }
}

/** Lets pending promise chains (reads, writes) settle. */
async function settle() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

function signIn() {
  useAuthStore().session = { user: { id: 'me' } } as Session
}

async function openRoom() {
  signIn()
  const room = useRoomStore()
  await room.open('room-1')
  return room
}

/** Completes the first planned set of the active session (which belongs to the room). */
function completeFirstSet() {
  const session = useActiveSessionStore()
  session.start({ id: 'r1', filename: 'push.wtt' } as StoredRoutine, WorkoutParser.parseTemplate(ROUTINE), {
    roomId: 'room-1',
  })
  const id = session.session!.draft.exercises[0]!.loggedSets[0]!.id
  session.updateSet(0, id, { weight: 60, reps: 8 })
  session.completeSet(0, id)
  return id
}

function savedOutbox(): { id: string }[] {
  return JSON.parse(localStorage.getItem('wtx:roomOutbox') ?? '[]')
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  setActivePinia(createPinia())
  Object.assign(server, { room: { ...ROOM }, logs: [], logReads: [], writeError: null, writes: [], onSubscribe: null })
})

afterEach(() => {
  useRoomStore().reset()
  vi.useRealTimers()
})

describe('room: catching up on what Realtime missed', () => {
  it('picks up a set logged between the first load and the live subscription', async () => {
    // The first read (in open) comes back empty; by the time the channel joins, Ana has logged one.
    server.logReads = [[]]
    server.logs = [friendSet('s1')]
    const room = await openRoom()
    expect(room.setLogs).toEqual([])

    server.onSubscribe!('SUBSCRIBED')
    await settle()

    expect(room.setLogs.map((l) => l.id)).toEqual(['s1'])
  })

  it('catches up on sets logged and deleted while the phone was locked', async () => {
    server.logs = [friendSet('s1'), friendSet('s2')]
    const room = await openRoom()
    server.onSubscribe!('SUBSCRIBED')
    await settle()
    expect(room.setLogs.map((l) => l.id)).toEqual(['s1', 's2'])

    // Locked: the channel dropped. Meanwhile s2 was deleted and s3 logged.
    server.logs = [friendSet('s1'), friendSet('s3')]
    server.onSubscribe!('SUBSCRIBED')
    await settle()

    expect(room.setLogs.map((l) => l.id)).toEqual(['s1', 's3'])
  })

  it("keeps this member's unsent set on screen when the server's copy doesn't have it yet", async () => {
    const room = await openRoom()
    server.writeError = { message: 'TypeError: Failed to fetch', code: '' }
    const mine = completeFirstSet()
    await settle()

    server.logs = [friendSet('s1')]
    server.onSubscribe!('SUBSCRIBED')
    await settle()

    expect(room.setLogs.map((l) => l.id).sort()).toEqual([mine, 's1'].sort())
  })
})

describe('room: unsent sets survive the app', () => {
  it('saves a set that failed to send, and delivers it after the app restarts', async () => {
    await openRoom()
    server.writeError = { message: 'TypeError: Failed to fetch', code: '' }
    const mine = completeFirstSet()
    await settle()
    expect(savedOutbox().map((op) => op.id)).toEqual([mine])

    // The app is killed (its timers die with it) and opened again, now online.
    useRoomStore().reset()
    vi.clearAllTimers()
    setActivePinia(createPinia())
    server.writeError = null
    server.writes = []
    signIn()
    useRoomStore()
    await vi.advanceTimersByTimeAsync(5000)

    expect(server.writes).toEqual([{ op: 'upsert', id: mine }])
    expect(localStorage.getItem('wtx:roomOutbox')).toBeNull()
  })

  it('sends what is waiting as soon as the channel joins again', async () => {
    await openRoom()
    server.writeError = { message: 'TypeError: Failed to fetch', code: '' }
    const mine = completeFirstSet()
    await settle()
    server.writeError = null
    server.writes = []

    server.onSubscribe!('SUBSCRIBED')
    await settle()

    expect(server.writes).toEqual([{ op: 'upsert', id: mine }])
    expect(savedOutbox()).toEqual([])
  })

  it('drops a write the server refused, instead of retrying it forever', async () => {
    await openRoom()
    server.writeError = { message: 'new row violates row-level security policy', code: '42501' }
    completeFirstSet()
    await settle()
    expect(savedOutbox()).toEqual([])

    server.writes = []
    await vi.advanceTimersByTimeAsync(20_000)
    expect(server.writes).toEqual([])
  })

  it('forgets writes older than a day', async () => {
    localStorage.setItem(
      'wtx:roomOutbox',
      JSON.stringify([{ kind: 'delete', id: 'old', roomId: 'room-1', at: Date.now() - 25 * 60 * 60 * 1000 }]),
    )
    signIn()
    useRoomStore()
    await vi.advanceTimersByTimeAsync(5000)

    expect(server.writes).toEqual([])
  })
})
