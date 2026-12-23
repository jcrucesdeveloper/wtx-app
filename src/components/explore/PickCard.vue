<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ExerciseThumb from '@/components/exercise/ExerciseThumb.vue'
import { useExerciseName } from '@/composables/useExerciseName'
import { findCatalogEntryByName } from '@/lib/exercises/exerciseCatalog'
import { exerciseLine, routineFacts, type ExploreRoutine, type PickReason } from '@/lib/explore'

/**
 * One of "Fits you today": why it was picked (in red), the routine's name,
 * its exercises written out, and who made it. The first exercise's picture
 * sits on the right; a hand-typed first exercise has none, so text only.
 */
/** `still`: not a link, for the logged-out example. */
const props = defineProps<{ routine: ExploreRoutine; reason?: PickReason; still?: boolean }>()

const { t } = useI18n()
const { exerciseName } = useExerciseName()

const names = computed(
  () => routineFacts(props.routine.rawText)?.template.exercises.map((e) => e.name) ?? [],
)
const line = computed(() => exerciseLine(names.value))
const picture = computed(() => {
  const first = names.value[0]
  return first && findCatalogEntryByName(first) ? first : undefined
})

const reasonText = computed(() => {
  const r = props.reason
  if (!r) return ''
  switch (r.kind) {
    case 'gap':
      return t('explore.reason.gap', { group: t(`explore.groupLower.${r.group}`), days: r.days })
    case 'followee':
      return t('explore.reason.followee', { name: r.name })
    case 'known':
      return t('explore.reason.known', { known: r.known, total: r.total })
    case 'equipment':
      return t('explore.reason.equipment', {
        equipment: t(`explore.equipmentLower.${r.equipment}`),
      })
  }
  return ''
})
</script>

<template>
  <component
    :is="still ? 'div' : 'RouterLink'"
    :to="still ? undefined : { name: 'explore-routine', params: { id: routine.id } }"
    class="card"
  >
    <div class="card__text">
      <p v-if="reasonText" class="card__reason">{{ reasonText }}</p>
      <p class="card__name">{{ routine.name }}</p>
      <p class="card__exercises">
        {{ line.names.map(exerciseName).join(', ')
        }}<template v-if="line.more"> {{ t('explore.more', { count: line.more }) }}</template>
      </p>
      <p class="card__meta">
        {{ routine.authorName }} ·
        {{ routine.trainedCount ? t('explore.trained', routine.trainedCount) : t('explore.new') }}
      </p>
    </div>
    <ExerciseThumb v-if="picture" :name="picture" class="card__picture" />
  </component>
</template>

<style scoped>
.card {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 132px;
  padding: 14px 16px;
  border-radius: var(--radius-xl);
  background: var(--color-background-soft);
  color: var(--color-text);
  text-decoration: none;
}

.card:active {
  transform: scale(0.99);
}

.card__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.card__reason {
  font-size: var(--text-small);
  font-weight: 700;
  color: var(--color-accent);
}

.card__name {
  font-size: var(--text-body);
  font-weight: 800;
  color: var(--color-heading);
}

.card__exercises {
  font-size: var(--text-small);
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card__meta {
  font-size: var(--text-small);
  opacity: 0.7;
}

.card__picture {
  flex: none;
  width: 84px !important;
  height: 84px !important;
  border-radius: var(--radius-lg) !important;
  background: #fff;
}
</style>
