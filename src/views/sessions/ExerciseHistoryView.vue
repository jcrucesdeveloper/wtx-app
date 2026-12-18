<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ArrowLeft } from '@lucide/vue'
import AppPage from '@/components/AppPage.vue'
import LineChart from '@/components/history/LineChart.vue'
import { useExerciseName } from '@/composables/useExerciseName'
import { useHistoryItems } from '@/composables/useHistoryItems'
import {
  METRICS,
  RANGES,
  exerciseDetail,
  formatMetric,
  formatSet,
  inRange,
  mainMetric,
  type ChartRange,
  type ExerciseMetric,
} from '@/lib/exerciseStats'

/**
 * One exercise, from History's Exercises list: am I getting stronger at
 * this? The headline answers it (the main measure now, and its change over
 * the range), the chart shows the path with records marked, then the
 * numbers: best set, heaviest, sessions, the heaviest weight for 1 to 10+
 * reps, and every session with its best set picked out.
 */
const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const { exerciseName } = useExerciseName()
const items = useHistoryItems()

const name = computed(() => (typeof route.query.name === 'string' ? route.query.name : ''))
const detail = computed(() => (name.value ? exerciseDetail(items.value, name.value) : null))
const title = computed(() =>
  detail.value ? exerciseName(detail.value.name) : t('history.exercise.notFound'),
)

const metric = ref<ExerciseMetric | null>(null)
const activeMetric = computed<ExerciseMetric>(() =>
  detail.value && metric.value && METRICS[detail.value.kind].includes(metric.value)
    ? metric.value
    : mainMetric(detail.value?.kind ?? 'weight'),
)

/** Three months unless that leaves fewer than two sessions to draw. */
const range = ref<ChartRange | null>(null)
const activeRange = computed<ChartRange>(() => {
  if (range.value) return range.value
  return detail.value && inRange(detail.value.sessions, '3m').length >= 2 ? '3m' : 'all'
})

const shown = computed(() =>
  detail.value ? inRange(detail.value.sessions, activeRange.value) : [],
)
const unit = computed(() => detail.value?.unit ?? '')
const fmt = (value: number) => formatMetric(activeMetric.value, value, unit.value)
const fmtAxis = (value: number) => formatMetric(activeMetric.value, value, '')

