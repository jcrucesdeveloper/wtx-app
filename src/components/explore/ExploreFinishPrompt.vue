<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useExploreStore } from '@/stores/explore'

/**
 * On the finish screen, at most one question about the routine just trained:
 * - from Explore with "Train now": keep the copy, or "Not for me" (the copy
 *   goes, the workout stays, and it's never picked again);
 * - your own, on its 5th finish: share it to Explore? Asked once.
 */
const props = defineProps<{ routineId?: string }>()

const { t } = useI18n()
const router = useRouter()
const explore = useExploreStore()

// Decided once, as the screen opens: answering hides it, nothing else moves it.
const copy = explore.copyFor(props.routineId)
const mode = ref<'keep' | 'ask' | null>(
  copy?.pending ? 'keep' : explore.shouldAskToShare(props.routineId) ? 'ask' : null,
)
const name = computed(() => copy?.name ?? '')

function onKeep() {
  if (props.routineId) explore.keep(props.routineId)
  mode.value = null
}

function onNotForMe() {
  if (props.routineId) explore.dismissCopy(props.routineId)
  mode.value = null
}

function onSee() {
  if (props.routineId) void router.push({ name: 'share-routine', params: { id: props.routineId } })
}

function onNoThanks() {
  if (props.routineId) explore.declineShareAsk(props.routineId)
  mode.value = null
}
</script>

<template>
  <section v-if="mode === 'keep'" class="prompt">
    <p class="prompt__title">{{ t('explore.keep.title', { name }) }}</p>
    <p class="prompt__text">{{ t('explore.keep.body', { author: copy?.authorName }) }}</p>
    <div class="prompt__actions">
      <button type="button" class="btn btn--primary" @click="onKeep">
        {{ t('explore.keep.keep') }}
      </button>
      <button type="button" class="btn" @click="onNotForMe">
        {{ t('explore.keep.notForMe') }}
      </button>
    </div>
  </section>
  <section v-else-if="mode === 'ask'" class="prompt">
    <p class="prompt__title">{{ t('explore.ask.title') }}</p>
    <p class="prompt__text">{{ t('explore.ask.body') }}</p>
    <div class="prompt__actions">
      <button type="button" class="btn btn--primary" @click="onSee">
        {{ t('explore.ask.see') }}
      </button>
      <button type="button" class="btn" @click="onNoThanks">{{ t('explore.ask.no') }}</button>
    </div>
  </section>
</template>

<style scoped>
.prompt {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-4);
  border-radius: var(--radius-xl);
  background: var(--color-background-soft);
}

.prompt__title {
  font-size: var(--text-body);
  font-weight: 800;
  color: var(--color-heading);
}

.prompt__text {
  font-size: var(--text-small);
}

.prompt__actions {
  display: flex;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.btn {
  flex: 1;
  min-height: 44px;
  padding: 0 12px;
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
</style>
