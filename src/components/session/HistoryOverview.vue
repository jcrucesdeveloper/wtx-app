<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { ChevronRight, Smartphone } from '@lucide/vue'
import TrainingCalendar from '@/components/session/TrainingCalendar.vue'
import YearGrid from '@/components/history/YearGrid.vue'
import MonthCard from '@/components/history/MonthCard.vue'
import ExerciseList from '@/components/history/ExerciseList.vue'
import { useAuthStore } from '@/stores/auth'
import { useRoutinesStore } from '@/stores/routines'
import { useSessionsStore } from '@/stores/sessions'
import { isSupabaseConfigured } from '@/services/supabase'
import { formatNumber, formatTimeOfDay } from '@/lib/format'
import { toDateStr } from '@/lib/sessionStats'
import { compareSessions } from '@/lib/sessionComparisons'
import { monthSummary, recordsBySession } from '@/lib/historyStats'
import type { HistoryItem } from '@/lib/exerciseStats'

/**
 * The History tab:
 *   1. The calendar, each trained day in its routine section's colour and
 *      each week's count at the side, or the last year as a grid. Tapping a
 *      day opens its workout right underneath.
 *   2. The month in four numbers, with more behind "See more".
 *   3. Workouts (by month, the recent few until "show all") or Exercises
 *      (every lift with its trend, each opening its own screen).
 * Never a broken streak or a red day: an empty day or week is just empty.
 */
const { t, locale } = useI18n()
const sessions = useSessionsStore()
const routines = useRoutinesStore()
const auth = useAuthStore()

const items = computed(() =>
  sessions.list.flatMap((stored) => {
    const result = sessions.parsed(stored.id)
    return result?.ok ? [{ stored, session: result.session }] : []
  }),
)
const historyItems = computed<HistoryItem[]>(() =>
  items.value.map(({ stored, session }) => ({ id: stored.id, session, addedAt: stored.addedAt })),
)

const dates = computed(() => items.value.map((item) => item.session.date))

function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1)
}

const sectionOf = (routineId: string | undefined) => (routineId ? routines.sectionOf(routineId) : undefined)

/** Each day's workouts as colours: the routine's section, or '' for the accent. */
const colors = computed(() => {
  const out: Record<string, string[]> = {}
  // Oldest first, so a day's colours follow the order it was trained in.
  for (const { stored, session } of [...items.value].reverse()) {
    ;(out[session.date] ??= []).push(sectionOf(stored.routineId)?.color ?? '')
  }
  return out
})

// ----- 1. calendar -----
const mode = ref<'month' | 'year'>('month')
const now = new Date()
const view = ref({ year: now.getFullYear(), month: now.getMonth() })
const selectedDate = ref<string | null>(null)

function openDay(date: string) {
  const d = parseDate(date)
  view.value = { year: d.getFullYear(), month: d.getMonth() }
  mode.value = 'month'
  selectedDate.value = date
}

const monthPrefix = computed(() => `${view.value.year}-${String(view.value.month + 1).padStart(2, '0')}-`)
const isCurrentMonth = computed(() => view.value.year === now.getFullYear() && view.value.month === now.getMonth())

/** The sections trained this month, for the colour key. Shown only when there's a section to name. */
const legend = computed(() => {
  const seen = new Map<string, { name: string; color: string }>()
  let other = false
  for (const { stored, session } of items.value) {
    if (!session.date.startsWith(monthPrefix.value)) continue
    const section = sectionOf(stored.routineId)
    if (section) seen.set(section.id, { name: section.name, color: section.color })
    else other = true
  }
  if (!seen.size) return []
  return [...seen.values(), ...(other ? [{ name: t('history.noSection'), color: '' }] : [])]
})

const records = computed(() => recordsBySession(historyItems.value))

/** Volume change vs. the previous logged session of the same routine. */
const volumeDeltas = computed(() => {
  const deltas = new Map<string, { abs: number; pct: number | null }>()
  for (const [i, current] of items.value.entries()) {
    const routineId = current.stored.routineId
    if (!routineId) continue
    const previous = items.value.slice(i + 1).find((item) => item.stored.routineId === routineId)
    if (!previous) continue
    const comparison = compareSessions(current.session, previous.session)
    if (!comparison) continue
    const before = previous.session.totalVolume
    deltas.set(current.stored.id, {
      abs: comparison.volumeDelta,
      pct: before > 0 ? Math.round((comparison.volumeDelta / before) * 100) : null,
    })
  }
  return deltas
})

function facts(session: (typeof items.value)[number]['session']) {
  return [
    t('history.day.exercises', { count: session.exerciseCount }, session.exerciseCount),
    t('sessions.sets', { count: session.totalWorkingSets }),
    ...(session.totalVolume > 0 ? [`${formatNumber(session.totalVolume)} ${session.unit ?? ''}`.trim()] : []),
  ].join(' · ')
}

