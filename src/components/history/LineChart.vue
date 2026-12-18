<script setup lang="ts">
import { computed } from 'vue'

/**
 * A plain SVG line chart: the values in order, a soft fill under the line,
 * records as filled dots, three grid lines with values, and the first and
 * last dates underneath. Drawn in a fixed viewBox and scaled to the width.
 */
const props = defineProps<{
  points: { value: number; label: string; record?: boolean }[]
  format: (value: number) => string
  /** Read out instead of the picture. */
  label: string
}>()

const W = 320
const H = 150
const LEFT = 36
const RIGHT = 8
const TOP = 10
const BOTTOM = 22

const scale = computed(() => {
  const values = props.points.map((p) => p.value)
  const max = Math.max(...values)
  const min = Math.min(...values)
  const pad = (max - min || Math.max(max, 1) * 0.1) * 0.15
  return { lo: Math.max(0, min - pad), hi: max + pad }
})

const x = (i: number) =>
  props.points.length < 2
    ? (LEFT + W - RIGHT) / 2
    : LEFT + (i * (W - LEFT - RIGHT)) / (props.points.length - 1)
const y = (v: number) =>
  TOP + (1 - (v - scale.value.lo) / (scale.value.hi - scale.value.lo || 1)) * (H - TOP - BOTTOM)

const line = computed(() =>
  props.points
    .map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`)
    .join(' '),
)
const area = computed(
  () =>
    `${line.value} L${x(props.points.length - 1).toFixed(1)} ${H - BOTTOM} L${x(0).toFixed(1)} ${H - BOTTOM} Z`,
)
const grid = computed(() =>
  [0.2, 0.55, 0.9].map((f) => {
    const value = scale.value.lo + (scale.value.hi - scale.value.lo) * f
    return { y: y(value), label: props.format(Math.round(value * 10) / 10) }
  }),
)
const first = computed(() => props.points[0]?.label ?? '')
const last = computed(() => props.points[props.points.length - 1]?.label ?? '')
</script>

<template>
  <svg class="chart" :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="label">
    <g aria-hidden="true">
      <template v-for="g in grid" :key="g.y">
        <line :x1="LEFT" :x2="W - RIGHT" :y1="g.y" :y2="g.y" class="chart__grid" />
        <text x="0" :y="g.y + 4" class="chart__axis">{{ g.label }}</text>
      </template>
      <path :d="area" class="chart__area" />
      <path :d="line" class="chart__line" />
      <circle
        v-for="(p, i) in points"
        :key="i"
        :cx="x(i)"
        :cy="y(p.value)"
        :r="p.record ? 4.5 : 2.5"
        class="chart__dot"
        :class="{ 'chart__dot--record': p.record }"
      />
      <text :x="LEFT" :y="H - 4" class="chart__axis">{{ first }}</text>
      <text
        v-if="points.length > 1"
        :x="W - RIGHT"
        :y="H - 4"
        text-anchor="end"
        class="chart__axis"
      >
        {{ last }}
      </text>
    </g>
  </svg>
</template>

<style scoped>
.chart {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

.chart__grid {
  stroke: var(--color-border);
}

.chart__axis {
  font-size: 11px;
  fill: currentColor;
  opacity: 0.6;
  font-variant-numeric: tabular-nums;
}

.chart__area {
  fill: color-mix(in srgb, var(--color-accent) 14%, transparent);
}

.chart__line {
  fill: none;
  stroke: var(--color-accent);
  stroke-width: 2.5;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.chart__dot {
  fill: var(--color-background);
  stroke: var(--color-accent);
  stroke-width: 2;
}

.chart__dot--record {
  fill: var(--color-accent);
}
</style>
