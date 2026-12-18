import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { i18n } from '@/i18n'
import { useSessionsStore } from '@/stores/sessions'
import ExerciseHistoryView from '../ExerciseHistoryView.vue'

const route = vi.hoisted(() => ({ query: { name: 'Bench Press' } as Record<string, string> }))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ back: vi.fn<() => void>(), replace: vi.fn<(to: unknown) => void>() }),
  RouterLink: { props: ['to'], template: '<a><slot /></a>' },
}))
vi.mock('@/services/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  requireSupabase: () => null,
}))

function log(date: string, lines: string) {
  const [y, m, d] = date.split('-').map(Number)
  useSessionsStore().add(
    `# Push - ${date}\nunit: kg\n\n${lines}\n`,
    undefined,
    new Date(y!, m! - 1, d!, 9).getTime(),
  )
}

const bench = (date: string, sets: string) => log(date, `Bench Press | 3x8 | 60\n${sets}`)

function mountView(name: string) {
  route.query = { name }
  return mount(ExerciseHistoryView, {
    global: {
      plugins: [i18n],
      stubs: { AppPage: { template: '<div><slot name="leading" /><slot /></div>' } },
    },
  })
}

describe('ExerciseHistoryView', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    localStorage.clear()
    setActivePinia(createPinia())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 18, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('leads with the estimate and its change, then the chart, stats, rep records and sessions', async () => {
    bench('2026-11-02', '1 | 70 | 8')
    bench('2026-11-16', '1 | 75 | 8')
    bench('2026-12-14', '1 | 80 | 5\n2 | 72.5 | 8')
    const view = mountView('Bench Press')

    expect(view.find('.head__value').text()).toBe('93.3 kg')
    expect(view.find('.head__change').text()).toBe('+4.6 kg in 3 months')
    expect(view.find('svg.chart').exists()).toBe(true)
    expect(view.findAll('.chart__dot--record')).toHaveLength(1)
    expect(view.findAll('.stat__value').map((s) => s.text())).toEqual(['75 × 8', '80 kg', '3'])
    expect(view.findAll('.rep__value').map((s) => s.text())).toEqual(['80', '80', '80', '75', '—'])
    expect(view.findAll('.sess')).toHaveLength(3)
    expect(view.find('.sess .set--top').text()).toBe('80 × 5')

    await view.findAll('.seg__btn')[1]!.trigger('click')
    expect(view.find('.head__value').text()).toBe('80 kg')
  })

  it('shows a hint instead of a chart for a lift done once or twice', () => {
    bench('2026-12-14', '1 | 80 | 5')
    const view = mountView('bench press')
    expect(view.find('svg.chart').exists()).toBe(false)
    expect(view.find('.hint').text()).toContain('couple more times')
  })

  it('measures a timed exercise as its longest hold, with no rep records', () => {
    for (const [d, s] of [
      ['2026-12-01', 45],
      ['2026-12-08', 60],
      ['2026-12-15', 75],
    ] as const) {
      log(d, `Plank | 2x60 | 0 | time\n1 | 0 | ${s}`)
    }
    const view = mountView('Plank')
    expect(view.find('.head__label').text()).toBe('Longest hold')
    expect(view.find('.head__value').text()).toBe('1:15')
    expect(view.find('.seg').exists()).toBe(false)
    expect(view.find('.reps').exists()).toBe(false)
  })

  it('says so for an exercise not in the history', () => {
    expect(mountView('Squat').text()).toContain("isn't in your history")
  })
})
