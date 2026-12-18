import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { requireSupabase } from '@/services/supabase'
import { useAuthStore } from '@/stores/auth'
import { useFeedStore, type FeedPost } from '@/stores/feed'
import type { PartnerRoomRow } from '@/lib/supabase/database.types'

/** How far back the partner list looks for each person's last shared workout. */
const RECENT_DAYS = 28

/** Pinned partners: a view preference of this device, per account, never synced. */
const favoritesKey = (uid: string) => `wtx:favoritePartners:${uid}`

function readFavorites(uid: string | null): string[] {
  if (!uid) return []
  try {
    const parsed = JSON.parse(localStorage.getItem(favoritesKey(uid)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

/**
 * Your training partners on Friends: the rooms they're working out in right
 * now (get_partner_rooms: mutual follows only, never private rooms), what
 * they shared lately for the week squares, and who you pinned.
 */
export const usePartnersStore = defineStore('partners', () => {
  const auth = useAuthStore()
  const feed = useFeedStore()

  const rooms = ref<PartnerRoomRow[]>([])
  const recent = ref<FeedPost[]>([])
  const weekLoading = ref(false)

  const favorites = ref<string[]>([])
  watch(
    () => auth.user?.id ?? null,
    (uid) => (favorites.value = readFavorites(uid)),
    { immediate: true },
  )
  const favoriteSet = computed(() => new Set(favorites.value))

  function isFavorite(id: string) {
    return favoriteSet.value.has(id)
  }

  function toggleFavorite(id: string) {
    const uid = auth.user?.id
    if (!uid) return
    favorites.value = isFavorite(id)
      ? favorites.value.filter((f) => f !== id)
      : [...favorites.value, id]
    try {
      localStorage.setItem(favoritesKey(uid), JSON.stringify(favorites.value))
    } catch {
      /* storage unavailable — pinned for this run only */
    }
  }

  // One request at a time: Friends and the bell both ask when the tab opens.
  let roomsInFlight: Promise<void> | null = null

  /** Refreshes the partner rooms; a failed request keeps the last ones. */
  function loadRooms(): Promise<void> {
    if (!auth.user) return Promise.resolve()
    roomsInFlight ??= (async () => {
      try {
        const { data, error } = await requireSupabase().rpc('get_partner_rooms')
        if (error) throw error
        rooms.value = (data ?? []).filter((room) =>
          room.partner_ids.some((id) => !feed.isHidden(id)),
        )
      } catch {
        /* keep the cards we had; the next refresh tries again */
      } finally {
        roomsInFlight = null
      }
    })()
    return roomsInFlight
  }

  /** Loads the last few weeks of what the people you follow shared. Needs `feed.following` loaded. */
  async function loadWeek() {
    const ids = feed.following.map((person) => person.id)
    if (!auth.user || !ids.length) {
      recent.value = []
      return
    }
    weekLoading.value = true
    try {
      const since = new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000).toISOString()
      recent.value = await feed.fetchRecent(ids, since)
    } catch {
      /* keep what was loaded; the squares just don't refresh this time */
    } finally {
      weekLoading.value = false
    }
  }

  return {
    rooms,
    recent,
    weekLoading,
    favoriteSet,
    isFavorite,
    toggleFavorite,
    loadRooms,
    loadWeek,
  }
})
