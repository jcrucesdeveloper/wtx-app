import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { i18n } from '@/i18n'
import { useAdsStore } from '@/stores/ads'
import RemoveAdsCard from '../RemoveAdsCard.vue'

const premium = vi.hoisted(() => ({
  removeAdsPrice: vi.fn<() => Promise<string>>(),
  buyRemoveAds: vi.fn<() => Promise<'bought' | 'cancelled'>>(),
  restoreRemoveAds: vi.fn<() => Promise<boolean>>(),
}))
vi.mock('@/services/premium', () => premium)

function render() {
  return mount(RemoveAdsCard, { global: { plugins: [i18n] } })
}

describe('RemoveAdsCard', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    localStorage.clear()
    setActivePinia(createPinia())
    for (const fn of Object.values(premium)) fn.mockReset()
    premium.removeAdsPrice.mockResolvedValue('')
  })

  it('offers the purchase with the store price once known', async () => {
    premium.removeAdsPrice.mockResolvedValue('$2.99')
    const wrapper = render()
    await flushPromises()
    expect(wrapper.find('.cta__title').text()).toBe('Remove ads forever')
    expect(wrapper.find('.cta__price').text()).toBe('$2.99')
  })

  it('leaves the price out until RevenueCat has started', async () => {
    const wrapper = render()
    await flushPromises()
    expect(wrapper.find('.cta__price').exists()).toBe(false)
  })

  it('turns into a thank-you once the purchase goes through', async () => {
    premium.buyRemoveAds.mockImplementation(async () => {
      useAdsStore().setAdsRemoved(true)
      return 'bought'
    })
    const wrapper = render()
    await wrapper.find('button.cta').trigger('click')
    await flushPromises()
    expect(wrapper.find('.cta__title').text()).toBe('Ads removed')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('says so when there is nothing to restore, and when the store fails', async () => {
    premium.restoreRemoveAds.mockResolvedValue(false)
    premium.buyRemoveAds.mockRejectedValue(new Error('offline'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = render()

    await wrapper.find('.remove-ads__restore').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="status"]').text()).toBe(
      'No purchase to restore on this store account.',
    )

    await wrapper.find('button.cta').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="status"]').text()).toBe(
      "The purchase didn't go through. Try again.",
    )
  })
})