/** The tapped day's workouts, as cards under the calendar. */
const dayCards = computed(() => {
  if (!selectedDate.value) return []
  return items.value
    .filter((item) => item.session.date === selectedDate.value)
    .reverse()
    .map(({ stored, session }) => {
      const delta = volumeDeltas.value.get(stored.id)
      const recordCount = records.value.get(stored.id)?.length ?? 0
      return {
        id: stored.id,
        name: session.name,
        color: sectionOf(stored.routineId)?.color ?? '',
        time: formatTimeOfDay(stored.addedAt),
        facts: facts(session),
        records: recordCount ? t('history.day.records', { count: recordCount }, recordCount) : '',
        delta:
          delta?.pct != null && delta.pct !== 0
            ? t('history.day.vsLast', { change: `${delta.pct > 0 ? '+' : '−'}${Math.abs(delta.pct)}%`, name: session.name })
            : '',
      }
    })
})

const selectedDateLabel = computed(() =>
  selectedDate.value
    ? parseDate(selectedDate.value).toLocaleDateString(locale.value, { weekday: 'long', month: 'long', day: 'numeric' })
    : '',
)

// ----- 2. the month -----
const summary = computed(() => monthSummary(historyItems.value, view.value.year, view.value.month, records.value))

// ----- 3. workouts | exercises -----
const tab = ref<'workouts' | 'exercises'>('workouts')

/** Workouts shown before "show all". */
const RECENT = 8
const showAll = ref(false)
const hiddenCount = computed(() => (showAll.value ? 0 : Math.max(0, items.value.length - RECENT)))

const today = toDateStr(new Date())

const groups = computed(() => {
  const visible = showAll.value ? items.value : items.value.slice(0, RECENT)
  const rows = visible.map(({ stored, session }) => {
    const date = parseDate(session.date)
    const delta = volumeDeltas.value.get(stored.id)?.abs ?? 0
    return {
      id: stored.id,
      name: session.name,
      color: sectionOf(stored.routineId)?.color ?? '',
      monthKey: session.date.slice(0, 7),
      monthLabel: date.toLocaleDateString(locale.value, { month: 'long', year: 'numeric' }),
      when:
        (session.date === today
          ? t('history.today')
          : date.toLocaleDateString(locale.value, { weekday: 'short', month: 'short', day: 'numeric' })) +
        ` · ${formatTimeOfDay(stored.addedAt)}`,
      facts: [
        t('sessions.sets', { count: session.totalWorkingSets }),
        ...(session.totalVolume > 0 ? [`${formatNumber(session.totalVolume)} ${session.unit ?? ''}`.trim()] : []),
      ].join(' · '),
      delta: delta ? `${delta > 0 ? '↑' : '↓'} ${formatNumber(Math.abs(delta))}` : '',
      partial: !session.isComplete,
      // Only worth saying with an account: without one, every workout is on this device.
      deviceOnly: !!stored.localOnly && isSupabaseConfigured && auth.isLoggedIn,
    }
  })
  const byMonth = new Map<string, { label: string; rows: typeof rows }>()
  for (const row of rows) {
    const group = byMonth.get(row.monthKey) ?? { label: row.monthLabel, rows: [] }
    group.rows.push(row)
    byMonth.set(row.monthKey, group)
  }
  return [...byMonth.entries()].map(([key, group]) => ({ key, ...group }))
})
</script>

