import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { i18n } from '@/i18n'
import { useSessionsStore } from '@/stores/sessions'
import SessionDetailView from '../SessionDetailView.vue'

const TEXT = `# Push Day - 2026-09-10
unit: kg

Bench Press | 1x8 | 60
1 | 60 | 8
`

describe('SessionDetailView: copy the workout file', () => {
  beforeEach(() => {
    localStorage.clear()
    i18n.global.locale.value = 'en'
  })

  it('copies the session text, like a routine copies its own', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const stored = useSessionsStore().add(TEXT)
    const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/sessions/:id', component: SessionDetailView }],
    })
    await router.push(`/sessions/${stored.id}`)
    const wrapper = mount(SessionDetailView, {
      global: { plugins: [pinia, i18n, router], stubs: { ShareWorkoutSheet: true } },
    })

    await wrapper.find('[aria-label="Copy workout file"]').trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith(TEXT)
    expect(wrapper.text()).toContain('Copied')
  })
})
