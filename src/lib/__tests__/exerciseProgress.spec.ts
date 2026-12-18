import { describe, it, expect } from 'vitest'
import { estimatedOneRepMax } from '../exerciseProgress'

describe('estimatedOneRepMax', () => {
  it('uses the Epley formula', () => {
    expect(estimatedOneRepMax(100, 5)).toBe(116.7)
    expect(estimatedOneRepMax(60, 10)).toBe(80)
  })

  it('returns the weight itself for a single', () => {
    expect(estimatedOneRepMax(140, 1)).toBe(140)
  })

  it('gives nothing for zero weight or reps', () => {
    expect(estimatedOneRepMax(0, 10)).toBe(0)
    expect(estimatedOneRepMax(100, 0)).toBe(0)
  })
})
