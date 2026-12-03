import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { i18n } from '@/i18n'
import type { FeedPost } from '@/stores/feed'
import type { SaveRoutineCopyResult } from '@/composables/useSaveRoutineCopy'
import FeedPostCard from '../FeedPostCard.vue'

const me = vi.hoisted(() => ({ id: 'me' }))
const saveCopy = vi.hoisted(() => vi.fn<(p: unknown) => SaveRoutineCopyResult>())
const push = vi.hoisted(() => vi.fn<(to: unknown) => void>())

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: me }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/composables/useSaveRoutineCopy', () => ({ useSaveRoutineCopy: () => ({ saveCopy }) }))

const post = {
  sessionId: 's1',
  posterId: 'ana',
  posterName: 'Ana',
  createdAt: '2026-10-01T10:00:00Z',
  session: { name: 'Push Day', unit: 'kg', exercises: [], notes: '' },
} as unknown as FeedPost

const SheetStub = {
  name: 'BottomSheet',
  props: ['open'],
  template: '<div v-if="open" class="sheet-stub"><slot /></div>',
}

function mountCard() {
  return mount(FeedPostCard, {
    props: { post },
    global: {
      plugins: [i18n],
      stubs: {
        BottomSheet: SheetStub,
        FeedPostSummary: true,
        FeedKudosButton: true,
        UserAvatar: true,
        ReportSheet: true,
        BlockConfirmSheet: true,
      },
    },
  })
}

describe('FeedPostCard ⋯ menu', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    me.id = 'me'
    saveCopy.mockReset()
    push.mockReset()
  })

  it("saves a friend's routine from the card, without opening the post", async () => {
    const routine = { id: 'r1', filename: 'x.wtt', rawText: '', addedAt: 0 }
    saveCopy.mockReturnValue({
      status: 'saved',
      routine,
      name: 'Push Day (from @Ana)',
      fromRoutine: true,
    })
    const wrapper = mountCard()

    await wrapper.get('.head__menu').trigger('click')
    expect(push).not.toHaveBeenCalled()
    await wrapper.get('[data-test="menu-save"]').trigger('click')

    expect(saveCopy).toHaveBeenCalledWith(post)
    expect(wrapper.find('.sheet-stub').exists()).toBe(false)
    expect(wrapper.get('.saved-note').text()).toContain('Push Day (from @Ana)')
  })

  it('has no menu on your own workout', () => {
    me.id = 'ana'
    const wrapper = mountCard()
    expect(wrapper.find('.head__menu').exists()).toBe(false)
  })
})
