import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { requireSupabase } from '@/services/supabase'
import { track } from '@/services/analytics'
import { useActiveSessionStore } from '@/stores/activeSession'
import { useRoutinesStore } from '@/stores/routines'
import { useAuthStore } from '@/stores/auth'
import { useSessionsStore } from '@/stores/sessions'
import { memberProgress } from '@/lib/roomRecap'
import { plannedWorkingSets, type PlannedExercise } from '@/lib/memberSession'
import { clearedExercises, lastOneIn, teamProgress } from '@/lib/teamProgress'
import { parseTemplateText } from '@/lib/parseRoutine'
import { allTimeBestsByExercise, type ExerciseBest } from '@/lib/sessionRecords'
import {
  completesExercise,
  isLiveRecord,
  parsePrPayload,
  parseReactionPayload,
  type ReactionEmoji,
  type RoomEvent,
} from '@/lib/roomEvents'
import { newUuid } from '@/lib/uuid'
import {
  ADDED_EXERCISES_MAX,
  hostOrder,
  mergeRoomRow,
  missingAdded,
  normalizeAdded,
  normalizeFocus,
  normalizeOrder,
  normalizeRemoved,
  normalizeSwaps,
  orderedRoutine,
  pendingSwaps,
  roomSlots,
  sameEdits,
  sameOrder,
  swapsRecord,
} from '@/lib/roomOrder'
import { HOST_BEAT_MS, claimDelayMs, nextHost } from '@/lib/roomHost'
import { isConflict, startVerdict, type WorkoutConflict } from '@/lib/workoutConflict'
import type { WorkoutSession } from '@/lib/wtx'
import type { RoomRow, Tables } from '@/lib/supabase/database.types'
import type { SessionSetDraft } from '@/lib/serializeSession'
import { EXERCISE_NAME_MAX, rpcErrorCode } from '@/lib/supabase/limits'

export type SetLog = Tables<'room_set_logs'>

export interface RoomMember {
  userId: string
  displayName: string
  joinedAt: string
  finishedAt: string | null
  /** When they left the running workout; their sets stay in the recap. */
  leftAt?: string | null
}

/** A room error the UI can translate: `room.errors.<code>`. */
export class RoomError extends Error {
  constructor(
    public code:
      | 'room_not_found'
      | 'room_full'
      | 'not_authenticated'
      | 'rate_limited'
      | 'unknown'
      | WorkoutConflict,
    message?: string,
  ) {
    super(message ?? code)
  }
}

const CURRENT_KEY = 'wtx:currentRoom'
const MUTED_KEY = 'wtx:roomAlertsMuted'
const RETRY_MS = 5000
/** Set writes that haven't reached the server yet, kept across app restarts. */
const OUTBOX_KEY = 'wtx:roomOutbox'
/** An unsent write older than this is dropped: its room has long ended. */
const OUTBOX_MAX_AGE_MS = 24 * 60 * 60 * 1000
const MAX_EVENTS = 30
/** How often a member checks whether a silent host should be taken over from. */
const CLAIM_CHECK_MS = 15_000
/** After a refused claim (the server saw the host more recently), look again this much later. */
const CLAIM_RETRY_MS = 60_000
/** Minimum gap between two cheers from this device, so a tap-spree can't flood the room. */
const REACTION_THROTTLE_MS = 400

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

const nameKey = (name: string) => name.trim().toLowerCase()

/** Active-session actions that change a set the room should know about. */
const SET_ACTIONS = new Set(['completeSet', 'uncompleteSet', 'updateSet', 'cycleSetType', 'removeSet', 'restoreSet', 'removeExercise', 'replaceExercise'])

const ROOM_ERROR_CODES = ['room_not_found', 'room_full', 'not_authenticated', 'rate_limited'] as const

function toRoomError(error: { message?: string } | null | undefined): RoomError {
  return new RoomError(rpcErrorCode(error, ROOM_ERROR_CODES), error?.message)
}

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1'
  } catch {
    return false
  }
}

function readCurrentId(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY)
  } catch {
    return null
  }
}

/**
 * The group workout room this device is in: its members, their live sets
 * (Supabase Realtime) and who is online (Presence). Completed sets from the
 * active session are pushed here as they're ticked.
 */
