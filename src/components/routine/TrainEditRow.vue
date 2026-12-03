<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { EllipsisVertical, GripVertical, Star, Trash2 } from '@lucide/vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'

/**
 * One routine in the Train screen's edit mode: a handle to drag by, its star,
 * and a ⋯ whose menu holds Delete — behind a second tap, not a bin beside the
 * star where a slip removes a routine. Off for the workout in progress.
 */
defineProps<{ name: string; meta: string; favorite: boolean; training?: boolean }>()
const emit = defineEmits<{ favorite: []; remove: [] }>()

const { t } = useI18n()
const menuOpen = ref(false)

function remove() {
  menuOpen.value = false
  emit('remove')
}
</script>

<template>
  <li class="row">
    <span class="row__handle" :aria-label="t('session.reorderSheet.dragAria')">
      <GripVertical :size="20" :stroke-width="2" />
    </span>
    <span class="row__body">
      <span class="row__name">{{ name }}</span>
      <span class="row__meta">{{ meta }}</span>
    </span>
    <button
      type="button"
      class="row__star"
      :class="{ 'row__star--on': favorite }"
      :aria-label="`${t(favorite ? 'routineDetail.unfavoriteAria' : 'routineDetail.favoriteAria')}: ${name}`"
      :aria-pressed="favorite"
      @click="emit('favorite')"
    >
      <Star :size="20" :stroke-width="2" :fill="favorite ? 'currentColor' : 'none'" />
    </button>
    <button
      type="button"
      class="row__menu"
      :aria-label="`${t('routineDetail.optionsAria')}: ${name}`"
      @click="menuOpen = true"
    >
      <EllipsisVertical :size="20" :stroke-width="2" />
    </button>

    <BottomSheet :open="menuOpen" :title="name" @close="menuOpen = false">
      <div class="sheet">
        <button
          type="button"
          class="sheet__row sheet__row--danger"
          data-test="edit-row-delete"
          :disabled="training"
          @click="remove"
        >
          <Trash2 :size="18" :stroke-width="2.25" />
          {{ t('routineDetail.deleteRoutine') }}
        </button>
        <p v-if="training" class="sheet__hint">{{ t('routineDetail.deleteTraining') }}</p>
      </div>
    </BottomSheet>
  </li>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 68px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-background);
}

.row__handle {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 32px;
  height: 44px;
  margin-left: -8px;
  color: var(--color-text);
  cursor: grab;
  touch-action: none;
}

.row__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 12px 0;
}

.row__name {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-heading);
}

.row__meta {
  font-size: 13px;
}

/* A favourite is marked or unmarked here, away from the row's Start. */
.row__star {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: none;
  border-radius: 50%;
  color: var(--color-text);
  background: transparent;
  cursor: pointer;
}

.row__star--on {
  color: var(--color-heading);
}

.row__star:active {
  background: var(--color-background-mute);
}

.row__menu {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-right: -10px;
  border: none;
  border-radius: 50%;
  color: var(--color-text);
  background: transparent;
  cursor: pointer;
}

.row__menu:active {
  background: var(--color-background-mute);
}

.sheet {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 4px 0 12px;
}

.sheet__row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 0 14px;
  border: 1px solid var(--color-danger);
  border-radius: 14px;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  text-align: left;
  color: var(--color-danger);
  background: transparent;
  cursor: pointer;
}

.sheet__row:disabled {
  opacity: 0.4;
  cursor: default;
}

.sheet__hint {
  font-size: 13px;
}
</style>
