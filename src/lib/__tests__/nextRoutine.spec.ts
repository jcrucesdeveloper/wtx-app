import { describe, it, expect } from 'vitest'
import { nextRoutine, type RotationItem } from '../nextRoutine'

const item = (id: string, extra: Partial<RotationItem> = {}): RotationItem => ({
  id,
  ok: true,
  favorite: false,
  ...extra,
})

const PPL = new Set(['ppl'])

describe('nextRoutine', () => {
  it('follows a section in its order after the last one trained there', () => {
    const items = [
      item('push', { sectionId: 'ppl', lastAt: 100 }),
      item('pull', { sectionId: 'ppl', lastAt: 300 }),
      item('legs', { sectionId: 'ppl' }),
      item('cardio', { lastAt: 50 }),
    ]
    expect(nextRoutine(items, PPL)?.id).toBe('legs')
  })

  it('wraps around to the first routine of the section', () => {
    const items = [
      item('push', { sectionId: 'ppl', lastAt: 100 }),
      item('pull', { sectionId: 'ppl', lastAt: 200 }),
      item('legs', { sectionId: 'ppl', lastAt: 300 }),
    ]
    expect(nextRoutine(items, PPL)?.id).toBe('push')
  })

  it('skips routines that do not parse', () => {
    const items = [
      item('push', { sectionId: 'ppl', lastAt: 300 }),
      item('broken', { sectionId: 'ppl', ok: false }),
      item('legs', { sectionId: 'ppl', lastAt: 100 }),
    ]
    expect(nextRoutine(items, PPL)?.id).toBe('legs')
  })

  it('falls back to the one done longest ago when the last one is in no section', () => {
    const items = [
      item('push', { sectionId: 'ppl', lastAt: 200 }),
      item('pull', { sectionId: 'ppl', lastAt: 100 }),
      item('cardio', { lastAt: 300 }),
    ]
    expect(nextRoutine(items, PPL)?.id).toBe('pull')
  })

  it('falls back when the section has only that routine, or no longer exists', () => {
    const solo = [item('push', { sectionId: 'ppl', lastAt: 300 }), item('cardio', { lastAt: 100 })]
    expect(nextRoutine(solo, PPL)?.id).toBe('cardio')
    const gone = [
      item('push', { sectionId: 'old', lastAt: 300 }),
      item('pull', { sectionId: 'old', lastAt: 100 }),
    ]
    expect(nextRoutine(gone, PPL)?.id).toBe('pull')
  })

  it('keeps favourites as the rotation outside sections, and suggests a never-done one first', () => {
    const items = [
      item('a', { favorite: true, lastAt: 100 }),
      item('b', { favorite: true }),
      item('c', { lastAt: 1 }),
    ]
    expect(nextRoutine(items, PPL)?.id).toBe('b')
  })

  it('suggests nothing when no routine can be started', () => {
    expect(nextRoutine([item('x', { ok: false })], PPL)).toBeUndefined()
  })
})
