import { describe, it, expect, beforeEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/lib/exercises/imageCache', () => ({ warmExerciseImages: () => Promise.resolve() }))
vi.mock('@/services/analytics', () => ({ track: () => {} }))

type Result = { data?: unknown; error: { message: string } | null }
const rpc = vi.fn<(fn: string, args?: unknown) => Promise<Result>>()

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ user: { id: 'me' }, isLoggedIn: true }),
}))
vi.mock('@/services/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: true,
  requireSupabase: () => ({ rpc }),
}))

import { SHARE_ASK_AT, useExploreStore } from '@/stores/explore'
import { useRoutinesStore } from '@/stores/routines'
import { useSessionsStore } from '@/stores/sessions'
import type { ExploreRoutineRow } from '@/lib/supabase/database.types'

const ROW: ExploreRoutineRow = {
  id: 'shared-1',
  author_id: 'ana',
  author_name: 'Ana',
  name: 'Back and biceps',
  raw_text: '# Back and biceps\nunit: kg\n\nBent Over Barbell Row | reps 3x8 | rest 1m\nBarbell Curl | reps 3x10 | rest 1m\n',
  created_at: '2026-12-20T10:00:00Z',
  trained_count: 12,
  by_followee: false,
}

const SESSION = (date: string) => `# Push - ${date}\nunit: kg\n\nBench Press | 1x5 | 60\n1 | 60 | 5\n`

function restart() {
  setActivePinia(createPinia())
  return useExploreStore()
}

describe('explore store', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('wtx:routines', '[]')
    localStorage.setItem('wtx:sessions', '[]')
    rpc.mockReset()
    rpc.mockResolvedValue({ data: [ROW], error: null })
    setActivePinia(createPinia())
  })

  it('loads the list and keeps it on the phone for offline', async () => {
    const store = useExploreStore()
    await store.load()
    expect(store.list.map((r) => r.authorName)).toEqual(['Ana'])
    await nextTick()

    rpc.mockResolvedValue({ data: null, error: { message: 'offline' } })
    const again = restart()
    await again.load()
    expect(again.offline).toBe(true)
    expect(again.list.map((r) => r.id)).toEqual(['shared-1'])
  })

  it('Train now adds a credited copy; Not for me removes it and never picks it again', async () => {
    const store = useExploreStore()
    await store.load()
    const copy = store.addCopy(store.getById('shared-1')!, ' (from @Ana)', true)
    expect(useRoutinesStore().getById(copy.id)?.filename).toBe('Back and biceps (from @Ana).wtt')
    expect(store.copyFor(copy.id)).toMatchObject({ sharedId: 'shared-1', authorName: 'Ana', pending: true })

    store.dismissCopy(copy.id)
    expect(useRoutinesStore().getById(copy.id)).toBeUndefined()
    expect(store.copyFor(copy.id)).toBeUndefined()
    expect(store.picks.some((p) => p.routineId === 'shared-1')).toBe(false)
    await nextTick()
    expect(JSON.parse(localStorage.getItem('wtx:explore:notForMe')!)).toEqual(['shared-1'])
  })

  it('Keep it makes the copy an ordinary routine and records the train', async () => {
    const store = useExploreStore()
    await store.load()
    const copy = store.addCopy(store.getById('shared-1')!, ' (from @Ana)', true)
    store.keep(copy.id)
    expect(store.copyFor(copy.id)?.pending).toBe(false)

    await store.recordTrain(copy.id)
    expect(rpc).toHaveBeenLastCalledWith('record_explore_train', { p_shared_routine_id: 'shared-1' })
  })

  it('asks to share your own routine on its 5th finish only, and never after No thanks', () => {
    const store = useExploreStore()
    const routine = useRoutinesStore().add('# Push\nunit: kg\n\nBench Press | reps 3x5 | 60\n', 'push.wtt')
    const sessions = useSessionsStore()
    for (let i = 1; i < SHARE_ASK_AT; i++) sessions.add(SESSION(`2026-12-0${i}`), routine.id)
    expect(store.shouldAskToShare(routine.id)).toBe(false)

    sessions.add(SESSION('2026-12-09'), routine.id)
    expect(store.shouldAskToShare(routine.id)).toBe(true)

    store.declineShareAsk(routine.id)
    expect(store.shouldAskToShare(routine.id)).toBe(false)
  })
})
