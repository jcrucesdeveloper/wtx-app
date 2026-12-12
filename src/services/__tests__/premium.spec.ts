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

const pkg = (identifier: string, price: number) => ({
  identifier,
  product: { price, priceString: `$${price}` },
})
const LIFETIME = pkg('$rc_lifetime', 3.99)
const SUPPORTER = pkg('supporter', 6.99)
const SUPPORTER_PLUS = pkg('supporter_plus', 12.99)
const offering = (...available: unknown[]) => ({ current: { availablePackages: available } })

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
    rc.getOfferings.mockResolvedValue(offering(SUPPORTER_PLUS, LIFETIME, SUPPORTER))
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
    const { initPremium, premiumStarted } = await load()
    await initPremium(Promise.resolve())
    await nextTick()
    expect(rc.configure).not.toHaveBeenCalled()
    expect(premiumStarted()).toBe(false)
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
    const { buyRemoveAds, ads } = await load()
    expect(await buyRemoveAds('$rc_lifetime')).toBe('bought')
    expect(rc.configure).toHaveBeenCalledWith({ apiKey: 'goog_test', appUserID: null })
    expect(rc.purchasePackage).toHaveBeenCalledWith({ aPackage: LIFETIME })
    expect(ads.adsRemoved).toBe(true)
  })

  it('treats backing out of the store sheet as a cancel, not an error', async () => {
    rc.purchasePackage.mockRejectedValue({ code: '1', userCancelled: true })
    const { buyRemoveAds, ads } = await load()
    expect(await buyRemoveAds('supporter')).toBe('cancelled')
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

  it('lists the three tiers cheapest first, starting RevenueCat on that tap', async () => {
    const { removeAdsOptions, premiumStarted } = await load()
    expect(await removeAdsOptions()).toEqual([
      { id: '$rc_lifetime', price: '$3.99' },
      { id: 'supporter', price: '$6.99' },
      { id: 'supporter_plus', price: '$12.99' },
    ])
    expect(premiumStarted()).toBe(true)
  })

  it('ignores other packages, and works with only Lifetime set up', async () => {
    rc.getOfferings.mockResolvedValue(offering(pkg('$rc_annual', 1.99), LIFETIME))
    const { removeAdsOptions } = await load()
    expect(await removeAdsOptions()).toEqual([{ id: '$rc_lifetime', price: '$3.99' }])
  })

  it('buys the tier that was picked', async () => {
    rc.purchasePackage.mockResolvedValue({ customerInfo: info(true) })
    const { buyRemoveAds } = await load()
    expect(await buyRemoveAds('supporter_plus')).toBe('bought')
    expect(rc.purchasePackage).toHaveBeenCalledWith({ aPackage: SUPPORTER_PLUS })
  })

  it('fails loudly when the picked tier is missing from the offering', async () => {
    rc.getOfferings.mockResolvedValue(offering(LIFETIME))
    const { buyRemoveAds } = await load()
    await expect(buyRemoveAds('supporter')).rejects.toThrow('supporter')
    expect(rc.purchasePackage).not.toHaveBeenCalled()
  })

  describe('offer after an ad', () => {
    it('raises the offer and holds it back for two weeks', async () => {
      const { offerRemoveAdsAfterAd, ads } = await load()
      offerRemoveAdsAfterAd()
      expect(ads.removeAdsOffered).toBe(true)
      ads.removeAdsOffered = false
      offerRemoveAdsAfterAd()
      expect(ads.removeAdsOffered).toBe(false)
    })

    it('never offers once ads are removed, or where the purchase is not on sale', async () => {
      localStorage.setItem('wtx:ads-removed', 'true')
      const first = await load()
      first.offerRemoveAdsAfterAd()
      expect(first.ads.removeAdsOffered).toBe(false)

      localStorage.clear()
      setActivePinia(createPinia())
      vi.stubEnv('VITE_REVENUECAT_ANDROID_KEY', '')
      const second = await load()
      second.offerRemoveAdsAfterAd()
      expect(second.ads.removeAdsOffered).toBe(false)
      expect(localStorage.getItem('wtx:remove-ads-offered-at')).toBeNull()
    })
  })
})
