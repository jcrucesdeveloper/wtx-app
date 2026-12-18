<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Search } from '@lucide/vue'
import SparkLine from '@/components/history/SparkLine.vue'
import { useExerciseName } from '@/composables/useExerciseName'
import { findCatalogEntryByName, normalizeSearchText } from '@/lib/exercises/exerciseCatalog'
import {
  exerciseSummaries,
  formatMetric,
  formatSet,
  mainMetric,
  type HistoryItem,
} from '@/lib/exerciseStats'

/**
 * Every exercise you've logged, to answer "am I getting stronger?" for each:
 * its latest best set, a trend line over the last sessions and the change.
 * Search and muscle chips narrow it; a tap opens the exercise.
 */
const props = defineProps<{ items: HistoryItem[] }>()

const { t, locale } = useI18n()
const { exerciseName } = useExerciseName()

type Sort = 'recent' | 'name' | 'count'
const sort = ref<Sort>('recent')
const query = ref('')
const group = ref<string | null>(null)

const rows = computed(() =>
  exerciseSummaries(props.items).map((row) => ({
    ...row,
    label: exerciseName(row.name),
    group: findCatalogEntryByName(row.name)?.muscleGroup ?? null,
  })),
)

/** Only the groups you've trained, in the catalog's order of first appearance. */
const groups = computed(() => [
  ...new Set(rows.value.map((r) => r.group).filter((g): g is NonNullable<typeof g> => !!g)),
])

const shown = computed(() => {
  const q = normalizeSearchText(query.value)
  const list = rows.value.filter(
    (r) =>
      (!group.value || r.group === group.value) &&
      (!q || normalizeSearchText(r.label).includes(q) || normalizeSearchText(r.name).includes(q)),
  )
  if (sort.value === 'name')
    return [...list].sort((a, b) => a.label.localeCompare(b.label, locale.value))
  if (sort.value === 'count') return [...list].sort((a, b) => b.count - a.count)
  return list
})

function when(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1).toLocaleDateString(locale.value, {
    month: 'short',
    day: 'numeric',
  })
}

function change(row: (typeof rows.value)[number]) {
  if (row.count < 2) return ''
  if (row.change === 0) return '='
  const text = formatMetric(mainMetric(row.kind), Math.abs(row.change), '')
  return `${row.change > 0 ? '+' : '−'}${text}`
}

const groupLabel = (g: string) => t(`wtx.muscleGroups.${g.toLowerCase()}`)
</script>

<template>
  <div class="exercises">
    <div class="tools">
      <label class="search">
        <Search :size="16" :stroke-width="2.25" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          :placeholder="t('history.exercises.search')"
          :aria-label="t('history.exercises.search')"
        />
      </label>
      <select v-model="sort" class="sort" :aria-label="t('history.exercises.sortAria')">
        <option value="recent">{{ t('history.exercises.sortRecent') }}</option>
        <option value="name">{{ t('history.exercises.sortName') }}</option>
        <option value="count">{{ t('history.exercises.sortCount') }}</option>
      </select>
    </div>

    <div
      v-if="groups.length > 1"
      class="chips"
      role="group"
      :aria-label="t('history.exercises.groupsAria')"
    >
      <button type="button" class="chip" :aria-pressed="group === null" @click="group = null">
        {{ t('history.exercises.all') }}
      </button>
      <button
        v-for="g in groups"
        :key="g"
        type="button"
        class="chip"
        :aria-pressed="group === g"
        @click="group = group === g ? null : g"
      >
        {{ groupLabel(g) }}
      </button>
    </div>

    <ul class="list">
      <li v-for="row in shown" :key="row.name">
        <RouterLink :to="{ name: 'exercise-history', query: { name: row.name } }" class="row">
          <span class="row__main">
            <span class="row__name">{{ row.label }}</span>
            <span class="row__meta"
              >{{ formatSet(row.last, row.kind, row.unit) }} · {{ when(row.lastDate) }}</span
            >
          </span>
          <SparkLine :values="row.trend" />
          <span
            v-if="change(row)"
            class="row__change"
            :class="{ 'row__change--up': row.change > 0 }"
          >
            {{ change(row) }}
          </span>
        </RouterLink>
      </li>
    </ul>
    <p v-if="!shown.length" class="none">{{ t('history.exercises.none') }}</p>
  </div>
</template>

<style scoped>
.exercises {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tools {
  display: flex;
  gap: 8px;
}

.search {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 12px;
  background: var(--color-background-soft);
}

.search input {
  flex: 1;
  min-width: 0;
  border: none;
  font: inherit;
  font-size: 15px;
  color: var(--color-heading);
  background: transparent;
  outline: none;
}

.sort {
  min-height: 44px;
  padding: 0 10px;
  border: none;
  border-radius: 12px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
  background: var(--color-background-soft);
}

.chips {
  display: flex;
  gap: 6px;
  margin: 0 -20px;
  padding: 0 20px;
  overflow-x: auto;
  scrollbar-width: none;
}

.chip {
  flex-shrink: 0;
  min-height: 34px;
  padding: 0 12px;
  border: none;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
  background: var(--color-background-soft);
  cursor: pointer;
}

.chip[aria-pressed='true'] {
  color: var(--color-background);
  background: var(--color-heading);
}

.list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 60px;
  padding: 8px 0;
  border-bottom: 1px solid var(--color-border);
  color: inherit;
}

.row__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.row__name {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-heading);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row__meta {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.row__change {
  flex-shrink: 0;
  min-width: 40px;
  padding: 2px 6px;
  border-radius: 8px;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: var(--color-background-mute);
}

.row__change--up {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 14%, transparent);
}

.none {
  font-size: 13px;
  padding: 12px 0;
}

/* Narrow phones: the trend line goes, the numbers stay. */
@media (max-width: 340px) {
  .row :deep(.spark) {
    display: none;
  }
}
</style>
