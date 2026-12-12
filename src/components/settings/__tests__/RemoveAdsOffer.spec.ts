import { describe, it, expect, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { i18n } from '@/i18n'
import { useAdsStore } from '@/stores/ads'
import RemoveAdsOffer from '../RemoveAdsOffer.vue'

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/sessions', component: { template: '<div />' } },
      { path: '/settings', component: { template: '<div />' } },
    ],
  })
  await router.push('/sessions')
  const wrapper = mount(RemoveAdsOffer, { global: { plugins: [i18n, router] } })
  return { wrapper, router }
}

describe('RemoveAdsOffer', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    setActivePinia(createPinia())
  })

  it('stays hidden unless an offer was raised', async () => {
    const { wrapper } = await render()
    expect(wrapper.find('.offer').exists()).toBe(false)
  })

  it('opens Configuration when tapped', async () => {
    useAdsStore().removeAdsOffered = true
    const { wrapper, router } = await render()
    expect(wrapper.find('.offer__line').text()).toBe('Seeing ads? Remove them with one payment.')
    await wrapper.find('.offer__line').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/settings')
    expect(wrapper.find('.offer').exists()).toBe(false)
  })

  it('hides on ×', async () => {
    useAdsStore().removeAdsOffered = true
    const { wrapper, router } = await render()
    await wrapper.find('.offer__close').trigger('click')
    expect(wrapper.find('.offer').exists()).toBe(false)
    expect(router.currentRoute.value.path).toBe('/sessions')
  })
})
