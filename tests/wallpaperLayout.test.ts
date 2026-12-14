import { describe, expect, it } from 'vitest'
import { BACKGROUNDS, DEFAULT_LAYOUT, wallpaperSize } from '../src/renderer/src/lib/desktopWallpaper'

describe('wallpaper preview and page sizing', () => {
  const image = { ...BACKGROUNDS[0], width: 800, height: 400 }
  it('distinguishes native pixels, stretch and proportional cover', () => {
    expect(wallpaperSize(image, { ...DEFAULT_LAYOUT, fit: 'center' }, 400, 800)).toBe('200% 50%')
    expect(wallpaperSize(image, { ...DEFAULT_LAYOUT, fit: 'stretch' }, 400, 800)).toBe('100% 100%')
    expect(wallpaperSize(image, DEFAULT_LAYOUT, 400, 800)).toBe('400% 100%')
    expect(wallpaperSize(image, { ...DEFAULT_LAYOUT, zoom: 150 }, 1600, 400)).toBe('150% 300%')
  })
})