export const useRoomStore = defineStore('room', () => {
  const room = ref<RoomRow | null>(null)
  const members = ref<RoomMember[]>([])
  const setLogs = ref<SetLog[]>([])
  const onlineIds = ref<string[]>([])
  const currentRoomId = ref<string | null>(readCurrentId())
  /** Group alerts off (toasts and bursts) — the user's call, never forced on them. */
  const muted = ref(readMuted())

  watch(muted, (value) => {
    try {
      localStorage.setItem(MUTED_KEY, value ? '1' : '0')
    } catch {
      /* storage unavailable */
    }
  })

  watch(currentRoomId, (id) => {
    try {
      if (id) localStorage.setItem(CURRENT_KEY, id)
      else localStorage.removeItem(CURRENT_KEY)
    } catch {
      /* storage unavailable */
    }
  })

  let channel: RealtimeChannel | null = null
  /** Whether the current channel has joined before — a later join is a reconnect. */
  let joinedOnce = false

  // A finished room is immutable (no transition leads out of 'finished', and
  // every write policy requires the room to be active) — once it flips, there's
  // nothing left to listen for, so drop the live connection right away instead
  // of waiting for the next `open()`/logout to close it.
  watch(
    () => room.value?.status,
    (status) => {
      if (status === 'finished') close()
    },
  )

  const activeSession = useActiveSessionStore()
  const myId = computed(() => useAuthStore().user?.id ?? null)
  const isHost = computed(() => !!room.value && room.value.host_id === myId.value)

  /** Live happenings for toasts (newest last). Cleared when the room changes. */
  const events = ref<RoomEvent[]>([])

  function addEvent(event: DistributiveOmit<RoomEvent, 'id' | 'at'>) {
    const stamped = { ...event, id: newUuid(), at: Date.now() } as RoomEvent
    events.value = [...events.value.slice(-(MAX_EVENTS - 1)), stamped]
  }

  const isMember = (userId: string) => members.value.some((m) => m.userId === userId)

  // The host role moved — the host left, finished, or went silent and someone
  // took over: say who leads now. Opening another room is not a change.
  watch(
    () => [room.value?.id, room.value?.host_id] as const,
    ([id, host], [prevId, prevHost]) => {
      if (!id || id !== prevId || host === prevHost) return
      hostMissingSince = null
      if (host && prevHost) addEvent({ kind: 'host-changed', from: host })
    },
  )

  /** Who'd lead if the host left now; `null` when nobody would be left (the room would end). */
  const successor = computed(() => nextHost(members.value, room.value?.host_id ?? null))

  /** The room's routine as written — everyone follows the same snapshot. */
  const baseRoutine = computed<PlannedExercise[]>(() => {
    const parsed = room.value ? parseTemplateText(room.value.routine_wtt) : undefined
    return parsed?.ok ? parsed.template.exercises : []
  })

  /** Exercises the host added mid-workout; each takes the next slot after the written routine's. */
  const addedExercises = computed(() => normalizeAdded(room.value?.added_exercises))
  /**
   * The room's routine slot by slot: as written, then the host's additions,
   * each under the movement the host swapped into it, if any.
   */
  const slots = computed<PlannedExercise[]>(() =>
    roomSlots(baseRoutine.value, room.value?.added_exercises, room.value?.swapped_slots),
  )
  /** The host's order of the routine's slots — the one order everyone follows. */
  const order = computed(() => normalizeOrder(room.value?.exercise_order, slots.value.length))
  const orderVersion = computed(() => room.value?.order_version ?? 0)
  /** Routine slots the host removed for everyone. */
  const removedSlots = computed(() => normalizeRemoved(room.value?.removed_slots, slots.value.length))
  /** Movements the host swapped into routine slots. */
  const swaps = computed(() => normalizeSwaps(room.value?.swapped_slots, slots.value.length))
  /** The slot the host is on. */
  const focusSlot = computed(() => normalizeFocus(room.value?.focus_slot, slots.value.length))

  /** The room's routine, in the host's order, without the exercises the host removed. */
  const routineExercises = computed<PlannedExercise[]>(() =>
    orderedRoutine(slots.value, room.value?.exercise_order, room.value?.removed_slots),
  )

  /**
   * Where someone starting now begins: the exercise the host is on, so a late
   * joiner lands next to the group — or the routine's first, before the host
   * has moved.
   */
  const startExercise = computed<string | null>(() => {
    const focus = focusSlot.value
    if (focus !== null && !removedSlots.value.includes(focus)) {
      const name = slots.value[focus]?.name
      if (name) return name
    }
    return routineExercises.value[0]?.name ?? null
  })

  /** Planned working sets per exercise (by normalized name). */
  const plannedByName = computed(
    () => new Map(routineExercises.value.map((e) => [nameKey(e.name), plannedWorkingSets(e)])),
  )

  /** The group vs the routine: shared progress, each member's part visible but unranked. */
  const team = computed(() => teamProgress(routineExercises.value, members.value, setLogs.value))
  /** Whoever the team is waiting on once everyone else is done. */
  const lastIn = computed(() => lastOneIn(routineExercises.value, members.value, setLogs.value))
  const cleared = computed(() =>
    clearedExercises(
      routineExercises.value,
      members.value.map((m) => m.userId),
      setLogs.value,
    ),
  )

  /** Exercises already cleared when we started following the room — only new ones are celebrated. */
  let clearedSeen: Set<string> | null = null
  watch(cleared, (names) => {
    if (!clearedSeen) return
    for (const name of names) {
      if (clearedSeen.has(name)) continue
      clearedSeen.add(name)
      addEvent({ kind: 'team-cleared', from: '', exercise: name })
    }
  })

  /** Members in join order, with live progress and online state. */
  const progress = computed(() =>
    members.value.map((m) => ({
      ...m,
      ...memberProgress(m.userId, setLogs.value),
      online: onlineIds.value.includes(m.userId),
    })),
  )

  /** Full member list — only needed for the initial load; later changes arrive over Realtime. */
  async function fetchMembers(roomId: string) {
    const { data, error } = await requireSupabase()
      .from('room_members')
      // `*`, not a column list: a server without left_at yet still answers.
      .select('*, profiles(display_name)')
      .eq('room_id', roomId)
      .order('joined_at')
    if (error) throw error
    if (room.value?.id !== roomId) return
    members.value = (data ?? []).map((row) => ({
      userId: row.user_id,
      displayName: (row.profiles as { display_name: string } | null)?.display_name ?? '—',
      joinedAt: row.joined_at,
      finishedAt: row.finished_at,
      leftAt: row.left_at ?? null,
    }))
  }

  /** A joining member's row already carries everything but their name — one small lookup for that. */
  async function fetchMemberName(userId: string): Promise<string> {
    const { data } = await requireSupabase().from('profiles').select('display_name').eq('id', userId).maybeSingle()
    return data?.display_name ?? '—'
  }

  interface MemberRow {
    user_id: string
    joined_at: string
    finished_at: string | null
    left_at?: string | null
  }

  /** Someone else joined — their row arrived over Realtime; only their name needs a query. */
  function addMember(row: MemberRow, displayName: string) {
    if (isMember(row.user_id)) return
    members.value = [
      ...members.value,
      {
        userId: row.user_id,
        displayName,
        joinedAt: row.joined_at,
        finishedAt: row.finished_at,
        leftAt: row.left_at ?? null,
      },
    ]
    addEvent({ kind: 'joined', from: row.user_id })
  }

  /** finished_at or left_at changed on a member we already know about — patch it in place, no query. */
  function updateMember(row: Pick<MemberRow, 'user_id' | 'finished_at' | 'left_at'>) {
    const index = members.value.findIndex((m) => m.userId === row.user_id)
    if (index < 0) return
    const known = members.value[index]!
    const leftAt = row.left_at === undefined ? (known.leftAt ?? null) : row.left_at
    if (known.finishedAt === row.finished_at && (known.leftAt ?? null) === leftAt) return
    const wasFinished = !!known.finishedAt
    const next = [...members.value]
    next[index] = { ...known, finishedAt: row.finished_at, leftAt }
    members.value = next
    if (!wasFinished && row.finished_at) {
      addEvent({ kind: 'finished', from: row.user_id })
      if (members.value.length > 1 && members.value.every((m) => m.finishedAt)) {
        addEvent({ kind: 'team-finished', from: '' })
      }
    }
  }

  /** Someone left — their id is all a delete payload carries, and that's all removing them needs. */
  function removeMember(userId: string) {
    members.value = members.value.filter((m) => m.userId !== userId)
  }

  /** Announces "Ana finished Squat" when someone else's set completes an exercise's plan. */
  function noticeExerciseDone(log: SetLog) {
    if (log.user_id === myId.value || log.set_type === 'W') return
    if (setLogs.value.some((l) => l.id === log.id)) return
    const key = nameKey(log.exercise_name)
    const before = setLogs.value.filter(
      (l) => l.user_id === log.user_id && l.set_type !== 'W' && nameKey(l.exercise_name) === key,
    ).length
    if (completesExercise(plannedByName.value.get(key), before)) {
      addEvent({ kind: 'exercise-done', from: log.user_id, exercise: log.exercise_name })
    }
  }

  function upsertLocalLog(log: SetLog) {
    const index = setLogs.value.findIndex((l) => l.id === log.id)
    if (index >= 0) setLogs.value[index] = log
    else setLogs.value.push(log)
  }

  function removeLocalLog(id: string) {
    setLogs.value = setLogs.value.filter((l) => l.id !== id)
  }

  async function subscribe(roomId: string) {
    const sb = requireSupabase()
    const filter = `room_id=eq.${roomId}`
    // Private: only the room's members may join, see who's online or broadcast
    // (the realtime.messages policies in 20261102000004_rooms.sql). The socket
    // has to carry the signed-in user's token before it joins.
    await sb.realtime.setAuth()
    if (currentRoomId.value !== roomId) return
    channel = sb
      .channel(`room:${roomId}`, {
        config: { private: true, presence: { key: myId.value ?? '' }, broadcast: { self: false } },
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, (p) => {
        if (room.value?.id === roomId) room.value = mergeRoomRow(room.value, p.new as RoomRow)
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_members', filter }, (p) => {
        const row = p.new as MemberRow
        void fetchMemberName(row.user_id).then((name) => addMember(row, name))
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'room_members', filter }, (p) => {
        updateMember(p.new as MemberRow)
      })
      // Delete events can't be filtered server-side; the old row carries the primary key.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_members' }, (p) => {
        const row = p.old as { room_id?: string; user_id?: string }
        if (row.room_id === roomId && row.user_id) removeMember(row.user_id)
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_set_logs', filter }, (p) => {
        const log = p.new as SetLog
        noticeExerciseDone(log)
        upsertLocalLog(log)
        changesDuringResync?.set(log.id, log)
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'room_set_logs', filter }, (p) => {
        const log = p.new as SetLog
        upsertLocalLog(log)
        changesDuringResync?.set(log.id, log)
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_set_logs' }, (p) => {
        const id = (p.old as { id?: string }).id
        if (!id) return
        removeLocalLog(id)
        changesDuringResync?.set(id, null)
      })
      // Cheers and live PRs: ephemeral Broadcast messages, validated since they come from other clients.
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        const reaction = parseReactionPayload(payload)
        if (reaction && isMember(reaction.from)) addEvent({ kind: 'reaction', ...reaction })
      })
      .on('broadcast', { event: 'pr' }, ({ payload }) => {
        const pr = parsePrPayload(payload)
        if (pr && isMember(pr.from)) addEvent({ kind: 'pr', ...pr })
      })
      .on('presence', { event: 'sync' }, () => {
        onlineIds.value = channel ? Object.keys(channel.presenceState()) : []
      })
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return
        void channel?.track({ online_at: new Date().toISOString() })
        // Read everything again on every join, the first included. Realtime only
        // delivers changes made while subscribed: on the first join that misses
        // whatever landed between open()'s load and now, and after a drop (a
        // locked phone) it misses everything that happened meanwhile.
        void resync(roomId)
        flushOutbox()
        if (!joinedOnce) startHostWatch(roomId)
        joinedOnce = true
      })
  }

  /** Set changes heard over Realtime while a resync's read is in flight; they're newer than that read. */
  let changesDuringResync: Map<string, SetLog | null> | null = null

  /**
   * Re-reads the room, its members and all their sets, then lays on top what
   * the read can't know yet: changes heard over Realtime meanwhile, and this
   * device's own writes still waiting in the outbox.
   */
  async function resync(roomId: string) {
    const changes = new Map<string, SetLog | null>()
    changesDuringResync = changes
    try {
      const sb = requireSupabase()
      const [roomRes, logs] = await Promise.all([
        sb.from('rooms').select('*').eq('id', roomId).maybeSingle(),
        sb.from('room_set_logs').select('*').eq('room_id', roomId).order('completed_at'),
        fetchMembers(roomId).catch(() => {}),
      ])
      if (room.value?.id !== roomId) return
      if (roomRes.data) room.value = mergeRoomRow(room.value, roomRes.data)
      if (!logs.error && logs.data) setLogs.value = withLocalChanges(roomId, logs.data, changes)
    } catch {
      /* offline again: the next join tries once more */
    } finally {
      if (changesDuringResync === changes) changesDuringResync = null
    }
  }

  function withLocalChanges(roomId: string, server: SetLog[], changes: Map<string, SetLog | null>): SetLog[] {
    const byId = new Map(server.map((log) => [log.id, log]))
    for (const [id, log] of changes) {
      if (log) byId.set(id, log)
      else byId.delete(id)
    }
    for (const op of outbox.values()) {
      if (op.kind === 'delete') {
        if (op.roomId === roomId) byId.delete(op.id)
      } else if (op.row.room_id === roomId) {
        const known = byId.get(op.id) ?? setLogs.value.find((l) => l.id === op.id)
        byId.set(op.id, { ...op.row, completed_at: known?.completed_at ?? new Date(op.at).toISOString() })
      }
    }
    return [...byId.values()]
  }

  /** Re-reads the room row, e.g. after reconnecting. Keeps a newer order held here. */
  async function refreshRoom(roomId: string, opts?: { force?: boolean }) {
    const { data } = await requireSupabase().from('rooms').select('*').eq('id', roomId).maybeSingle()
    if (!data || room.value?.id !== roomId) return
    room.value = opts?.force ? data : mergeRoomRow(room.value, data)
  }

  function close() {
    if (channel) void requireSupabase().removeChannel(channel)
    channel = null
    joinedOnce = false
    onlineIds.value = []
    stopHostWatch()
  }

  // --- When the host goes quiet ---------------------------------------------
  //
  // Leaving and finishing pass the host role on at once, on the server. A host
  // whose app just went away (battery, crash, no signal) can't say so: their
  // open app tells the server it's there every HOST_BEAT_MS, and once they've
  // been gone from the room for the grace period, the member first in line
  // claims the role. The server checks the host's last beat itself, so an early
  // or a second claim is refused and changes nothing.

  let beatTimer: ReturnType<typeof setInterval> | undefined
  let claimTimer: ReturnType<typeof setInterval> | undefined
  let onVisible: (() => void) | undefined
  let claiming = false
  /** When this device first saw the host missing from the room; reset while they're there. */
  let hostMissingSince: number | null = null

  function hostBeat(roomId: string) {
    const current = room.value
    if (!isHost.value || current?.id !== roomId || current.status === 'finished') return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    void requireSupabase().rpc('room_host_beat', { p_room_id: roomId })
  }

  /**
   * One round of the silent-host check: takes over from a host who has been
   * gone longer than this member's place in line allows.
   */
  async function checkHost(roomId: string, now = Date.now()) {
    const current = room.value
    if (claiming || !current || current.id !== roomId || current.status === 'finished') return
    const host = current.host_id
    if (host && onlineIds.value.includes(host)) {
      hostMissingSince = null
      return
    }
    const delay = claimDelayMs(members.value, host, onlineIds.value, myId.value)
    if (delay === null) return
    hostMissingSince ??= now
    if (now - hostMissingSince < delay) return
    claiming = true
    try {
      const { data, error } = await requireSupabase().rpc('claim_room_host', { p_room_id: roomId })
      if (error) {
        // The server saw the host more recently, or someone else got there first: look again later.
        hostMissingSince = now - delay + CLAIM_RETRY_MS
        return
      }
      if (data?.id && room.value?.id === roomId) room.value = mergeRoomRow(room.value, data)
    } finally {
      claiming = false
    }
  }

  function startHostWatch(roomId: string) {
    stopHostWatch()
    hostBeat(roomId)
    beatTimer = setInterval(() => hostBeat(roomId), HOST_BEAT_MS)
    claimTimer = setInterval(() => void checkHost(roomId), CLAIM_CHECK_MS)
    if (typeof document !== 'undefined') {
      onVisible = () => {
        if (document.visibilityState === 'visible') hostBeat(roomId)
      }
      document.addEventListener('visibilitychange', onVisible)
    }
  }

  function stopHostWatch() {
    clearInterval(beatTimer)
    clearInterval(claimTimer)
    beatTimer = claimTimer = undefined
    if (onVisible && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
    onVisible = undefined
    hostMissingSince = null
  }

  /** Loads a room this user belongs to and starts following it live. */
  async function open(roomId: string) {
    if (room.value?.id === roomId && channel) return
    close()
    const sb = requireSupabase()
    const { data, error } = await sb.from('rooms').select('*').eq('id', roomId).maybeSingle()
    if (error) throw toRoomError(error)
    if (!data) throw new RoomError('room_not_found')

    room.value = data
    members.value = []
    setLogs.value = []
    events.value = []
    clearedSeen = null
    currentRoomId.value = roomId

    const [, logs] = await Promise.all([
      fetchMembers(roomId),
      sb.from('room_set_logs').select('*').eq('room_id', roomId).order('completed_at'),
    ])
    if (logs.error) throw toRoomError(logs.error)
    if (room.value?.id !== roomId) return
    setLogs.value = logs.data ?? []
    clearedSeen = new Set(cleared.value)
    // A finished room can't change again — recap views need no live connection.
    if (data.status !== 'finished') await subscribe(roomId)
  }

  /**
   * The room this device is in and still has a workout to do in: one that
   * hasn't finished, and that this user hasn't finished their part of. Only
   * what is known here and now counts — a room id left in storage from another
   * day never stops a workout from starting.
   */
  const openRoomId = computed(() => {
    const current = room.value
    if (!current || current.status === 'finished') return null
    const mine = members.value.find((m) => m.userId === myId.value)
    const logged = useSessionsStore().sessions.some((s) => s.roomId === current.id)
    return mine?.finishedAt || logged ? null : current.id
  })

  /**
   * One workout at a time: a room can't be created or joined while a workout
   * is running, or from inside another room.
   *
   * @throws A {@link RoomError} the UI translates, before anything is sent.
   */
  function assertFreeForNewRoom() {
    const verdict = startVerdict(
      { session: activeSession.session, openRoomId: openRoomId.value },
      { kind: 'new-room' },
    )
    if (isConflict(verdict)) throw new RoomError(verdict)
  }

  /**
   * Creates a room from a library routine, with this user as host. A private
   * room never shows on partners' Friends tab; joining is by code only.
   */
  async function create(routineId: string, opts: { private?: boolean } = {}): Promise<RoomRow> {
    assertFreeForNewRoom()
    const routines = useRoutinesStore()
    const routine = routines.getById(routineId)
    const parsed = routines.parsed(routineId)
    if (!routine || !parsed?.ok) throw new RoomError('unknown', 'Routine not found')

    const { data, error } = await requireSupabase().rpc('create_room', {
      p_routine_wtt: routine.rawText,
      p_routine_name: parsed.template.name || routine.filename.replace(/\.wtt$/i, ''),
      p_unit: parsed.template.unit ?? null,
      ...(opts.private ? { p_private: true } : {}),
    })
    if (error || !data?.id) throw toRoomError(error)
    await open(data.id)
    track('room_created')
    return data
  }

  /** Joins a room by its 6-character code. */
  async function join(code: string): Promise<RoomRow> {
    assertFreeForNewRoom()
    const { data, error } = await requireSupabase().rpc('join_room', { p_code: code })
    if (error) throw toRoomError(error)
    // An unknown code comes back as an empty row, not an error, so the server
    // can count the miss toward its brute-force limit.
    if (!data?.id) throw new RoomError('room_not_found')
    await open(data.id)
    track('room_joined')
    return data
  }

  /** Host only: moves the room from the lobby into the workout. */
  async function start() {
    if (!room.value) return
    const { error } = await requireSupabase().from('rooms').update({ status: 'active' }).eq('id', room.value.id)
    if (error) throw toRoomError(error)
    // Don't wait for the realtime echo — the host's own screen should move on now
    // (the echo then brings the server's started_at for the shared countdown).
    if (room.value.status === 'lobby') {
      room.value = { ...room.value, status: 'active', started_at: new Date().toISOString() }
    }
  }

  /** Host only: ends the room for everyone. */
  async function end() {
    if (!room.value) return
    const { error } = await requireSupabase().from('rooms').update({ status: 'finished' }).eq('id', room.value.id)
    if (error) throw toRoomError(error)
    room.value = { ...room.value, status: 'finished' }
  }

  /** Marks this user's workout finished; the room closes once everyone has. */
  async function finishMine(roomId: string) {
    const uid = myId.value
    if (!uid) return
    await requireSupabase()
      .from('room_members')
      .update({ finished_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .eq('user_id', uid)
  }

  /**
   * Leaves the room. Before it starts the membership goes; once it's running
   * this member is marked as left (their sets stay in the recap). If they were
   * the host, the server hands the role to whoever joined earliest of those
   * still working out — or ends the room if nobody is.
   */
  async function leave() {
    const current = room.value
    const uid = myId.value
    if (current && uid && current.status !== 'finished') {
      try {
        await requireSupabase().rpc('leave_room', { p_room_id: current.id })
      } catch {
        /* offline: stop following here anyway */
      }
    }
    reset()
  }

  function reset() {
    close()
    room.value = null
    members.value = []
    setLogs.value = []
    events.value = []
    clearedSeen = null
    currentRoomId.value = null
    bestsRoomId = null
    announcedRecords.clear()
    clearTimeout(orderRetryTimer)
    orderRetryTimer = undefined
  }

  // --- Cheers and live PRs (Realtime Broadcast) -----------------------------

  let lastReactionAt = 0

  /**
   * Sends a cheer to a member. Broadcast-only: nothing is stored, and it
   * reaches whoever is connected right now.
   *
   * @returns Whether it was sent (false when throttled or not connected).
   */
  function sendReaction(to: string, emoji: ReactionEmoji): boolean {
    const from = myId.value
    const now = Date.now()
    if (!channel || !from || now - lastReactionAt < REACTION_THROTTLE_MS) return false
    lastReactionAt = now
    void channel.send({ type: 'broadcast', event: 'reaction', payload: { from, to, emoji } })
    return true
  }

  /** All-time bests from this user's past sessions, computed once per room workout. */
  let bests = new Map<string, ExerciseBest>()
  let bestsRoomId: string | null = null
  /** Heaviest weight already announced per exercise this workout. */
  const announcedRecords = new Map<string, number>()

  function priorBests(roomId: string): Map<string, ExerciseBest> {
    if (bestsRoomId !== roomId) {
      const sessions = useSessionsStore()
      const past = sessions.list
        .map((s) => sessions.parsed(s.id))
        .filter((r): r is { ok: true; session: WorkoutSession } => r?.ok === true)
        .map((r) => r.session)
      bests = allTimeBestsByExercise(past)
      bestsRoomId = roomId
      announcedRecords.clear()
    }
    return bests
  }

  /** Celebrates a new all-time best the moment the set is ticked — here and for everyone in the room. */
  function checkLiveRecord(roomId: string, exerciseName: string, set: SessionSetDraft) {
    const from = myId.value
    if (!from || set.type !== 'number' || set.weight === null || set.reps === null) return
    const key = nameKey(exerciseName)
    if (!isLiveRecord(priorBests(roomId).get(key), announcedRecords.get(key), set.weight)) return
    announcedRecords.set(key, set.weight)

    const pr = { from, exercise: exerciseName, weight: set.weight, reps: set.reps }
    if (room.value?.id === roomId) addEvent({ kind: 'pr', ...pr })
    if (channel && room.value?.id === roomId) void channel.send({ type: 'broadcast', event: 'pr', payload: pr })
  }

  // --- The host's routine: its order and its exercises ----------------------
  //
  // The host's session is the one source of the routine. When the host
  // reorders or removes a routine exercise, the new order and the removed
  // slots go to the room row (versioned); every guest's session follows that
  // row as it arrives over Realtime, when the room loads (a late joiner) and
  // when the channel rejoins (a reconnect). Guests can't reorder, nor remove
  // the routine's exercises — only ones they added themselves.

  // The session's own guard: only the host may touch the shared routine.
  watch(
    [isHost, () => room.value?.id, () => activeSession.session?.roomId],
    () => {
      const roomId = activeSession.session?.roomId
      activeSession.setHostsRoom(!!roomId && room.value?.id === roomId && isHost.value)
    },
    { immediate: true, flush: 'sync' },
  )

  /**
   * Puts a guest's session in the room's order, without the exercises the
   * host removed. Idempotent: run whenever the order, the room or the session
   * changes.
   *
   * @param announce Whether a change gets a toast — not when it just undoes
   *   a reorder the guest tried themselves.
   */
  function followOrder(announce = true) {
    const session = activeSession.session
    const current = room.value
    if (!session || !current || session.roomId !== current.id || !myId.value || isHost.value) return
    const followedBefore = session.orderVersion
    // A row older than the plan already followed has nothing new to add — and
    // could bring back an exercise the host has since taken out.
    const fresh = followedBefore === undefined || orderVersion.value >= followedBefore
    const { dropped, kept } = activeSession.followRoomRemovals(removedSlots.value)
    const swapped = fresh
      ? activeSession.followRoomSwaps(pendingSwaps(session.draft.exercises, swaps.value, session.roomSwaps))
      : []
    const added = fresh
      ? activeSession.followRoomAdditions(
          missingAdded(
            baseRoutine.value.length,
            addedExercises.value,
            session.draft.exercises.map((e) => e.slot),
            removedSlots.value,
          ).map((slot) => ({ slot, name: slots.value[slot]!.name })),
        )
      : []
    const moved = activeSession.followRoomOrder(order.value, orderVersion.value)
    const focus = focusSlot.value
    const onScreen = activeSession.focusedExercise
    const focused =
      fresh && focus !== null && session.roomFocus !== focus ? activeSession.followRoomFocus(focus) : null
    // A session just started takes the room's routine silently; only a change mid-workout is news.
    if (!announce || followedBefore === undefined || !current.host_id) return
    const from = current.host_id
    for (const exercise of dropped) addEvent({ kind: 'exercise-removed', from, exercise, kept: false })
    for (const exercise of kept) addEvent({ kind: 'exercise-removed', from, exercise, kept: true })
    for (const swap of swapped) {
      addEvent({ kind: 'exercise-swapped', from, exercise: swap.from, to: swap.to, kept: swap.kept })
    }
    for (const exercise of added) addEvent({ kind: 'exercise-added', from, exercise })
    // An exercise just added says enough about where things are; a reorder alone gets its own word.
    if (moved && !added.length) addEvent({ kind: 'order-changed', from })
    // Already there: nothing moves, nothing to say.
    if (focused && focused !== onScreen) addEvent({ kind: 'focus-moved', from, exercise: focused.name })
  }

  watch(
    [
      () => activeSession.session,
      () => room.value?.id,
      orderVersion,
      () => room.value?.exercise_order,
      () => room.value?.removed_slots,
      () => room.value?.added_exercises,
      () => room.value?.swapped_slots,
      () => room.value?.focus_slot,
      isHost,
    ],
    () => followOrder(),
  )

  /** Whether a write of the host's order is in flight, and whether a newer one is waiting behind it. */
  let orderSending = false
  let orderDirty = false
  let orderRetryTimer: ReturnType<typeof setTimeout> | undefined

  /** What the host just changed, beyond what their session's order already says. */
  interface HostEdit {
    /** A routine slot the host took out — removed for everyone. */
    removedSlot?: number
    /** An exercise the host added: it takes the next slot. */
    added?: string
    /** A movement the host swapped into a slot. */
    swap?: { slot: number; name: string }
  }

  /**
   * Host only: makes the host's session the room's plan — its order, what
   * the host removed, added and swapped, and the exercise the host is on.
   */
  function publishOrder(roomId: string, edit: HostEdit = {}) {
    const current = room.value
    const session = activeSession.session
    if (!current || current.id !== roomId || !session || current.status === 'finished') return
    const added = edit.added ? [...addedExercises.value, edit.added] : addedExercises.value
    const count = baseRoutine.value.length + added.length
    const nextSwaps = new Map(swaps.value)
    if (edit.swap) nextSwaps.set(edit.swap.slot, edit.swap.name)
    const next = hostOrder(
      current.exercise_order,
      session.draft.exercises.map((e) => e.slot),
      count,
    )
    const removed = normalizeRemoved([...removedSlots.value, edit.removedSlot], count)
    const focus = normalizeFocus(activeSession.focusedExercise?.slot, count) ?? focusSlot.value
    const edits = { added, swaps: nextSwaps, focus }
    const held = { added: addedExercises.value, swaps: swaps.value, focus: focusSlot.value }
    if (sameOrder(next, order.value) && sameOrder(removed, removedSlots.value) && sameEdits(edits, held)) return
    // Shown here at once; the server's version for it comes back with the write.
    room.value = {
      ...current,
      exercise_order: next,
      removed_slots: removed,
      added_exercises: added,
      swapped_slots: swapsRecord(nextSwaps),
      focus_slot: focus,
      order_version: orderVersion.value + 1,
    }
    void sendOrder(roomId)
  }

  /** The room's whole plan — order, removals, additions, swaps and focus — in one write. */
  function writePlan(roomId: string, row: RoomRow) {
    return requireSupabase().rpc('set_room_routine', {
      p_room_id: roomId,
      p_order: row.exercise_order ?? [],
      p_removed: row.removed_slots ?? [],
      p_added: row.added_exercises ?? [],
      p_swaps: row.swapped_slots ?? {},
      p_focus: row.focus_slot ?? null,
    })
  }

  /** One write in flight at a time, always carrying the latest order; retried while offline. */
  async function sendOrder(roomId: string) {
    if (orderSending) {
      orderDirty = true
      return
    }
    orderSending = true
    clearTimeout(orderRetryTimer)
    try {
      do {
        orderDirty = false
        const latest = room.value?.id === roomId ? room.value : null
        if (!latest?.exercise_order) return
        const { data, error } = await writePlan(roomId, latest)
        if (error) {
          // No code: the request never got there (offline) — try again shortly.
          if (!error.code) orderRetryTimer = setTimeout(() => void sendOrder(roomId), RETRY_MS)
          // Refused (no longer the host, room closed): show the room's real order again.
          else await refreshRoom(roomId, { force: true }).catch(() => {})
          return
        }
        // The host is the only writer: with nothing newer queued, the server's row is the truth.
        if (data?.id && !orderDirty && room.value?.id === roomId) room.value = data
      } while (orderDirty)
    } finally {
      orderSending = false
    }
  }

  // Where the host is, everyone goes: the host's move to another exercise is the room's.
  // Becoming host isn't a move: the new host's screen doesn't pull everyone
  // over the moment the role arrives — their next move does.
  watch(
    [() => activeSession.focusedExercise?.slot, () => room.value?.id, () => room.value?.status, isHost],
    ([slot, id, status], [prevSlot, prevId, prevStatus]) => {
      if (slot === prevSlot && id === prevId && status === prevStatus) return
      const roomId = activeSession.session?.roomId
      if (!roomId || !isHost.value || room.value?.id !== roomId || room.value.status !== 'active') return
      publishOrder(roomId)
    },
  )

  // --- Pushing the active session's sets -----------------------------------

  type SetRow = Omit<SetLog, 'completed_at'>
  /** One set write waiting for the server. Only the latest per set matters. */
  type OutboxOp =
    | { kind: 'upsert'; id: string; row: SetRow; at: number }
    | { kind: 'delete'; id: string; roomId: string; at: number }

  /**
   * Set writes not yet confirmed by the server, saved to storage so that a
   * killed app or a phone that slept through the retry still delivers them.
   */
  const outbox = readOutbox()
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  function readOutbox(): Map<string, OutboxOp> {
    try {
      const saved = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]') as OutboxOp[]
      const fresh = saved.filter((op) => op && typeof op.id === 'string' && Date.now() - op.at < OUTBOX_MAX_AGE_MS)
      return new Map(fresh.map((op) => [op.id, op]))
    } catch {
      return new Map()
    }
  }

  function saveOutbox() {
    try {
      if (outbox.size) localStorage.setItem(OUTBOX_KEY, JSON.stringify([...outbox.values()]))
      else localStorage.removeItem(OUTBOX_KEY)
    } catch {
      /* storage unavailable: it still retries while the app runs */
    }
  }

  async function send(op: OutboxOp) {
    const table = requireSupabase().from('room_set_logs')
    const { error } = op.kind === 'upsert' ? await table.upsert(op.row) : await table.delete().eq('id', op.id)
    if (error) throw error
  }

  /** Sends one op. Done or refused by the server, it leaves the outbox; a network failure keeps it. */
  async function deliver(op: OutboxOp) {
    try {
      await send(op)
    } catch (error) {
      // No code means it never reached the server (offline): try again later. With
      // a code the server answered no (room over, not a member): retrying can't help.
      if (!(error as { code?: string } | null)?.code) throw error
    }
    if (outbox.get(op.id) === op) {
      outbox.delete(op.id)
      saveOutbox()
    }
  }

  function flushOutbox() {
    clearTimeout(retryTimer)
    retryTimer = undefined
    const ops = [...outbox.values()]
    if (!ops.length) return
    void Promise.allSettled(ops.map(deliver)).then((results) => {
      if (results.some((r) => r.status === 'rejected')) scheduleRetry()
    })
  }

  function scheduleRetry() {
    clearTimeout(retryTimer)
    if (outbox.size) retryTimer = setTimeout(flushOutbox, RETRY_MS)
  }

  function enqueue(op: OutboxOp) {
    outbox.set(op.id, op)
    saveOutbox()
    deliver(op).catch(scheduleRetry)
  }

  // Writes left over from a previous run of the app go out shortly after start.
  scheduleRetry()

  function pushSet(roomId: string, exerciseName: string, set: SessionSetDraft) {
    const uid = myId.value
    if (!uid) return
    const row = {
      id: set.id,
      room_id: roomId,
      user_id: uid,
      exercise_name: exerciseName.slice(0, EXERCISE_NAME_MAX),
      set_type: set.type,
      weight: set.weight ?? 0,
      reps: set.reps ?? 0,
    }
    if (room.value?.id === roomId) {
      const existing = setLogs.value.find((l) => l.id === set.id)
      upsertLocalLog({ ...row, completed_at: existing?.completed_at ?? new Date().toISOString() })
    }
    enqueue({ kind: 'upsert', id: set.id, row, at: Date.now() })
  }

  function deleteSet(roomId: string, setId: string) {
    if (room.value?.id === roomId) removeLocalLog(setId)
    enqueue({ kind: 'delete', id: setId, roomId, at: Date.now() })
  }

  activeSession.$onAction(({ name, args, after }) => {
    const roomId = activeSession.session?.roomId
    if (!roomId || !myId.value) return

    // The host's reorder becomes the room's; a guest's is undone (the UI doesn't offer one).
    if (name === 'reorderExercises') {
      after(() => (isHost.value ? publishOrder(roomId) : followOrder(false)))
      return
    }

    // The host's added exercise is everyone's: it takes the routine's next slot.
    // A guest's stays theirs alone.
    if (name === 'addExercise') {
      after(() => {
        const exercises = activeSession.session?.draft.exercises ?? []
        const exercise = exercises[exercises.length - 1]
        if (!isHost.value || !exercise || room.value?.id !== roomId) return
        if (addedExercises.value.length >= ADDED_EXERCISES_MAX) return
        exercise.slot = baseRoutine.value.length + addedExercises.value.length
        publishOrder(roomId, { added: exercise.name.slice(0, EXERCISE_NAME_MAX) })
      })
      return
    }

    if (!SET_ACTIONS.has(name)) return
    const exercises = activeSession.session?.draft.exercises ?? []

    // Either way the sets logged under that exercise are gone from the workout.
    if (name === 'removeExercise' || name === 'replaceExercise') {
      const target = exercises[args[0] as number]
      // A change the session refuses (a guest's, of a routine exercise) changes nothing here either.
      if (!activeSession.canEditExercise(args[0] as number)) return
      const doneIds = (target?.loggedSets ?? []).filter((s) => s.completed).map((s) => s.id)
      const slot = target?.slot
      after(() => {
        // Also refused: a removal of an exercise that turned out not to be there.
        if (name === 'removeExercise' && target && activeSession.session?.draft.exercises.includes(target)) return
        doneIds.forEach((id) => deleteSet(roomId, id))
        if (slot === undefined || !isHost.value) return
        // The host's removal or swap of a routine exercise is everyone's.
        if (name === 'removeExercise') publishOrder(roomId, { removedSlot: slot })
        else publishOrder(roomId, { swap: { slot, name: String(args[1]).slice(0, EXERCISE_NAME_MAX) } })
      })
      return
    }

    const exercise = exercises[args[0] as number]
    const setId = args[1] as string
    if (!exercise) return
    after(() => {
      const set = exercise.loggedSets.find((s) => s.id === setId)
      if (set?.completed) {
        pushSet(roomId, exercise.name, set)
        checkLiveRecord(roomId, exercise.name, set)
      } else if (name === 'uncompleteSet' || name === 'removeSet') deleteSet(roomId, setId)
    })
  })

  return {
    room,
    members,
    setLogs,
    onlineIds,
    currentRoomId,
    openRoomId,
    isHost,
    successor,
    startExercise,
    routineExercises,
    order,
    orderVersion,
    removedSlots,
    addedExercises,
    focusSlot,
    progress,
    team,
    lastIn,
    muted,
    events,
    sendReaction,
    open,
    create,
    join,
    start,
    end,
    finishMine,
    leave,
    reset,
    checkHost,
  }
})
