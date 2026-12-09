<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { Check, Sparkles } from '@lucide/vue'
import { useAdsStore } from '@/stores/ads'
import { buyRemoveAds, removeAdsPrice, restoreRemoveAds } from '@/services/premium'

/**
 * The "Remove ads" purchase at the top of Configuration, or a thank-you once
 * it's bought (or granted). Only shown where `premiumAvailable()`.
 */
const { t } = useI18n()
const { adsRemoved } = storeToRefs(useAdsStore())

/** The store's localized price; empty until RevenueCat has started (see premium.ts). */
const price = ref('')
const busy = ref<'' | 'buy' | 'restore'>('')
const message = ref('')

onMounted(async () => {
  price.value = await removeAdsPrice()
})

async function buy() {
  if (busy.value) return
  busy.value = 'buy'
  message.value = ''
  try {
    await buyRemoveAds()
  } catch (err) {
    console.error('[premium] purchase failed', err)
    message.value = t('settings.purchaseFailed')
  } finally {
    busy.value = ''
    if (!price.value) price.value = await removeAdsPrice()
  }
}

async function restore() {
  if (busy.value) return
  busy.value = 'restore'
  message.value = ''
  try {
    if (!(await restoreRemoveAds())) message.value = t('settings.restoreNone')
  } catch (err) {
    console.error('[premium] restore failed', err)
    message.value = t('settings.purchaseFailed')
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <div v-if="adsRemoved" class="cta cta--done">
    <span class="cta__icon"><Check :size="18" :stroke-width="2.5" /></span>
    <span class="cta__body">
      <span class="cta__title">{{ t('settings.adsRemoved') }}</span>
      <span class="cta__hint">{{ t('settings.adsRemovedHint') }}</span>
    </span>
  </div>

  <div v-else class="remove-ads">
    <button type="button" class="cta" :disabled="!!busy" @click="buy">
      <span class="cta__icon"><Sparkles :size="18" :stroke-width="2.25" /></span>
      <span class="cta__body">
        <span class="cta__title">{{ t('settings.removeAds') }}</span>
        <span class="cta__hint">
          {{ busy === 'buy' ? t('settings.openingStore') : t('settings.removeAdsHint') }}
        </span>
      </span>
      <span v-if="price" class="cta__price">{{ price }}</span>
    </button>
    <div class="remove-ads__foot">
      <p v-if="message" class="remove-ads__message" role="status">{{ message }}</p>
      <button type="button" class="remove-ads__restore" :disabled="!!busy" @click="restore">
        {{ busy === 'restore' ? t('auth.working') : t('settings.restorePurchase') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.remove-ads {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cta {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--color-accent) 35%, var(--color-border));
  background: color-mix(in srgb, var(--color-accent) 10%, var(--color-background-soft));
  color: var(--color-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.cta:active:not(:disabled) {
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-background-soft));
}

.cta:disabled {
  cursor: progress;
}

.cta--done {
  cursor: default;
  border-color: var(--color-border);
  background: var(--color-background-soft);
}

.cta__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  color: #fff;
  background: var(--color-accent);
}

.cta--done .cta__icon {
  background: var(--color-success);
}

.cta__body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.cta__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-heading);
}

.cta__hint {
  font-size: 12px;
  opacity: 0.7;
  margin-top: 2px;
}

.cta__price {
  flex-shrink: 0;
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  color: #fff;
  background: var(--color-accent);
}

.remove-ads__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.remove-ads__message {
  flex: 1;
  font-size: 12px;
  color: var(--color-heading);
  opacity: 0.8;
}

.remove-ads__restore {
  border: none;
  background: transparent;
  padding: 4px 2px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-heading);
  opacity: 0.75;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
</style>
