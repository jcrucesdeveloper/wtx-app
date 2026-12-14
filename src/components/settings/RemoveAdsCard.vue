<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { Check, Sparkles } from '@lucide/vue'
import AppButton from '@/components/ui/AppButton.vue'
import { useAdsStore } from '@/stores/ads'
import {
  buyRemoveAds,
  premiumStarted,
  removeAdsOptions,
  restoreRemoveAds,
  type RemoveAdsOption,
  type Tier,
} from '@/services/premium'

/**
 * The "Remove ads" purchase at the top of Configuration, or a thank-you once
 * it's bought (or granted). Only shown where `premiumAvailable()`.
 *
 * Closed, it's one card. Tapping it opens three tiers that all remove ads; the
 * higher ones only support WTX more. Opening starts RevenueCat (a user action),
 * so a logged-out user who never taps gets no RevenueCat ID. Where RevenueCat
 * already runs (signed in, or after a purchase/restore) it opens straight away.
 */
const { t } = useI18n()
const { adsRemoved } = storeToRefs(useAdsStore())

const TIER_LABEL: Record<Tier, string> = {
  $rc_lifetime: 'settings.tierRemoveAds',
  supporter: 'settings.tierSupport',
  supporter_plus: 'settings.tierBigSupport',
}

const options = ref<RemoveAdsOption[]>([])
const selected = ref<Tier | null>(null)
const busy = ref<'' | 'open' | 'buy' | 'restore'>('')
const message = ref('')

const selectedPrice = computed(() => options.value.find((o) => o.id === selected.value)?.price)

async function loadOptions() {
  options.value = await removeAdsOptions()
  selected.value = options.value[0]?.id ?? null
}

onMounted(async () => {
  if (!premiumStarted()) return
  try {
    await loadOptions()
  } catch {
    // Stays closed; tapping tries again and reports a failure.
  }
})

async function open() {
  if (busy.value) return
  busy.value = 'open'
  message.value = ''
  try {
    await loadOptions()
    if (!options.value.length) message.value = t('settings.purchaseFailed')
  } catch (err) {
    console.error('[premium] loading tiers failed', err)
    message.value = t('settings.purchaseFailed')
  } finally {
    busy.value = ''
  }
}

async function buy() {
  if (busy.value || !selected.value) return
  busy.value = 'buy'
  message.value = ''
  try {
    await buyRemoveAds(selected.value)
  } catch (err) {
    console.error('[premium] purchase failed', err)
    message.value = t('settings.purchaseFailed')
  } finally {
    busy.value = ''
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
    <div v-if="options.length" class="cta cta--open">
      <div class="cta__head">
        <span class="cta__icon"><Sparkles :size="18" :stroke-width="2.25" /></span>
        <span class="cta__body">
          <span class="cta__title">{{ t('settings.removeAds') }}</span>
          <span class="cta__hint">{{ t('settings.removeAdsHint') }}</span>
        </span>
      </div>

      <div class="tiers" role="radiogroup" :aria-label="t('settings.removeAds')">
        <label
          v-for="option in options"
          :key="option.id"
          class="tier"
          :class="{ 'tier--on': selected === option.id }"
        >
          <input v-model="selected" type="radio" name="remove-ads-tier" :value="option.id" />
          <span class="tier__label">{{ t(TIER_LABEL[option.id]) }}</span>
          <span class="tier__price">{{ option.price }}</span>
        </label>
      </div>
      <p class="tiers__note">{{ t('settings.tiersNote') }}</p>

      <AppButton variant="primary" block class="buy" :disabled="!!busy" @click="buy">
        {{
          busy === 'buy'
            ? t('settings.openingStore')
            : t('settings.buyFor', { price: selectedPrice })
        }}
      </AppButton>
    </div>

    <button v-else type="button" class="cta" :disabled="!!busy" @click="open">
      <span class="cta__icon"><Sparkles :size="18" :stroke-width="2.25" /></span>
      <span class="cta__body">
        <span class="cta__title">{{ t('settings.removeAds') }}</span>
        <span class="cta__hint">
          {{ busy === 'open' ? t('settings.openingStore') : t('settings.removeAdsHint') }}
        </span>
      </span>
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

.cta:active:not(:disabled, .cta--open) {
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

.cta--open {
  flex-direction: column;
  align-items: stretch;
  cursor: default;
}

.cta__head {
  display: flex;
  align-items: center;
  gap: 12px;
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

.tiers {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tier {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  cursor: pointer;
}

.tier--on {
  border-color: var(--color-accent);
}

.tier input {
  margin: 0;
  accent-color: var(--color-accent);
}

.tier__label {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-heading);
}

.tier__price {
  flex-shrink: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--color-heading);
}

.tiers__note {
  font-size: 12px;
  opacity: 0.7;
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
