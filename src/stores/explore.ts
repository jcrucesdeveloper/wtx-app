import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { requireSupabase } from '@/services/supabase'
import { useAuthStore } from '@/stores/auth'
import { useRoutinesStore, type StoredRoutine } from '@/stores/routines'
import { useSessionsStore } from '@/stores/sessions'
import { draftFromTemplate, serializeTemplate } from '@/lib/serializeRoutine'
import { copiedRoutineFilename, copiedRoutineName } from '@/lib/copyRoutine'
import { parseTemplateText } from '@/lib/parseRoutine'
import { toDateStr } from '@/lib/sessionStats'
import {
  pickRoutines,
  trainingProfile,
  type ExploreRoutine,
  type Pick,
  type StartEquipment,
  type StartFocus,
} from '@/lib/explore'
import type { WorkoutSession } from '@/lib/wtx'
import type { ExploreRoutineRow, MySharedRoutineRow } from '@/lib/supabase/database.types'

/**
 * What Explore keeps on this phone, never synced: what you marked "Not for
 * me", which of your routines came from Explore, the last list and picks (so
 * they stay put through the day and show offline), the new-user answers and
 * the routines you said "No thanks" to sharing.
 */
const KEYS = {
  notForMe: 'wtx:explore:notForMe',
  copies: 'wtx:explore:copies',
  cache: 'wtx:explore:cache',
  start: 'wtx:explore:start',
  noShareAsk: 'wtx:explore:noShareAsk',
} as const

/** One of your routines that came from Explore. */
export interface ExploreCopy {
  sharedId: string
  name: string
  authorName: string
  /** Started with "Train now" and not yet kept: asked about when the workout ends. */
  pending: boolean
}

interface Cache {
  routines: ExploreRoutine[]
  /** Picks stay put until a workout is finished or the day changes. */
  picksKey: string
  picks: Pick[]
}

/** "Share this routine?" is asked once, on this finish. */
export const SHARE_ASK_AT = 5

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage unavailable: kept for this run only */
  }
}

export function fromRow(row: ExploreRoutineRow): ExploreRoutine {
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_id ? (row.author_name ?? '—') : 'WTX',
    name: row.name,
    rawText: row.raw_text,
    createdAt: row.created_at,
    trainedCount: row.trained_count,
    byFollowee: row.by_followee,
  }
}

