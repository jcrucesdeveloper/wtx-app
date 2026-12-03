<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ArrowLeft, Settings } from '@lucide/vue'

/**
 * With settings out of the bottom bar, the gear to it sits on Friends: on your
 * profile, or in the Friends header when logged out (Instagram's place for it).
 * Settings carries a way back.
 */
const props = withDefaults(
  defineProps<{
    kind: 'settings' | 'back'
    /** Where back goes when the screen was opened directly, with nothing to go back to. */
    fallback?: string
  }>(),
  { fallback: '/' },
)

const { t } = useI18n()
const router = useRouter()

function goBack() {
  if (window.history.state?.back) router.back()
  else router.replace(props.fallback)
}
</script>

<template>
  <RouterLink v-if="kind === 'settings'" to="/settings" class="link" :aria-label="t('settings.title')">
    <Settings :size="22" :stroke-width="2" />
  </RouterLink>
  <button v-else type="button" class="link link--back" :aria-label="t('legal.back')" @click="goBack">
    <ArrowLeft :size="22" :stroke-width="2.25" />
  </button>
</template>

<style scoped>
.link {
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

.link--back {
  margin: 0 0 0 -10px;
  color: var(--color-heading);
}

.link:active {
  background: var(--color-background-mute);
}
</style>
