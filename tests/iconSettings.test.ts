import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ICON_STORE_KEY,
  ICON_STYLE_DEFAULT,
  applyIconStyle,
  sanitizeIconStyle,
  useIconStore
} from '../src/renderer/src/lib/iconSettings'

describe('iconSettings', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('defaults to modern and sanitizes invalid values to modern', () => {
    expect(ICON_STYLE_DEFAULT).toBe('modern')
    expect(sanitizeIconStyle(undefined)).toBe('modern')
    expect(sanitizeIconStyle('unknown')).toBe('modern')
    expect(sanitizeIconStyle('modern')).toBe('modern')
    expect(sanitizeIconStyle('classic')).toBe('classic')
  })

  it('updates document dataset, favicon links, and Electron window icon hook', () => {
    const svgLink = { href: './icons/icon.svg' }
    const pngLink = { href: './icons/favicon-64.png' }
    const dataset: Record<string, string> = {}
    const setIcon = vi.fn()

    vi.stubGlobal('document', {
      documentElement: { dataset },
      querySelector: (sel: string) => {
        if (sel.includes('image/svg+xml')) return svgLink
        if (sel.includes('image/png')) return pngLink
        return null
      }
    })
    vi.stubGlobal('window', {
      quadrantWindow: { setIcon }
    })

    applyIconStyle('classic')
    expect(dataset.iconStyle).toBe('classic')
    expect(svgLink.href).toBe('./icons/icon-classic.svg')
    expect(pngLink.href).toBe('./icons/favicon-classic-64.png')
    expect(setIcon).toHaveBeenCalledWith('classic')

    applyIconStyle('modern')
    expect(dataset.iconStyle).toBe('modern')
    expect(svgLink.href).toBe('./icons/icon.svg')
    expect(pngLink.href).toBe('./icons/favicon-64.png')
    expect(setIcon).toHaveBeenLastCalledWith('modern')
  })

  it('persists icon style changes and resets cleanly to modern', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
      removeItem: (k: string) => { store.delete(k) }
    })

    useIconStore.getState().setStyle('classic')
    expect(useIconStore.getState().style).toBe('classic')
    expect(store.get(ICON_STORE_KEY)).toBe('classic')

    useIconStore.getState().reset()
    expect(useIconStore.getState().style).toBe('modern')
    expect(store.get(ICON_STORE_KEY)).toBe('modern')
  })
})
