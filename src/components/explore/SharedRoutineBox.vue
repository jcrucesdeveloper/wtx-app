<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useExploreStore } from '@/stores/explore'
import type { StoredRoutine } from '@/stores/routines'

/**
 * On your own routine, once it's on Explore: how many people trained it,
 * whether you changed it since (and a way to update the shared copy), and
 * Stop sharing. Nothing when it isn't shared.
 */
const props = defineProps<{ routine: StoredRoutine }>()

const { t } = useI18n()
const explore = useExploreStore()

onMounted(() => void explore.loadMine())

const row = computed(() => explore.sharedRow(props.routine.id))
const changed = computed(() => !!row.value && row.value.raw_text !== props.routine.rawText)
const busy = ref(false)
const error = ref('')

async function run(action: () => Promise<void>, failed: string) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch {
    error.value = t(failed)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section v-if="row" class="box">
    <p class="box__title">
      {{ t('explore.mine.on') }} —
      {{
        row.trained_count ? t('explore.mine.trained', row.trained_count) : t('explore.mine.noneYet')
      }}
    </p>
    <p v-if="changed" class="box__text">{{ t('explore.mine.changed') }}</p>
    <div class="box__actions">
      <button
        v-if="changed"
        type="button"
        class="btn btn--primary"
        :disabled="busy"
        @click="run(() => explore.share(routine), 'explore.share.failed')"
      >
        {{ t('explore.mine.update') }}
      </button>
      <button
        type="button"
        class="btn"
        :disabled="busy"
        @click="run(() => explore.stopSharing(routine.id), 'explore.mine.stopFailed')"
      >
        {{ t('explore.mine.stop') }}
      </button>
    </div>
    <p v-if="error" class="box__error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.box {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--radius-xl);
  background: var(--color-background-soft);
}

.box__title {
  font-size: var(--text-body);
  font-weight: 800;
  color: var(--color-heading);
}

.box__text {
  font-size: var(--text-small);
}

.box__actions {
  display: flex;
  gap: var(--space-2);
  margin-top: var(--space-1);
}

.btn {
  min-height: 40px;
  padding: 0 14px;
  border: 1px solid var(--color-border-hover);
  border-radius: 12px;
  font: inherit;
  font-size: var(--text-small);
  font-weight: 700;
  color: var(--color-heading);
  background: transparent;
  cursor: pointer;
}

.btn--primary {
  border-color: var(--color-heading);
  background: var(--color-heading);
  color: var(--color-background);
}

.box__error {
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
