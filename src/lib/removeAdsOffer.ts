/** Gap between two "Remove ads" offers after an ad. */
export const OFFER_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000

export interface RemoveAdsOfferInput {
  /** The purchase is on sale in this app (`premiumAvailable()`). */
  available: boolean
  adsRemoved: boolean
  /** When the offer last showed (epoch ms), if ever. */
  lastOfferedAt: number | null
  now: number
}

/**
 * Whether to offer ad removal right after an ad was shown: only where it's on
 * sale, never to someone who already removed ads, and not again for two weeks.
 */
export function shouldOfferRemoveAds(input: RemoveAdsOfferInput): boolean {
  if (!input.available || input.adsRemoved) return false
  if (input.lastOfferedAt !== null && input.now - input.lastOfferedAt < OFFER_COOLDOWN_MS)
    return false
  return true
}
