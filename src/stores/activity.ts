import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { requireSupabase } from '@/services/supabase'
import { useAuthStore } from '@/stores/auth'
import { useFeedStore } from '@/stores/feed'
import { usePartnersStore } from '@/stores/partners'
import { useExploreStore } from '@/stores/explore'
import {
  ACTIVITY_LIMIT,
  FIRST_SEEN_WINDOW_MS,
  countUnread,
  mergeActivity,
  workoutName,
  type ActivityItem,
} from '@/lib/activity'

/** When this account last opened its notifications here: per device, never synced. */
const seenKey = (uid: string) => `wtx:activitySeenAt:${uid}`

function readSeen(uid: string): number {
  try {
    const stored = Number(localStorage.getItem(seenKey(uid)))
    return stored > 0 ? stored : Date.now() - FIRST_SEEN_WINDOW_MS
  } catch {
    return Date.now() - FIRST_SEEN_WINDOW_MS
  }
}

/**
 * Notifications on Friends: who followed you, who gave your workouts kudos,
 * and partners in a group room right now (while it lasts), newest first. Read straight from the follow and kudos tables (RLS
 * lets you see edges you're part of and kudos on sessions you can see), so
 * there is nothing new to store server-side; "new" is anything after the
 * last time the list was opened on this device.
 */
export const useActivityStore = defineStore('activity', () => {
  const auth = useAuthStore()
  const feed = useFeedStore()
  const partners = usePartnersStore()
  const explore = useExploreStore()

  const items = ref<ActivityItem[]>([])
  const loading = ref(false)
  const loadedFor = ref<string | null>(null)
  const seenAt = ref(0)

  const unread = computed(() => (loadedFor.value ? countUnread(items.value, seenAt.value) : 0))

  async function load() {
    const uid = auth.user?.id
    if (!uid) return
    loading.value = true
    try {
      const supabase = requireSupabase()
      const [follows, kudos] = await Promise.all([
        supabase
          .from('follows')
          .select('follower_id, created_at, profiles!follows_follower_id_fkey(display_name)')
          .eq('followee_id', uid)
          .order('created_at', { ascending: false })
          .limit(ACTIVITY_LIMIT),
        supabase
          .from('session_kudos')
          .select(
            'session_id, user_id, created_at, profiles!session_kudos_user_id_fkey(display_name), sessions!inner(user_id, raw_text)',
          )
          .eq('sessions.user_id', uid)
          .neq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(ACTIVITY_LIMIT),
        // Partner rooms land in their own store (the Friends cards); the bell reads them from there.
        partners.loadRooms(),
        // Your routines on Explore: "8 people trained your Push Day", once a week at most.
        explore.loadMine(),
      ])
      if (follows.error) throw follows.error
      if (kudos.error) throw kudos.error
      const nameOf = (profiles: unknown) =>
        (profiles as { display_name: string } | null)?.display_name ?? '—'
      items.value = mergeActivity(
        (follows.data ?? []).map((row) => ({
          kind: 'follow' as const,
          userId: row.follower_id,
          name: nameOf(row.profiles),
          at: row.created_at,
        })),
        (kudos.data ?? []).map((row) => ({
          kind: 'kudos' as const,
          userId: row.user_id,
          name: nameOf(row.profiles),
          at: row.created_at,
          sessionId: row.session_id,
          workout: workoutName((row.sessions as { raw_text: string } | null)?.raw_text ?? ''),
        })),
        partners.rooms.map((room) => ({
          kind: 'room' as const,
          userId: room.partner_ids[0]!,
          name: room.partner_names[0] ?? '—',
          at: room.created_at,
          workout: room.routine_name,
        })),
        explore.mine
          .filter((m) => m.week_count > 0 && m.week_first_at)
          .map((m) => ({
            kind: 'trained' as const,
            userId: '',
            name: '',
            at: m.week_first_at!,
            workout: m.name,
            count: m.week_count,
            routineId: m.routine_id,
          })),
      ).filter((item) => !feed.isHidden(item.userId))
      if (loadedFor.value !== uid) seenAt.value = readSeen(uid)
      loadedFor.value = uid
    } catch {
      /* keep what was loaded before; the bell just won't update this time */
    } finally {
      loading.value = false
    }
  }

  /** The list was opened: everything in it is no longer new. */
  function markSeen() {
    const uid = auth.user?.id
    if (!uid) return
    seenAt.value = Date.now()
    try {
      localStorage.setItem(seenKey(uid), String(seenAt.value))
    } catch {
      /* storage unavailable — the count clears for this run only */
    }
  }

  return { items, loading, unread, seenAt, load, markSeen }
})
