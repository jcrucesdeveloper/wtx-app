<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toDateStr } from '@/lib/sessionStats'
import { weekStartStr } from '@/lib/partners'

/**
 * One person's week, Monday to Sunday, as seven small squares: trained days
 * filled, today outlined, days still to come faint. An empty week is just
 * empty squares: no zero, no warning colour.
 */
const props = defineProps<{
  /** Days trained this week, local `YYYY-MM-DD`. */
  days: string[]
}>()

const { t } = useI18n()

const squares = computed(() => {
  const trained = new Set(props.days)
  const today = toDateStr(new Date())
  const [y, m, d] = weekStartStr().split('-').map(Number) as [number, number, number]
  return Array.from({ length: 7 }, (_, i) => {
    const date = toDateStr(new Date(y, m - 1, d + i))
    return { date, trained: trained.has(date), today: date === today, future: date > today }
  })
})

const count = computed(() => squares.value.filter((s) => s.trained).length)
</script>

<template>
  <span class="week" role="img" :aria-label="t('friends.daysTrained', { count }, count)">
    <i
      v-for="square in squares"
      :key="square.date"
      :class="{ on: square.trained, today: square.today, future: square.future }"
    />
  </span>
</template>

<style scoped>
.week {
  display: flex;
  gap: 3px;
  flex-shrink: 0;
}

.week i {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  background: var(--color-background-mute);
}

.week i.future {
  opacity: 0.5;
}

.week i.today {
  box-shadow: inset 0 0 0 1.5px var(--color-border-hover);
}

.week i.on {
  background: var(--color-accent);
  box-shadow: none;
  opacity: 1;
}
</style>
