import { watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import {
  Purchases,
  PURCHASES_ERROR_CODE,
  type CustomerInfo,
  type PurchasesPackage,
} from '@revenuecat/purchases-capacitor'
import { adsEnabledFor } from '@/services/ads'
import { shouldOfferRemoveAds } from '@/lib/removeAdsOffer'
import { useAdsStore } from '@/stores/ads'
import { useAuthStore } from '@/stores/auth'

/**
 * "Remove ads": a one-time purchase through RevenueCat (StoreKit / Play Billing),
 * sold in three supporter tiers that all do the same thing (see `TIERS`). Their
 * entitlement (`ENTITLEMENT`) is also what a manual grant in the RevenueCat
 * dashboard gives, to a signed-in user's WTX account ID.
 *
 * No account is needed to buy. RevenueCat only starts once there's a reason:
 * the user is signed in (their account ID), they open the tiers, tap Buy or
 * Restore, or this device already removed ads. A logged-out user who never does
 * any of that gets no RevenueCat ID at all.
 *
 * The answer is kept in the ads store (`adsRemoved`, saved on the device), so
 * it holds offline and ads stop the moment a purchase goes through.
 */
const ENTITLEMENT = 'wtx_workout_tracker_planner_pro'

/**
 * The current offering's packages that sell ad removal: plain "Remove ads"
 * (Lifetime) and two tiers that only support WTX more. These are package
 * identifiers from the RevenueCat dashboard, so no product IDs live here.
 */
export const TIERS = ['$rc_lifetime', 'supporter', 'supporter_plus'] as const
export type Tier = (typeof TIERS)[number]

export interface RemoveAdsOption {
  id: Tier
  /** The store's localized price, e.g. "$3.99" or "CLP 1.990". */
  price: string
}

function apiKey(): string {
  const platform = Capacitor.getPlatform()
  if (platform === 'android') return import.meta.env.VITE_REVENUECAT_ANDROID_KEY ?? ''
  if (platform === 'ios') return import.meta.env.VITE_REVENUECAT_IOS_KEY ?? ''
  return ''
}

/** Selling ad removal only makes sense in an app that shows ads and has the store set up. */
export function premiumAvailable(): boolean {
  return adsEnabledFor(Capacitor.getPlatform(), import.meta.env) && apiKey() !== ''
}

function apply(info: CustomerInfo): boolean {
  const active = ENTITLEMENT in info.entitlements.active
  useAdsStore().setAdsRemoved(active)
  return active
}

let started: Promise<void> | null = null

/** Starts RevenueCat once, as the signed-in account if there is one. */
function start(): Promise<void> {
  started ??= (async () => {
    await Purchases.configure({ apiKey: apiKey(), appUserID: useAuthStore().user?.id ?? null })
    // Refunds, grants and purchases made on another device arrive here.
    await Purchases.addCustomerInfoUpdateListener(apply)
  })().catch((err) => {
    started = null
    throw err
  })
  return started
}

/**
 * Call once at startup, after the stored session is restored. Keeps RevenueCat
 * on the signed-in account so manual grants reach it, and re-checks a device
 * that already removed ads (a refund turns them back on).
 */
export async function initPremium(authReady: Promise<unknown>) {
  if (!premiumAvailable()) return
  await authReady.catch(() => {})
  const auth = useAuthStore()
  const ads = useAdsStore()
  watch(
    () => auth.user?.id,
    async (userId) => {
      try {
        if (started && userId) {
          await start()
          apply((await Purchases.logIn({ appUserID: userId })).customerInfo)
        } else if (!started && (userId || ads.adsRemoved)) {
          await start()
          apply((await Purchases.getCustomerInfo()).customerInfo)
        }
        // Logging out leaves RevenueCat as it is: ads stay removed on a device that bought.
      } catch (err) {
        // Offline or the store is unreachable: keep the saved answer.
        console.error('[premium] check failed', err)
      }
    },
    { immediate: true },
  )
}

/** Whether RevenueCat is running already, so loading the tiers starts nothing new. */
export function premiumStarted(): boolean {
  return started !== null
}

async function tierPackages(): Promise<PurchasesPackage[]> {
  await start()
  const { current } = await Purchases.getOfferings()
  return (current?.availablePackages ?? [])
    .filter((pkg) => (TIERS as readonly string[]).includes(pkg.identifier))
    .sort((a, b) => a.product.price - b.product.price)
}

/** The tiers on sale, cheapest first. Starts RevenueCat: call it on a user action. */
export async function removeAdsOptions(): Promise<RemoveAdsOption[]> {
  return (await tierPackages()).map((pkg) => ({
    id: pkg.identifier as Tier,
    price: pkg.product.priceString,
  }))
}

/** Opens the store's payment sheet for one tier. 'cancelled' when the user backs out. */
export async function buyRemoveAds(id: Tier): Promise<'bought' | 'cancelled'> {
  const pkg = (await tierPackages()).find((p) => p.identifier === id)
  if (!pkg) throw new Error(`No "${id}" package in the current RevenueCat offering`)
  try {
    const { customerInfo } = await Purchases.purchasePackage({ aPackage: pkg })
    return apply(customerInfo) ? 'bought' : 'cancelled'
  } catch (err) {
    const e = err as { userCancelled?: boolean | null; code?: string }
    if (e.userCancelled || e.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR)
      return 'cancelled'
    throw err
  }
}

/** Restores a purchase made with this store account. Whether ads are now removed. */
export async function restoreRemoveAds(): Promise<boolean> {
  await start()
  return apply((await Purchases.restorePurchases()).customerInfo)
}

const OFFERED_AT_KEY = 'wtx:remove-ads-offered-at'

/**
 * Call right after an interstitial was shown: raises the one-line "Remove ads"
 * offer on History (the ads store's `removeAdsOffered`), at most every couple of weeks.
 */
export function offerRemoveAdsAfterAd(): void {
  const ads = useAdsStore()
  const raw = Number(localStorage.getItem(OFFERED_AT_KEY) ?? NaN)
  const now = Date.now()
  const offer = shouldOfferRemoveAds({
    available: premiumAvailable(),
    adsRemoved: ads.adsRemoved,
    lastOfferedAt: Number.isFinite(raw) ? raw : null,
    now,
  })
  if (!offer) return
  localStorage.setItem(OFFERED_AT_KEY, String(now))
  ads.removeAdsOffered = true
}
