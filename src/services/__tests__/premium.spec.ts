import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

type Info = { entitlements: { active: Record<string, unknown> } }
const info = (premium: boolean): Info => ({
  entitlements: { active: premium ? { wtx_workout_tracker_planner_pro: {} } : {} },
})

const rc = vi.hoisted(() => ({
  configure: vi.fn<(o: { apiKey: string; appUserID: string | null }) => Promise<void>>(),
  addCustomerInfoUpdateListener: vi.fn<(cb: (i: unknown) => void) => Promise<string>>(),
  getCustomerInfo: vi.fn<() => Promise<{ customerInfo: unknown }>>(),
  logIn: vi.fn<(o: { appUserID: string }) => Promise<{ customerInfo: unknown }>>(),
  getOfferings: vi.fn<() => Promise<unknown>>(),
  purchasePackage: vi.fn<(o: unknown) => Promise<{ customerInfo: unknown }>>(),
  restorePurchases: vi.fn<() => Promise<{ customerInfo: unknown }>>(),
}))
const auth = vi.hoisted(() => ({ state: null as { user: { id: string } | null } | null }))

vi.mock('@revenuecat/purchases-capacitor', () => ({
  Purchases: rc,
  PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: '1' },
}))
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android' } }))
vi.mock('@/services/ads', () => ({ adsEnabledFor: () => true }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth.state }))

const PKG = { product: { priceString: '$2.99' } }

async function load() {
  vi.resetModules()
  const premium = await import('../premium')
  const { useAdsStore } = await import('@/stores/ads')
  return { ...premium, ads: useAdsStore() }
}

describe('premium', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.stubEnv('VITE_REVENUECAT_ANDROID_KEY', 'goog_test')
    auth.state = reactive({ user: null })
    for (const fn of Object.values(rc)) fn.mockReset()
    rc.configure.mockResolvedValue()
    rc.addCustomerInfoUpdateListener.mockResolvedValue('cb')
    rc.getCustomerInfo.mockResolvedValue({ customerInfo: info(false) })
    rc.getOfferings.mockResolvedValue({ current: { lifetime: PKG, availablePackages: [PKG] } })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('is hidden without a RevenueCat key', async () => {
    vi.stubEnv('VITE_REVENUECAT_ANDROID_KEY', '')
    const { premiumAvailable } = await load()
    expect(premiumAvailable()).toBe(false)
  })

  it('never starts RevenueCat for a logged-out user who has not bought', async () => {
    const { initPremium, removeAdsPrice } = await load()
    await initPremium(Promise.resolve())
    await nextTick()
    expect(rc.configure).not.toHaveBeenCalled()
    expect(await removeAdsPrice()).toBe('')
  })

  it('starts as the signed-in account and picks up a manual grant', async () => {
    auth.state = reactive({ user: { id: 'user-1' } })
    rc.getCustomerInfo.mockResolvedValue({ customerInfo: info(true) })
    const { initPremium, ads } = await load()
    await initPremium(Promise.resolve())
    await vi.waitFor(() => expect(ads.adsRemoved).toBe(true))
    expect(rc.configure).toHaveBeenCalledWith({ apiKey: 'goog_test', appUserID: 'user-1' })
  })

  it('switches RevenueCat to the account that signs in later', async () => {
    auth.state = reactive({ user: { id: 'user-1' } })
    rc.logIn.mockResolvedValue({ customerInfo: info(true) })
    const { initPremium, ads } = await load()
    await initPremium(Promise.resolve())
    await vi.waitFor(() => expect(rc.configure).toHaveBeenCalled())
    auth.state!.user = { id: 'user-2' }
    await vi.waitFor(() => expect(ads.adsRemoved).toBe(true))
    expect(rc.logIn).toHaveBeenCalledWith({ appUserID: 'user-2' })
  })

  it('removes ads once bought, anonymously when logged out', async () => {
    rc.purchasePackage.mockResolvedValue({ customerInfo: info(true) })
    const { buyRemoveAds, removeAdsPrice, ads } = await load()
    expect(await buyRemoveAds()).toBe('bought')
    expect(rc.configure).toHaveBeenCalledWith({ apiKey: 'goog_test', appUserID: null })
    expect(rc.purchasePackage).toHaveBeenCalledWith({ aPackage: PKG })
    expect(ads.adsRemoved).toBe(true)
    expect(await removeAdsPrice()).toBe('$2.99')
  })

  it('treats backing out of the store sheet as a cancel, not an error', async () => {
    rc.purchasePackage.mockRejectedValue({ code: '1', userCancelled: true })
    const { buyRemoveAds, ads } = await load()
    expect(await buyRemoveAds()).toBe('cancelled')
    expect(ads.adsRemoved).toBe(false)
  })

  it('turns ads back on after a refund', async () => {
    rc.restorePurchases.mockResolvedValue({ customerInfo: info(true) })
    const { restoreRemoveAds, ads } = await load()
    expect(await restoreRemoveAds()).toBe(true)
    const listener = rc.addCustomerInfoUpdateListener.mock.calls[0]![0]
    listener(info(false))
    expect(ads.adsRemoved).toBe(false)
  })

  it('re-checks a device that already removed ads, even logged out', async () => {
    localStorage.setItem('wtx:ads-removed', 'true')
    const { initPremium, ads } = await load()
    expect(ads.adsRemoved).toBe(true)
    await initPremium(Promise.resolve())
    await vi.waitFor(() =>
      expect(rc.configure).toHaveBeenCalledWith({ apiKey: 'goog_test', appUserID: null }),
    )
    // A refund shows up on the next check.
    await vi.waitFor(() => expect(ads.adsRemoved).toBe(false))
  })
})
