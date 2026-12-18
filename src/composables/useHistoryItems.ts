import { computed } from 'vue'
import { useSessionsStore } from '@/stores/sessions'
import type { HistoryItem } from '@/lib/exerciseStats'

/** Every logged session that parses, newest first, as History reads them. */
export function useHistoryItems() {
  const sessions = useSessionsStore()
  return computed<HistoryItem[]>(() =>
    sessions.list.flatMap((stored) => {
      const result = sessions.parsed(stored.id)
      return result?.ok ? [{ id: stored.id, session: result.session, addedAt: stored.addedAt }] : []
    }),
  )
}