export const useExploreStore = defineStore('explore', () => {
  const auth = useAuthStore()
  const routines = useRoutinesStore()
  const sessions = useSessionsStore()

  const cache = ref<Cache>(read(KEYS.cache, { routines: [], picksKey: '', picks: [] }))
  const notForMe = ref<string[]>(read(KEYS.notForMe, []))
  const copies = ref<Record<string, ExploreCopy>>(read(KEYS.copies, {}))
  const start = ref<{ focus: StartFocus | null; equipment: StartEquipment | null }>(
    read(KEYS.start, { focus: null, equipment: null }),
  )
  const noShareAsk = ref<string[]>(read(KEYS.noShareAsk, []))
  const mine = ref<MySharedRoutineRow[]>([])

  watch(cache, (v) => write(KEYS.cache, v), { deep: true })
  watch(notForMe, (v) => write(KEYS.notForMe, v))
  watch(copies, (v) => write(KEYS.copies, v), { deep: true })
  watch(start, (v) => write(KEYS.start, v), { deep: true })
  watch(noShareAsk, (v) => write(KEYS.noShareAsk, v))

  const list = computed(() => cache.value.routines)
  const loading = ref(false)
  /** The last load failed: what's shown is from the phone. */
  const offline = ref(false)
  const loaded = ref(false)

  async function load() {
    if (!auth.user || loading.value) return
    loading.value = true
    try {
      const { data, error } = await requireSupabase().rpc('get_explore_routines')
      if (error) throw error
      cache.value = { ...cache.value, routines: (data ?? []).map(fromRow) }
      offline.value = false
      loaded.value = true
    } catch {
      offline.value = true
    } finally {
      loading.value = false
    }
  }

  function getById(id: string): ExploreRoutine | undefined {
    return list.value.find((r) => r.id === id)
  }

  /** Your log, parsed. */
  const log = computed<WorkoutSession[]>(() =>
    sessions.list.flatMap((s) => {
      const r = sessions.parsed(s.id)
      return r?.ok ? [r.session] : []
    }),
  )

  const profile = computed(() => trainingProfile(log.value, toDateStr(new Date())))

  /** Never picked: marked "Not for me", or already one of your routines. */
  const excluded = computed(
    () => new Set([...notForMe.value, ...Object.values(copies.value).map((c) => c.sharedId)]),
  )

  /** "Fits you today", worked out again only after a workout or when the day changes. */
  const picks = computed<Pick[]>(() => {
    const key = `${toDateStr(new Date())}:${sessions.list.length}`
    const known = new Set(list.value.map((r) => r.id))
    if (cache.value.picksKey === key) {
      return cache.value.picks.filter(
        (p) => known.has(p.routineId) && !notForMe.value.includes(p.routineId),
      )
    }
    if (!list.value.length) return []
    return pickRoutines(list.value, profile.value, { excluded: excluded.value })
  })

  // Keeps the day's picks so they stay put, and for offline.
  watch(
    picks,
    (value) => {
      const key = `${toDateStr(new Date())}:${sessions.list.length}`
      if (list.value.length && cache.value.picksKey !== key) {
        cache.value = { ...cache.value, picksKey: key, picks: value }
      }
    },
    { immediate: true },
  )

  // ===== Saving and training =====

  /** Adds a credited copy to your routines. Throws when the library is full or it doesn't parse. */
  function addCopy(routine: ExploreRoutine, suffix: string, pending: boolean): StoredRoutine {
    const parsed = parseTemplateText(routine.rawText)
    if (!parsed.ok) throw new Error(parsed.error)
    const draft = draftFromTemplate(parsed.template)
    const name = copiedRoutineName(draft.name, suffix)
    const stored = routines.add(serializeTemplate({ ...draft, name }), copiedRoutineFilename(name))
    copies.value = {
      ...copies.value,
      [stored.id]: {
        sharedId: routine.id,
        name: routine.name,
        authorName: routine.authorName,
        pending,
      },
    }
    return stored
  }

  /** Your routine that is a copy of this shared one, if you have it. */
  function copyOf(sharedId: string): StoredRoutine | undefined {
    const id = Object.keys(copies.value).find((k) => copies.value[k]!.sharedId === sharedId)
    return id ? routines.getById(id) : undefined
  }

  function copyFor(routineId: string | undefined): ExploreCopy | undefined {
    return routineId ? copies.value[routineId] : undefined
  }

  /** "Keep it" at the end of a workout: an ordinary routine from now on. */
  function keep(routineId: string) {
    const copy = copies.value[routineId]
    if (copy) copies.value = { ...copies.value, [routineId]: { ...copy, pending: false } }
  }

  /** Never pick this shared routine again. */
  function markNotForMe(sharedId: string) {
    if (!notForMe.value.includes(sharedId)) notForMe.value = [...notForMe.value, sharedId]
  }

  /** "Not for me" at the end of a workout: the copy goes (the workout stays), and so does the pick. */
  function dismissCopy(routineId: string) {
    const copy = copies.value[routineId]
    if (!copy) return
    markNotForMe(copy.sharedId)
    const rest = { ...copies.value }
    delete rest[routineId]
    copies.value = rest
    routines.remove(routineId)
  }

  /** Counts you as someone who trained it, on the server. Best effort. */
  async function recordTrain(routineId: string | undefined) {
    const copy = copyFor(routineId)
    if (!copy || !auth.user) return
    try {
      await requireSupabase().rpc('record_explore_train', { p_shared_routine_id: copy.sharedId })
    } catch {
      /* the count is only a count */
    }
  }

  function setStart(answer: { focus?: StartFocus; equipment?: StartEquipment }) {
    start.value = { ...start.value, ...answer }
  }

  // ===== Sharing your own =====

  async function loadMine() {
    if (!auth.user) return
    try {
      const { data, error } = await requireSupabase().rpc('get_my_shared_routines')
      if (error) throw error
      mine.value = data ?? []
    } catch {
      /* keep what was loaded */
    }
  }

  function sharedRow(routineId: string): MySharedRoutineRow | undefined {
    return mine.value.find((m) => m.routine_id === routineId)
  }

  /** Shares a routine to Explore, or updates its shared copy. */
  async function share(routine: StoredRoutine) {
    const parsed = parseTemplateText(routine.rawText)
    const name = parsed.ok ? parsed.template.name : routine.filename.replace(/\.wtt$/, '')
    const { error } = await requireSupabase().rpc('share_routine', {
      p_routine_id: routine.id,
      p_name: name,
      p_raw_text: routine.rawText,
    })
    if (error) throw error
    await loadMine()
  }

  async function stopSharing(routineId: string) {
    const { error } = await requireSupabase().rpc('stop_sharing_routine', {
      p_routine_id: routineId,
    })
    if (error) throw error
    mine.value = mine.value.filter((m) => m.routine_id !== routineId)
  }

  /**
   * Whether to ask "Share this routine?" after a workout from this routine:
   * signed in, yours (not from Explore), not shared, not declined, and this
   * was its 5th finish.
   */
  function shouldAskToShare(routineId: string | undefined): boolean {
    if (!routineId || !auth.user || copies.value[routineId] || noShareAsk.value.includes(routineId))
      return false
    if (sharedRow(routineId) || !routines.getById(routineId)) return false
    return sessions.list.filter((s) => s.routineId === routineId).length === SHARE_ASK_AT
  }

  function declineShareAsk(routineId: string) {
    if (!noShareAsk.value.includes(routineId)) noShareAsk.value = [...noShareAsk.value, routineId]
  }

  // Signing out or into another account starts the server parts over.
  watch(
    () => auth.user?.id,
    () => {
      mine.value = []
      loaded.value = false
    },
  )

  return {
    list,
    loading,
    loaded,
    offline,
    load,
    getById,
    log,
    profile,
    picks,
    start,
    setStart,
    copies,
    addCopy,
    copyOf,
    copyFor,
    keep,
    markNotForMe,
    dismissCopy,
    recordTrain,
    mine,
    loadMine,
    sharedRow,
    share,
    stopSharing,
    shouldAskToShare,
    declineShareAsk,
  }
})
