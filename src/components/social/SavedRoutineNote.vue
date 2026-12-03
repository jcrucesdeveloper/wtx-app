<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { SaveRoutineCopyResult } from '@/composables/useSaveRoutineCopy'

/** What "Save to my library" did: saved (with a way to open it), or why not. */
const props = defineProps<{ result: SaveRoutineCopyResult }>()

const { t } = useI18n()
const router = useRouter()

function open() {
  if (props.result.status === 'saved') {
    router.push({ name: 'routine-detail', params: { id: props.result.routine.id } })
  }
}
</script>

<template>
  <template v-if="result.status === 'saved'">
    <p class="saved-note" role="status">
      <span>{{ t('social.copyRoutine.saved', { name: result.name }) }}</span>
      <button type="button" class="saved-note__open" @click.stop="open">
        {{ t('social.copyRoutine.open') }}
      </button>
    </p>
    <p v-if="!result.fromRoutine" class="saved-note__hint">{{ t('social.copyRoutine.noRest') }}</p>
  </template>
  <p v-else-if="result.status === 'limit'" class="saved-note__error" role="alert">
    {{ t('social.copyRoutine.limitReached') }}
  </p>
  <p v-else class="saved-note__error" role="alert">{{ t('social.copyRoutine.failed') }}</p>
</template>

<style scoped>
.saved-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  padding: 0 4px 0 14px;
  border-radius: var(--radius-md);
  background: var(--color-background-mute);
  color: var(--color-heading);
  font-size: 13px;
  font-weight: 600;
}

.saved-note__open {
  min-height: 40px;
  padding: 0 12px;
  border: none;
  background: none;
  color: var(--color-heading);
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  cursor: pointer;
}

.saved-note__hint {
  font-size: 12px;
  opacity: 0.7;
}

.saved-note__error {
  font-size: 13px;
  color: var(--color-danger);
}
</style>
