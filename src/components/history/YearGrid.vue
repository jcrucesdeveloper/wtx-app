<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toDateStr } from '@/lib/sessionStats'

/**
 * The last year at a glance: one column per week (Monday on top), one
 * square per day in its workout's colour. Tapping a trained day opens its
 * month with that day selected.
 */
const props = defineProps<{
  /** Each day's workouts as colours, `''` for the accent (as TrainingCalendar). */
  colors: Record<string, string[]>
}>()

const emit = defineEmits<{ select: [date: string] }>()

const { t, locale } = useI18n()

const WEEKS = 53

const weeks = computed(() => {
  const today = new Date()
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - (WEEKS - 1) * 7)
  const todayStr = toDateStr(today)
  const month = new Intl.DateTimeFormat(locale.value, { month: 'short' })
  return Array.from({ length: WEEKS }, (_, w) => {
    const days = Array.from({ length: 7 }, (_, d) => {
      const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + w * 7 + d)
      const str = toDateStr(date)
      const list = props.colors[str] ?? []
      return { date: str, color: list[0], future: str > todayStr }
    })
    const first = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + w * 7)
    // A month name over the first week that starts in it.
    const label = first.getDate() <= 7 ? month.format(first).replace('.', '') : ''
    return { key: days[0]!.date, days, label }
  })
})

const total = computed(() =>
  weeks.value.reduce(
    (sum, w) => sum + w.days.reduce((n, d) => n + (props.colors[d.date]?.length ?? 0), 0),
    0,
  ),
)
const trainedWeeks = computed(
  () => weeks.value.filter((w) => w.days.some((d) => d.color !== undefined)).length,
)

function dayLabel(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1).toLocaleDateString(locale.value, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}
</script>

<template>
  <section class="year">
    <div class="year__scroll">
      <div class="year__months" aria-hidden="true">
        <span v-for="week in weeks" :key="week.key">{{ week.label }}</span>
      </div>
      <div class="year__grid">
        <div v-for="week in weeks" :key="week.key" class="year__week">
          <template v-for="day in week.days" :key="day.date">
            <button
              v-if="day.color !== undefined"
              type="button"
              class="year__day"
              :style="{ background: day.color || 'var(--color-accent)' }"
              :aria-label="dayLabel(day.date)"
              @click="emit('select', day.date)"
            />
            <span
              v-else
              class="year__day year__day--off"
              :class="{ 'year__day--future': day.future }"
            />
          </template>
        </div>
      </div>
    </div>
    <p class="year__sum">
      {{ t('history.year.summary', { count: total, weeks: trainedWeeks, of: WEEKS }, total) }}
    </p>
  </section>
</template>

<style scoped>
.year {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* Newest week at the right edge, where the eye lands; older weeks scroll in from the left. */
.year__scroll {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
  direction: rtl;
}

.year__months,
.year__grid {
  display: grid;
  grid-template-columns: repeat(53, 12px);
  gap: 3px;
  direction: ltr;
  width: max-content;
}

.year__months span {
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
  opacity: 0.6;
}

.year__week {
  display: grid;
  grid-template-rows: repeat(7, 12px);
  gap: 3px;
}

.year__day {
  width: 12px;
  height: 12px;
  padding: 0;
  border: none;
  border-radius: 3px;
  cursor: pointer;
}

.year__day--off {
  background: var(--color-background-mute);
  cursor: default;
}

.year__day--future {
  opacity: 0.35;
}

.year__sum {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
</style>
