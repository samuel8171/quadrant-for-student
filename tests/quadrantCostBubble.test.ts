import { describe, expect, it } from 'vitest'
import { computeBubbleCenter } from '../src/renderer/src/lib/quadrantMath'

describe('computeBubbleCenter', () => {
  it('places the bubble above the card when there is room', () => {
    const result = computeBubbleCenter(120, 320, 352, 600, 160)
    expect(result.placement).toBe('above')
    expect(result.top).toContain('max(')
    expect(result.top).toContain('100%')
    expect(result.left).toContain('max(')
    expect(result.left).toContain('100%')
    expect(result.top).toContain('320px - 8px')
  })

  it('flips the bubble below the card when near the top of the viewport', () => {
    const result = computeBubbleCenter(40, 20, 52, 600, 160)
    expect(result.placement).toBe('below')
    expect(result.top).toContain('52px + 8px')
    expect(result.top).toContain('100%')
    expect(result.left).toContain('100%')
  })

  it('picks the larger side and still clamps when neither side fully fits', () => {
    const nearTop = computeBubbleCenter(10, 40, 72, 180, 160)
    expect(nearTop.placement).toBe('below')
    expect(nearTop.top).toContain('max(')
    expect(nearTop.top).toContain('min(')

    const nearBottom = computeBubbleCenter(10, 120, 152, 180, 160)
    expect(nearBottom.placement).toBe('above')
    expect(nearBottom.top).toContain('max(')
    expect(nearBottom.top).toContain('min(')
  })
})
