import { describe, it, expect } from 'vitest'
import { OFFER_COOLDOWN_MS, shouldOfferRemoveAds } from '../removeAdsOffer'

const NOW = 1_800_000_000_000
const base = { available: true, adsRemoved: false, lastOfferedAt: null, now: NOW }

describe('shouldOfferRemoveAds', () => {
  it('offers the first time, where the purchase is on sale', () => {
    expect(shouldOfferRemoveAds(base)).toBe(true)
  })

  it('never offers once ads are removed or where it is not on sale', () => {
    expect(shouldOfferRemoveAds({ ...base, adsRemoved: true })).toBe(false)
    expect(shouldOfferRemoveAds({ ...base, available: false })).toBe(false)
  })

  it('waits two weeks between offers', () => {
    expect(shouldOfferRemoveAds({ ...base, lastOfferedAt: NOW - OFFER_COOLDOWN_MS + 1 })).toBe(
      false,
    )
    expect(shouldOfferRemoveAds({ ...base, lastOfferedAt: NOW - OFFER_COOLDOWN_MS })).toBe(true)
  })
})