<template>
  <div class="history">
    <section class="top">
      <div class="switch" role="group" :aria-label="t('history.viewAria')">
        <button type="button" :aria-pressed="mode === 'month'" @click="mode = 'month'">{{ t('history.month.label') }}</button>
        <button type="button" :aria-pressed="mode === 'year'" @click="mode = 'year'">{{ t('history.year.label') }}</button>
      </div>

      <template v-if="mode === 'month'">
        <TrainingCalendar
          v-model:view="view"
          :dates="dates"
          :colors="colors"
          week-totals
          :selected="selectedDate"
          @select="selectedDate = $event"
        />

        <ul v-if="legend.length" class="legend" :aria-label="t('history.legendAria')">
          <li v-for="entry in legend" :key="entry.name">
            <i :style="{ background: entry.color || 'var(--color-accent)' }" />{{ entry.name }}
          </li>
        </ul>

        <div v-if="dayCards.length" class="day" :aria-label="selectedDateLabel">
          <RouterLink v-for="card in dayCards" :key="card.id" :to="`/sessions/${card.id}`" class="day__card">
            <i class="day__bar" :style="{ background: card.color || 'var(--color-accent)' }" />
            <span class="day__main">
              <span class="day__head">
                <span class="day__name">{{ card.name }}</span>
                <span class="day__time">{{ card.time }}</span>
              </span>
              <span class="day__facts">
                {{ card.facts }}<template v-if="card.records"> · <b class="day__records">{{ card.records }}</b></template>
              </span>
              <span v-if="card.delta" class="day__facts">{{ card.delta }}</span>
            </span>
            <ChevronRight :size="16" :stroke-width="2.25" class="day__chevron" aria-hidden="true" />
          </RouterLink>
        </div>
      </template>

      <YearGrid v-else :colors="colors" @select="openDay" />
    </section>

    <MonthCard
      v-if="mode === 'month' && summary.workouts > 0"
      :summary="summary"
      :year="view.year"
      :month="view.month"
      :current="isCurrentMonth"
    />

    <section>
      <div class="switch switch--wide" role="tablist">
        <button type="button" role="tab" :aria-selected="tab === 'workouts'" :aria-pressed="tab === 'workouts'" @click="tab = 'workouts'">
          {{ t('history.workouts') }}
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'exercises'" :aria-pressed="tab === 'exercises'" @click="tab = 'exercises'">
          {{ t('history.exercisesTab') }}
        </button>
      </div>

      <template v-if="tab === 'workouts'">
        <div v-for="group in groups" :key="group.key" class="month">
          <h3 class="month__label">{{ group.label }}</h3>
          <ul class="plain">
            <li v-for="row in group.rows" :key="row.id">
              <RouterLink :to="`/sessions/${row.id}`" class="row">
                <i class="row__bar" :style="{ background: row.color || 'var(--color-accent)' }" />
                <span class="row__main">
                  <span class="row__name">{{ row.name }}</span>
                  <span class="row__meta">
                    {{ row.when }}
                    <template v-if="row.partial"> · {{ t('sessions.partial') }}</template>
                    <span v-if="row.deviceOnly" class="row__device">
                      <Smartphone :size="11" :stroke-width="2.5" /> {{ t('sessions.deviceOnly') }}
                    </span>
                  </span>
                </span>
                <span class="row__side">
                  <span class="row__facts">{{ row.facts }}</span>
                  <span v-if="row.delta" class="row__delta">{{ row.delta }}</span>
                </span>
              </RouterLink>
            </li>
          </ul>
        </div>

        <button v-if="hiddenCount" type="button" class="more" @click="showAll = true">
          {{ t('history.showAllWorkouts', { count: items.length }) }}
        </button>
      </template>

      <ExerciseList v-else :items="historyItems" class="exercises" />
    </section>
  </div>
</template>

<style scoped>
/* Three text sizes, as on the other tabs: 28 (the one thing), 16, 13. */
.history {
  display: flex;
  flex-direction: column;
  gap: 28px;
  font-variant-numeric: tabular-nums;
}

.heading {
  margin-bottom: 8px;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-heading);
}

.plain {
  list-style: none;
  padding: 0;
}

/* Month | Year, Workouts | Exercises: the same small switch. */
.top {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.switch {
  align-self: flex-end;
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 12px;
  background: var(--color-background-soft);
}

.switch--wide {
  align-self: stretch;
}

.switch button {
  flex: 1;
  min-height: 34px;
  padding: 0 14px;
  border: none;
  border-radius: 9px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
  background: transparent;
  cursor: pointer;
}

.switch--wide button {
  min-height: 40px;
}

.switch button[aria-pressed='true'] {
  color: var(--color-heading);
  background: var(--color-background-mute);
}

.legend {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  padding: 0;
  margin: 0;
  font-size: 12px;
}

.legend li {
  display: flex;
  align-items: center;
  gap: 5px;
}

.legend i,
.row__bar,
.day__bar {
  flex-shrink: 0;
  display: block;
}

.legend i {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

/* The tapped day, right under the calendar. */
.day {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.day__card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 16px;
  color: inherit;
  background: var(--color-background-soft);
}

.day__bar,
.row__bar {
  width: 4px;
  align-self: stretch;
  border-radius: 2px;
}

.day__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.day__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.day__name {
  flex: 1;
  min-width: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-heading);
}

.day__time,
.day__facts {
  font-size: 13px;
}

.day__records {
  color: var(--color-accent);
}

.day__chevron {
  flex-shrink: 0;
}

.exercises {
  margin-top: 12px;
}

.month {
  margin-top: 20px;
}

.month__label {
  font-size: 13px;
  font-weight: 600;
  text-transform: capitalize;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 64px;
  padding: 10px 0;
  border-bottom: 1px solid var(--color-border);
  color: inherit;
}

.row__main,
.row__side {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.row__main {
  flex: 1;
}

.row__side {
  flex-shrink: 0;
  align-items: flex-end;
}

.row__name {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-heading);
}

.row__meta,
.row__facts {
  font-size: 13px;
}

.row__device {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 6px;
  white-space: nowrap;
}

.more {
  width: 100%;
  min-height: 44px;
  margin-top: 4px;
  border: none;
  border-radius: 14px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
  background: var(--color-background-soft);
  cursor: pointer;
}

.row__delta {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
}

</style>
