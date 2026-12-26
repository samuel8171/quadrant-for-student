import { describe, expect, it } from 'vitest'
import type { EventGroup } from '../src/shared/types'
import {
  centeredOn,
  connectorPath,
  directionToAnchor,
  nextGroupName,
  readCamera,
  worldCamera
} from '../src/renderer/src/pages/quadrant/quadrantGeometry'
import { CAMERA_STORAGE_KEY } from '../src/renderer/src/pages/quadrant/quadrantPalette'

function makeGroup(name: string, anchorX = 0, anchorY = 0): EventGroup {
  return {
    id: name,
    name,
    anchorQuadrant: 1,
    anchorX,
    anchorY
  }
}

describe('quadrantGeometry', () => {
  it('fills gaps when generating the next default group name', () => {
    expect(nextGroupName([])).toBe('分组 1')
    expect(nextGroupName([makeGroup('分组 1'), makeGroup('分组 3')])).toBe('分组 2')
    expect(nextGroupName([makeGroup('分组 1'), makeGroup('分组 2')])).toBe('分组 3')
  })

  it('computes cardinal and diagonal arrow directions to the group anchor', () => {
    expect(directionToAnchor({ x: 0, y: 0 }, makeGroup('g', 10, 0))).toBe('→')
    expect(directionToAnchor({ x: 0, y: 0 }, makeGroup('g', -10, 0))).toBe('←')
    expect(directionToAnchor({ x: 0, y: 0 }, makeGroup('g', 0, 10))).toBe('↑')
    expect(directionToAnchor({ x: 0, y: 0 }, makeGroup('g', 0, -10))).toBe('↓')
    expect(directionToAnchor({ x: 0, y: 0 }, makeGroup('g', 10, 10))).toBe('↗')
    expect(directionToAnchor({ x: 0, y: 0 }, makeGroup('g', -10, 10))).toBe('↖')
    expect(directionToAnchor({ x: 0, y: 0 }, makeGroup('g', 10, -10))).toBe('↘')
    expect(directionToAnchor({ x: 0, y: 0 }, makeGroup('g', -10, -10))).toBe('↙')
  })

  it('returns an SVG path for separated cards and null for overlapping cards', () => {
    const path = connectorPath({ x: 0, y: 0, width: 4 }, { x: 20, y: 10, width: 4 })
    expect(path).toMatch(/^M .+ L .+$/)
    expect(connectorPath({ x: 0, y: 0, width: 6 }, { x: 1, y: 0, width: 6 })).toBeNull()
  })

  it('round-trips worldCamera and centeredOn coordinates cleanly', () => {
    const size = { width: 1200, height: 800 }
    const camera = { x: 4.5, y: -2.25, zoom: 1.25 }
    const view = centeredOn(camera, size)
    const recovered = worldCamera(view, size)
    expect(recovered.x).toBeCloseTo(camera.x, 6)
    expect(recovered.y).toBeCloseTo(camera.y, 6)
    expect(recovered.zoom).toBeCloseTo(camera.zoom, 6)
  })

  it('reads valid camera state from localStorage and falls back safely on bad data', () => {
    const prevWindow = (globalThis as { window?: unknown }).window
    const store = new Map<string, string>()
    ;(globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v)
      }
    }
    try {
      expect(readCamera()).toEqual({ x: 0, y: 0, zoom: 1 })
      store.set(CAMERA_STORAGE_KEY, JSON.stringify({ x: 3, y: -4, zoom: 0.9 }))
      expect(readCamera()).toEqual({ x: 3, y: -4, zoom: 0.9 })
      store.set(CAMERA_STORAGE_KEY, JSON.stringify({ x: 1, y: 2, zoom: -1 }))
      expect(readCamera()).toEqual({ x: 0, y: 0, zoom: 1 })
      store.set(CAMERA_STORAGE_KEY, '{invalid-json')
      expect(readCamera()).toEqual({ x: 0, y: 0, zoom: 1 })
    } finally {
      ;(globalThis as { window?: unknown }).window = prevWindow
    }
  })
})