function shortDate(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1).toLocaleDateString(locale.value, {
    month: 'short',
    day: 'numeric',
  })
}
function longDate(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1).toLocaleDateString(locale.value, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

const points = computed(() =>
  shown.value.map((s) => ({
    value: s.values[activeMetric.value],
    label: shortDate(s.date),
    // Records are about the main measure; only marked when it's the one on screen.
    record: activeMetric.value === mainMetric(detail.value!.kind) && s.record,
  })),
)

const latest = computed(() => shown.value[shown.value.length - 1])
const change = computed(() => {
  const first = shown.value[0]
  if (!first || !latest.value || shown.value.length < 2) return null
  const delta =
    Math.round((latest.value.values[activeMetric.value] - first.values[activeMetric.value]) * 10) /
    10
  const text =
    delta === 0
      ? '±0'
      : `${delta > 0 ? '+' : '−'}${formatMetric(activeMetric.value, Math.abs(delta), unit.value)}`
  return { delta, text: t(`history.exercise.change.${activeRange.value}`, { change: text }) }
})

const stats = computed(() => {
  const d = detail.value
  if (!d) return []
  const all = d.sessions
  const maxBy = (m: ExerciseMetric) =>
    all.reduce((best, s) => (s.values[m] > best.values[m] ? s : best), all[0]!)
  const sessions = { label: t('history.exercise.sessions'), value: String(all.length) }
  if (d.kind === 'seconds') {
    const top = maxBy('seconds')
    return [
      {
        label: t('history.exercise.longest'),
        value: formatMetric('seconds', top.values.seconds, ''),
      },
      {
        label: t('history.exercise.lastTotal'),
        value: formatMetric(
          'seconds',
          all[all.length - 1]!.sets.reduce((sum, s) => sum + s.reps, 0),
          '',
        ),
      },
      sessions,
    ]
  }
  if (d.kind === 'reps') {
    const heaviest = maxBy('heaviest')
    return [
      { label: t('history.exercise.mostReps'), value: String(maxBy('reps').values.reps) },
      heaviest.values.heaviest > 0
        ? {
            label: t('history.exercise.heaviest'),
            value: formatSet(
              heaviest.sets.reduce((a, b) => (b.weight > a.weight ? b : a)),
              'reps',
              d.unit,
            ),
          }
        : {
            label: t('history.exercise.totalReps'),
            value: String(all.reduce((sum, s) => sum + s.values.totalReps, 0)),
          },
      sessions,
    ]
  }
  const best = maxBy('e1rm')
  return [
    {
      label: t('history.exercise.bestSet'),
      value: formatSet(best.sets[best.topIndex]!, 'weight', ''),
    },
    {
      label: t('history.exercise.heaviest'),
      value: formatMetric('heaviest', maxBy('heaviest').values.heaviest, d.unit),
    },
    sessions,
  ]
})

const newestFirst = computed(() => [...(detail.value?.sessions ?? [])].reverse())

const metricLabel = (m: ExerciseMetric) => t(`history.exercise.metric.${m}`)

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

    <p v-if="!detail" class="quiet">{{ t('history.exercise.notFoundHint') }}</p>

    <div v-else class="ex">
      <section class="head">
        <span class="head__label">{{ metricLabel(activeMetric) }}</span>
        <span class="head__value">{{ latest ? fmt(latest.values[activeMetric]) : '' }}</span>
        <span
          v-if="change"
          class="head__change"
          :class="{ 'head__change--up': change.delta > 0 }"
          >{{ change.text }}</span
        >
      </section>

      <div
        v-if="METRICS[detail.kind].length > 1"
        class="seg"
        role="group"
        :aria-label="t('history.exercise.metricAria')"
      >
        <button
          v-for="m in METRICS[detail.kind]"
          :key="m"
          type="button"
          class="seg__btn"
          :aria-pressed="activeMetric === m"
          @click="metric = m"
        >
          {{ metricLabel(m) }}
        </button>
      </div>

      <template v-if="detail.sessions.length >= 3">
        <LineChart
          :points="points"
          :format="fmtAxis"
          :label="
            t('history.exercise.chartAria', {
              metric: metricLabel(activeMetric),
              values: points.map((p) => `${p.label} ${fmt(p.value)}`).join(', '),
            })
          "
        />
        <div class="ranges" role="group" :aria-label="t('history.exercise.rangeAria')">
          <button
            v-for="r in RANGES"
            :key="r"
            type="button"
            class="range"
            :aria-pressed="activeRange === r"
            @click="range = r"
          >
            {{ t(`history.exercise.range.${r}`) }}
          </button>
        </div>
      </template>
      <p v-else class="hint">{{ t('history.exercise.fewSessions') }}</p>

      <p v-if="detail.converted" class="hint">
        {{
          t(
            'history.exercise.converted',
            { count: detail.converted, unit: detail.unit },
            detail.converted,
          )
        }}
      </p>

      <div class="stats">
        <div v-for="stat in stats" :key="stat.label" class="stat">
          <span class="stat__value">{{ stat.value }}</span>
          <span class="stat__label">{{ stat.label }}</span>
        </div>
      </div>

      <section v-if="detail.repRecords.length">
        <h2 class="heading">
          {{ t('history.exercise.repRecords') }}{{ detail.unit ? ` · ${detail.unit}` : '' }}
        </h2>
        <div class="reps">
          <div
            v-for="r in detail.repRecords"
            :key="r.reps"
            class="rep"
            :title="r.date ? longDate(r.date) : undefined"
          >
            <span class="rep__value">{{
              r.weight ? formatMetric('heaviest', r.weight, '') : '—'
            }}</span>
            <span class="rep__label">{{
              t(
                r.reps === 10 ? 'history.exercise.repsPlus' : 'history.exercise.reps',
                { count: r.reps },
                r.reps,
              )
            }}</span>
          </div>
        </div>
      </section>

      <section>
        <h2 class="heading">{{ t('history.exercise.sessionsTitle') }}</h2>
        <ul class="list">
          <li v-for="s in newestFirst" :key="s.id">
            <RouterLink :to="`/sessions/${s.id}`" class="sess">
              <span class="sess__head">
                <span class="sess__date">{{ longDate(s.date) }} · {{ s.routine }}</span>
                <span v-if="s.record" class="sess__record">{{ t('history.exercise.record') }}</span>
              </span>
              <span class="sets">
                <span
                  v-for="(set, i) in s.sets"
                  :key="i"
                  class="set"
                  :class="{ 'set--top': i === s.topIndex }"
                >
                  {{ formatSet(set, detail.kind, '') }}
                </span>
              </span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>
  </AppPage>
</template>

<style scoped>
.ex {
  display: flex;
  flex-direction: column;
  gap: 18px;
  font-variant-numeric: tabular-nums;
}

.head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.head__label {
  font-size: 13px;
  font-weight: 600;
}

.head__value {
  font-size: 34px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.1;
  color: var(--color-heading);
}

.head__change {
  align-self: flex-start;
  margin-top: 4px;
  padding: 2px 8px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 700;
  background: var(--color-background-mute);
}

.head__change--up {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 14%, transparent);
}

.seg,
.ranges {
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: 12px;
  background: var(--color-background-soft);
}

.ranges {
  align-self: flex-start;
}

.seg__btn,
.range {
  flex: 1;
  min-height: 38px;
  padding: 0 12px;
  border: none;
  border-radius: 9px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
  background: transparent;
  cursor: pointer;
}

.seg__btn[aria-pressed='true'],
.range[aria-pressed='true'] {
  color: var(--color-heading);
  background: var(--color-background-mute);
}

.hint,
.quiet {
  font-size: 13px;
  line-height: 1.45;
}

.hint {
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--color-background-soft);
}

.stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.stat,
.rep {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px;
  border-radius: 12px;
  background: var(--color-background-soft);
}

.stat__value,
.rep__value {
  font-size: 16px;
  font-weight: 800;
  color: var(--color-heading);
}

.stat__label,
.rep__label {
  font-size: 12px;
}

.heading {
  margin-bottom: 8px;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-heading);
}

.reps {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
  text-align: center;
}

.rep {
  padding: 8px 2px;
}

.list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.sess {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 0;
  border-bottom: 1px solid var(--color-border);
  color: inherit;
}

.sess__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sess__date {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-heading);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sess__record {
  padding: 1px 7px;
  border-radius: 7px;
  font-size: 11px;
  font-weight: 700;
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 14%, transparent);
}

.sets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.set {
  padding: 2px 7px;
  border-radius: 7px;
  font-size: 13px;
  background: var(--color-background-soft);
}

.set--top {
  font-weight: 700;
  color: var(--color-heading);
  box-shadow: inset 0 0 0 1.5px var(--color-border-hover);
}
</style>
