import { watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { Purchases, PURCHASES_ERROR_CODE, type CustomerInfo } from '@revenuecat/purchases-capacitor'
import { adsEnabledFor } from '@/services/ads'
import { useAdsStore } from '@/stores/ads'
import { useAuthStore } from '@/stores/auth'

/**
 * "Remove ads": a one-time purchase through RevenueCat (StoreKit / Play Billing).
 * Its entitlement (`ENTITLEMENT`) is also what a manual grant in the RevenueCat
 * dashboard gives, to a signed-in user's WTX account ID.
 *
 * No account is needed to buy. RevenueCat only starts once there's a reason:
 * the user is signed in (their account ID), they tap Buy or Restore, or this
 * device already removed ads. A logged-out user who never does either gets no
 * RevenueCat ID at all.
 *
 * The answer is kept in the ads store (`adsRemoved`, saved on the device), so
 * it holds offline and ads stop the moment a purchase goes through.
 */
const ENTITLEMENT = 'wtx_workout_tracker_planner_pro'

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

/** The store's price for "Remove ads" (e.g. "$2.99", "CLP 2.900"), or '' until RevenueCat has started. */
export async function removeAdsPrice(): Promise<string> {
  if (!started) return ''
  try {
    await start()
    const { current } = await Purchases.getOfferings()
    return (current?.lifetime ?? current?.availablePackages[0])?.product.priceString ?? ''
  } catch {
    return ''
  }
}

/** Opens the store's payment sheet. 'cancelled' when the user backs out. */
export async function buyRemoveAds(): Promise<'bought' | 'cancelled'> {
  await start()
  const { current } = await Purchases.getOfferings()
  const pkg = current?.lifetime ?? current?.availablePackages[0]
  if (!pkg) throw new Error('No "Remove ads" product in the current RevenueCat offering')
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
