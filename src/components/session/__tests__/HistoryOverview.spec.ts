import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { i18n } from '@/i18n'
import { useSessionsStore } from '@/stores/sessions'
import HistoryOverview from '../HistoryOverview.vue'

vi.mock('@/services/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  requireSupabase: () => {
    throw new Error('no server in tests')
  },
}))

const session = (name: string, date: string) => `# ${name} - ${date}
unit: kg

Bench Press | 1x8 | 60
1 | 60 | 8
`

function mountHistory(count: number) {
  const sessions = useSessionsStore()
  // Day n of September, added in date order so the newest is listed first.
  for (let n = 1; n <= count; n++) {
    const day = String(n).padStart(2, '0')
    sessions.add(session(`Workout ${n}`, `2026-09-${day}`), undefined, new Date(2026, 8, n, 9).getTime())
  }
  return mount(HistoryOverview, {
    global: { plugins: [i18n], stubs: { RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' } } },
  })
}

describe('HistoryOverview', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    localStorage.clear()
    setActivePinia(createPinia())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 20, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('puts the calendar first, then the month, then the workouts', () => {
    const html = mountHistory(2).html()
    const calendar = html.indexOf('class="cal')
    const month = html.indexOf('class="card"')
    const list = html.indexOf('class="row"')
    expect(calendar).toBeGreaterThan(-1)
    expect(calendar).toBeLessThan(month)
    expect(month).toBeLessThan(list)
  })

  it('lists only the recent workouts until asked for all of them', async () => {
    const history = mountHistory(10)
    expect(history.findAll('.row')).toHaveLength(8)
    expect(history.find('.row__name').text()).toBe('Workout 10')

    const more = history.find('.more')
    expect(more.text()).toBe('Show all 10 workouts')
    await more.trigger('click')
    expect(history.findAll('.row')).toHaveLength(10)
    expect(history.find('.more').exists()).toBe(false)
  })

  it('shows no "show all" button when every workout already fits', () => {
    expect(mountHistory(3).find('.more').exists()).toBe(false)
  })

  it('opens a tapped day as a card under the calendar, and leaves the list alone', async () => {
    const history = mountHistory(10)
    const day1 = history.findAll('.cal__day--trained').find((b) => b.text() === '1')!
    await day1.trigger('click')

    const cards = history.findAll('.day__card')
    expect(cards).toHaveLength(1)
    expect(cards[0]!.find('.day__name').text()).toBe('Workout 1')
    expect(history.findAll('.row')).toHaveLength(8)
  })

  it('counts each week at the side of the calendar', () => {
    const history = mountHistory(10)
    // September 2026: weeks of Aug 31, Sep 7 and Sep 14 hold days 1–6, 7–10 (10 workouts total).
    const totals = history.findAll('.cal__wk').map((w) => w.text())
    expect(totals.slice(0, 2)).toEqual(['6', '4'])
  })

  it('sums up the month in a card', () => {
    const card = mountHistory(3).find('.card')
    expect(card.text()).toContain('September so far')
    expect(card.find('.stat__value').text()).toBe('3')
    expect(card.text()).toContain('1 of 3 weeks')
  })

  it('lists every lift under Exercises, each opening its own screen', async () => {
    const history = mountHistory(3)
    await history.findAll('[role="tab"]')[1]!.trigger('click')
    const row = history.find('.exercises .row')
    expect(row.text()).toContain('Bench Press')
    expect(JSON.parse(row.attributes('data-to')!)).toEqual({ name: 'exercise-history', query: { name: 'Bench Press' } })
  })

  it('switches to the year, and a tapped day there opens its month', async () => {
    const history = mountHistory(3)
    await history.findAll('.switch button')[1]!.trigger('click')
    const days = history.findAll('button.year__day')
    expect(days).toHaveLength(3)
    await days[0]!.trigger('click')
    expect(history.find('.cal').exists()).toBe(true)
    expect(history.find('.day__name').text()).toBe('Workout 1')
  })
})
