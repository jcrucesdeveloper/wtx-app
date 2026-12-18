<script setup lang="ts">
import { computed } from 'vue'

/** A tiny trend line for a list row: accent when it ends higher than it started. */
const props = defineProps<{ values: number[] }>()

const W = 56
const H = 20

const up = computed(
  () => props.values.length > 1 && props.values[props.values.length - 1]! > props.values[0]!,
)
const points = computed(() => {
  const max = Math.max(...props.values)
  const min = Math.min(...props.values)
  return props.values
    .map((v, i) => {
      const x = props.values.length < 2 ? W / 2 : (i * W) / (props.values.length - 1)
      const y = H - 2 - ((v - min) / (max - min || 1)) * (H - 4)
      return `${x.toFixed(1)},${(max === min ? H / 2 : y).toFixed(1)}`
    })
    .join(' ')
})
</script>

<template>
  <svg
    v-if="values.length > 1"
    class="spark"
    :class="{ 'spark--up': up }"
    :viewBox="`0 0 ${W} ${H}`"
    aria-hidden="true"
  >
    <polyline :points="points" />
  </svg>
</template>

<style scoped>
.spark {
  flex-shrink: 0;
  width: 56px;
  height: 20px;
  overflow: visible;
}

.spark polyline {
  fill: none;
  stroke: var(--color-border-hover);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.spark--up polyline {
  stroke: var(--color-accent);
}
</style>
