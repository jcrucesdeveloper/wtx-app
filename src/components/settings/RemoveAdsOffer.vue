<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Sparkles, X } from '@lucide/vue'
import { useAdsStore } from '@/stores/ads'

/**
 * One quiet line on History, right after an ad was shown (see
 * `offerRemoveAdsAfterAd`): tapping it opens Configuration, where the
 * "Remove ads" card is; × just hides it.
 */
const { t } = useI18n()
const router = useRouter()
const { removeAdsOffered } = storeToRefs(useAdsStore())

function openSettings() {
  removeAdsOffered.value = false
  router.push('/settings')
}
</script>

<template>
  <div v-if="removeAdsOffered" class="offer">
    <button type="button" class="offer__line" @click="openSettings">
      <Sparkles :size="16" :stroke-width="2.25" class="offer__icon" />
      <span>{{ t('settings.removeAdsOffer') }}</span>
    </button>
    <button
      type="button"
      class="offer__close"
      :aria-label="t('settings.removeAdsOfferDismiss')"
      @click="removeAdsOffered = false"
    >
      <X :size="16" :stroke-width="2.25" />
    </button>
  </div>
</template>

<style scoped>
.offer {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: var(--space-3);
  padding: 4px 4px 4px 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--color-accent) 35%, var(--color-border));
  background: color-mix(in srgb, var(--color-accent) 10%, var(--color-background-soft));
}

.offer__line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  border: none;
  padding: 8px 0;
  background: none;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-heading);
  text-align: left;
  cursor: pointer;
}

.offer__icon {
  flex-shrink: 0;
  color: var(--color-accent);
}

.offer__close {
  display: flex;
  flex-shrink: 0;
  border: none;
  padding: 8px;
  color: var(--color-text);
  background: none;
  opacity: 0.6;
  cursor: pointer;
}
</style>
