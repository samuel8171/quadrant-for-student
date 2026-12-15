import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { BACKGROUNDS, DEFAULT_LAYOUT, texture, wallpaperSize } from '../src/renderer/src/lib/desktopWallpaper'

describe('wallpaper preview and page sizing', () => {
  const image = { ...BACKGROUNDS[0], width: 800, height: 400 }
  it('distinguishes native pixels, stretch and proportional cover', () => {
    expect(wallpaperSize(image, { ...DEFAULT_LAYOUT, fit: 'center' }, 400, 800)).toBe('200% 50%')
    expect(wallpaperSize(image, { ...DEFAULT_LAYOUT, fit: 'stretch' }, 400, 800)).toBe('100% 100%')
    expect(wallpaperSize(image, DEFAULT_LAYOUT, 400, 800)).toBe('400% 100%')
    expect(wallpaperSize(image, { ...DEFAULT_LAYOUT, zoom: 150 }, 1600, 400)).toBe('150% 300%')
  })

  it('wraps blob and data image URLs in CSS url() while passing gradients through', () => {
    expect(texture('blob:https://example.test/abc')).toBe('url("blob:https://example.test/abc")')
    expect(texture('data:image/png;base64,AAAA')).toBe('url("data:image/png;base64,AAAA")')
    expect(texture('data:image/jpeg;base64,BBBB')).toBe('url("data:image/jpeg;base64,BBBB")')
    expect(texture(BACKGROUNDS[1].image)).toBe(BACKGROUNDS[1].image)
    expect(texture('')).toBe('none')
  })

  it('keeps custom wallpapers strictly in local IndexedDB without cloud upload', () => {
    const wallpaperSource = readFileSync(resolve(process.cwd(), 'src/renderer/src/lib/desktopWallpaper.ts'), 'utf8')
    expect(wallpaperSource).toContain('blob: file')
    expect(wallpaperSource).not.toMatch(/supabase|cloudSync|cloudPhotos/)
  })
})
