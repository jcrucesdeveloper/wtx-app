<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft } from '@lucide/vue'
import AppPage from '@/components/AppPage.vue'
import { useHistoryItems } from '@/composables/useHistoryItems'
import { findCatalogEntryByName } from '@/lib/exercises/exerciseCatalog'
import {
  inMonth,
  monthSummary,
  recordsBySession,
  setsByGroup,
  setsPerWeek,
} from '@/lib/historyStats'

/**
 * A month's stats, from History's month card: the headline numbers, working
 * sets per muscle group (the catalog's tags; custom exercises count as
 * "Other"), and working sets per week over the last 12 weeks.
 */
const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const items = useHistoryItems()

const ym = computed(() => String(route.params.ym ?? ''))
const year = computed(() => Number(ym.value.slice(0, 4)))
const month = computed(() => Number(ym.value.slice(5, 7)) - 1)

const title = computed(() => {
  const name = new Date(year.value, month.value, 1).toLocaleDateString(locale.value, {
    month: 'long',
    year: 'numeric',
  })
  return name.charAt(0).toLocaleUpperCase(locale.value) + name.slice(1)
})

const summary = computed(() =>
  monthSummary(items.value, year.value, month.value, recordsBySession(items.value)),
)

const groups = computed(() =>
  setsByGroup(
    inMonth(items.value, year.value, month.value),
    (name) => findCatalogEntryByName(name)?.muscleGroup,
  ),
)
const groupMax = computed(() => Math.max(1, ...groups.value.map((g) => g.sets)))
const groupLabel = (g: string | null) =>
  g ? t(`wtx.muscleGroups.${g.toLowerCase()}`) : t('history.month.other')

/** The 12 weeks ending with the month shown (or this week, for the current month). */
const weeks = computed(() => {
  const now = new Date()
  const end = new Date(year.value, month.value + 1, 0)
  return setsPerWeek(items.value, 12, end < now ? end : now)
})
const weekMax = computed(() => Math.max(1, ...weeks.value.map((w) => w.sets)))
function weekLabel(monday: string) {
  const [y, m, d] = monday.split('-').map(Number)
  const date = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1)
  return date.getDate() <= 7
    ? date.toLocaleDateString(locale.value, { month: 'short' }).replace('.', '')
    : ''
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/sessions')
}
</script>

<template>
  <AppPage sub :title="title">
    <template #leading>
      <button
        type="button"
        class="icon-btn icon-btn--start"
        :aria-label="t('sessionDetail.backAria')"
        @click="goBack"
      >
        <ArrowLeft :size="22" :stroke-width="2.25" />
      </button>
    </template>

    <div class="month">
      <div class="stats">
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
      </div>

      <section>
        <h2 class="heading">{{ t('history.month.byGroup') }}</h2>
        <p v-if="!groups.length" class="quiet">{{ t('history.month.nothing') }}</p>
        <ul v-else class="bars">
          <li v-for="g in groups" :key="g.group ?? 'other'" class="bar">
            <span class="bar__label">{{ groupLabel(g.group) }}</span>
            <span class="bar__track"
              ><i :style="{ width: `${(g.sets / groupMax) * 100}%` }"
            /></span>
            <span class="bar__value">{{ g.sets }}</span>
          </li>
        </ul>
      </section>

      <section>
        <h2 class="heading">{{ t('history.month.perWeek') }}</h2>
        <div
          class="weeks"
          role="img"
          :aria-label="weeks.map((w) => `${w.monday}: ${w.sets}`).join(', ')"
        >
          <div v-for="(w, i) in weeks" :key="w.monday" class="week">
            <span class="week__count">{{ w.sets || '' }}</span>
            <span class="week__track">
              <i
                class="week__bar"
                :class="{ 'week__bar--last': i === weeks.length - 1, 'week__bar--empty': !w.sets }"
                :style="{ height: `${w.sets ? Math.max(6, (w.sets / weekMax) * 100) : 4}%` }"
              />
            </span>
            <span class="week__label">{{ weekLabel(w.monday) }}</span>
          </div>
        </div>
      </section>
    </div>
  </AppPage>
</template>

<style scoped>
.month {
  display: flex;
  flex-direction: column;
  gap: 24px;
  font-variant-numeric: tabular-nums;
}

.stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px;
  border-radius: 14px;
  background: var(--color-background-soft);
}

.stat__value {
  font-size: 24px;
  font-weight: 800;
  color: var(--color-heading);
}

.stat__label {
  font-size: 12px;
  line-height: 1.35;
}

.heading {
  margin-bottom: 10px;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-heading);
}

.quiet {
  font-size: 13px;
}

.bars {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bar {
  display: grid;
  grid-template-columns: 96px 1fr 32px;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.bar__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-heading);
}

.bar__track {
  height: 10px;
  border-radius: 5px;
  background: var(--color-background-mute);
  overflow: hidden;
}

.bar__track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-accent);
}

.bar__value {
  text-align: right;
  font-weight: 700;
}

.weeks {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 6px;
}

.week {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.week__count {
  height: 16px;
  font-size: 11px;
  font-weight: 700;
  color: var(--color-heading);
}

.week__track {
  display: flex;
  align-items: flex-end;
  width: 100%;
  height: 80px;
}

.week__bar {
  display: block;
  width: 100%;
  border-radius: 5px;
  background: var(--color-border-hover);
}

.week__bar--last:not(.week__bar--empty) {
  background: var(--color-accent);
}

.week__bar--empty {
  border-radius: 2px;
  background: var(--color-background-mute);
}

.week__label {
  height: 14px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  opacity: 0.7;
}
</style>
