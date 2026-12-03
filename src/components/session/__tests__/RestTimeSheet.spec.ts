import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { i18n } from '@/i18n'
import { useActiveSessionStore } from '@/stores/activeSession'
import { useRoutinesStore } from '@/stores/routines'
import RestTimeSheet from '../RestTimeSheet.vue'

vi.mock('@/services/haptics', () => ({
  HapticsService: { selection: vi.fn(), light: vi.fn(), medium: vi.fn() },
}))

const SheetStub = { name: 'BottomSheet', props: ['open'], template: '<div><slot /></div>' }

const TEMPLATE = `# Push Day
unit: kg

Bench Press | reps 3x8 | 60 | rest 1m30s
Overhead Press | reps 2x10 | 30
`

function setup() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const routines = useRoutinesStore()
  const activeSession = useActiveSessionStore()
  const routine = routines.add(TEMPLATE, 'push.wtt')
  const parsed = routines.parsed(routine.id)
  if (!parsed?.ok) throw new Error('template did not parse')
  activeSession.start(routine, parsed.template)
  const wrapper = mount(RestTimeSheet, {
    props: { open: true, exerciseIndex: 0 },
    global: { plugins: [pinia, i18n], stubs: { BottomSheet: SheetStub } },
  })
  return { wrapper, routines, activeSession, routineId: routine.id }
}

describe('RestTimeSheet', () => {
  beforeEach(() => {
    localStorage.clear()
    i18n.global.locale.value = 'en'
  })

  it('has no checkbox: a new rest is always saved in the routine too', async () => {
    const { wrapper, routines, activeSession, routineId } = setup()
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Saved in Push Day too')

    const twoMinutes = wrapper.findAll('.rest-edit__preset').find((b) => b.text() === '2:00')
    await twoMinutes!.trigger('click')
    const save = wrapper.findAll('button').find((b) => b.text() === 'Save')
    await save!.trigger('click')

    expect(activeSession.session!.draft.exercises[0]!.restSeconds).toBe(120)
    const saved = routines.parsed(routineId)
    expect(saved?.ok && saved.template.exercises[0]!.restSeconds).toBe(120)
  })
})
