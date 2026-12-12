import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { i18n } from '@/i18n'
import { useAdsStore } from '@/stores/ads'
import type { RemoveAdsOption, Tier } from '@/services/premium'
import RemoveAdsCard from '../RemoveAdsCard.vue'

const premium = vi.hoisted(() => ({
  premiumStarted: vi.fn<() => boolean>(),
  removeAdsOptions: vi.fn<() => Promise<RemoveAdsOption[]>>(),
  buyRemoveAds: vi.fn<(id: Tier) => Promise<'bought' | 'cancelled'>>(),
  restoreRemoveAds: vi.fn<() => Promise<boolean>>(),
}))
vi.mock('@/services/premium', () => premium)

const OPTIONS: RemoveAdsOption[] = [
  { id: '$rc_lifetime', price: '$3.99' },
  { id: 'supporter', price: '$6.99' },
  { id: 'supporter_plus', price: '$12.99' },
]

function render() {
  return mount(RemoveAdsCard, { global: { plugins: [i18n] } })
}

async function renderOpen() {
  const wrapper = render()
  await wrapper.find('button.cta').trigger('click')
  await flushPromises()
  return wrapper
}

describe('RemoveAdsCard', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    localStorage.clear()
    setActivePinia(createPinia())
    for (const fn of Object.values(premium)) fn.mockReset()
    premium.premiumStarted.mockReturnValue(false)
    premium.removeAdsOptions.mockResolvedValue(OPTIONS)
  })

  it('starts closed, without loading prices, while RevenueCat is not running', async () => {
    const wrapper = render()
    await flushPromises()
    expect(wrapper.find('.cta__title').text()).toBe('Remove ads forever')
    expect(wrapper.find('.tier').exists()).toBe(false)
    expect(premium.removeAdsOptions).not.toHaveBeenCalled()
  })

  it('opens the three tiers with store prices on tap, cheapest selected', async () => {
    const wrapper = await renderOpen()
    const tiers = wrapper.findAll('.tier')
    expect(tiers.map((t) => t.find('.tier__label').text())).toEqual([
      'Remove ads',
      'Remove ads + support',
      'Remove ads + big support',
    ])
    expect(tiers.map((t) => t.find('.tier__price').text())).toEqual(['$3.99', '$6.99', '$12.99'])
    expect((tiers[0]!.find('input').element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.find('.tiers__note').text()).toBe(
      'All three remove ads. The higher ones help WTX more.',
    )
    expect(wrapper.find('.buy').text()).toBe('Buy · $3.99')
  })

  it('opens straight away where RevenueCat already runs', async () => {
    premium.premiumStarted.mockReturnValue(true)
    const wrapper = render()
    await flushPromises()
    expect(wrapper.findAll('.tier')).toHaveLength(3)
  })

  it('buys the tier that was picked', async () => {
    premium.buyRemoveAds.mockResolvedValue('cancelled')
    const wrapper = await renderOpen()
    await wrapper.findAll('.tier input')[2]!.setValue()
    expect(wrapper.find('.buy').text()).toBe('Buy · $12.99')
    await wrapper.find('.buy').trigger('click')
    await flushPromises()
    expect(premium.buyRemoveAds).toHaveBeenCalledWith('supporter_plus')
  })

  it('turns into a thank-you once the purchase goes through', async () => {
    premium.buyRemoveAds.mockImplementation(async () => {
      useAdsStore().setAdsRemoved(true)
      return 'bought'
    })
    const wrapper = await renderOpen()
    await wrapper.find('.buy').trigger('click')
    await flushPromises()
    expect(wrapper.find('.cta__title').text()).toBe('Ads removed')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('says so when the store fails to load or to sell, and when there is nothing to restore', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    premium.removeAdsOptions.mockRejectedValueOnce(new Error('offline'))
    premium.buyRemoveAds.mockRejectedValue(new Error('offline'))
    premium.restoreRemoveAds.mockResolvedValue(false)
    const status = (w: ReturnType<typeof render>) => w.find('[role="status"]').text()

    const wrapper = await renderOpen()
    expect(status(wrapper)).toBe("The purchase didn't go through. Try again.")
    expect(wrapper.find('.tier').exists()).toBe(false)

    await wrapper.find('button.cta').trigger('click')
    await flushPromises()
    await wrapper.find('.buy').trigger('click')
    await flushPromises()
    expect(status(wrapper)).toBe("The purchase didn't go through. Try again.")

    await wrapper.find('.remove-ads__restore').trigger('click')
    await flushPromises()
    expect(status(wrapper)).toBe('No purchase to restore on this store account.')
  })
})
