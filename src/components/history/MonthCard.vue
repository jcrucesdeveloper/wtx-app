<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { ChevronRight } from '@lucide/vue'
import { useExerciseName } from '@/composables/useExerciseName'
import type { MonthSummary } from '@/lib/historyStats'

/**
 * The month on screen in four numbers, each with what makes it mean
 * something: workouts with weeks trained, working sets, records by name,
 * and volume against the month before. "See more" opens the month's stats.
 */
const props = defineProps<{
  summary: MonthSummary
  year: number
  /** 0-based. */
  month: number
  current: boolean
}>()

const { t, locale } = useI18n()
const { exerciseName } = useExerciseName()

const title = computed(() => {
  const name = new Date(props.year, props.month, 1).toLocaleDateString(locale.value, {
    month: 'long',
  })
  const cap = name.charAt(0).toLocaleUpperCase(locale.value) + name.slice(1)
  return props.current ? t('history.month.soFar', { month: cap }) : cap
})

const ym = computed(() => `${props.year}-${String(props.month + 1).padStart(2, '0')}`)

const recordNames = computed(() => {
  const names = props.summary.records.map(exerciseName)
  return names.length > 2
    ? `${names.slice(0, 2).join(', ')} +${names.length - 2}`
    : names.join(', ')
})
</script>

<template>
  <section class="card">
    <div class="card__head">
      <h2 class="card__title">{{ title }}</h2>
      <RouterLink :to="{ name: 'month-stats', params: { ym } }" class="card__more">
        {{ t('history.month.seeMore') }} <ChevronRight :size="14" :stroke-width="2.5" />
      </RouterLink>
    </div>
    <div class="card__grid">
      <div class="stat">
        <span class="stat__value">{{ summary.workouts }}</span>
        <span class="stat__label">
          {{ t('history.month.workouts', { count: summary.workouts }, summary.workouts) }} ·
          {{ t('history.month.weeks', { count: summary.weeksTrained, of: summary.weeksSoFar }) }}
        </span>
      </div>
      <div class="stat">
        <span class="stat__value">{{ summary.sets }}</span>
        <span class="stat__label">{{
          t('history.month.sets', { count: summary.sets }, summary.sets)
        }}</span>
      </div>
      <div class="stat">
        <span class="stat__value" :class="{ 'stat__value--accent': summary.records.length }">{{
          summary.records.length
        }}</span>
        <span class="stat__label">
          {{ t('history.month.records', { count: summary.records.length }, summary.records.length)
          }}<template v-if="recordNames"> · {{ recordNames }}</template>
        </span>
      </div>
      <div class="stat">
        <span class="stat__value">
          {{
            summary.volumeChange === null
              ? '—'
              : `${summary.volumeChange > 0 ? '+' : ''}${summary.volumeChange}%`
          }}
        </span>
        <span class="stat__label">{{ t('history.month.volume') }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 18px;
  background: var(--color-background-soft);
  font-variant-numeric: tabular-nums;
}

.card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.card__title {
  font-size: 16px;
  font-weight: 700;
  color: var(--color-heading);
}

.card__more {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 36px;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
}

.card__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px;
  border-radius: 12px;
  background: var(--color-background);
}

.stat__value {
  font-size: 20px;
  font-weight: 800;
  color: var(--color-heading);
}

.stat__value--accent {
  color: var(--color-accent);
}

.stat__label {
  font-size: 12px;
  line-height: 1.35;
}
</style>
