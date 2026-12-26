import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readCssBundle } from './helpers/readCssBundle'
import { BACKGROUNDS, DEFAULT_LAYOUT, texture, wallpaperSize, wallpaperViewport } from '../src/renderer/src/lib/desktopWallpaper'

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

  it('uses the full rendered body/root height instead of a shorter innerHeight in standalone mode', () => {
    const prevWindow = (globalThis as { window?: unknown }).window
    const prevDocument = (globalThis as { document?: unknown }).document
    try {
      ;(globalThis as { window?: unknown }).window = { innerWidth: 402, innerHeight: 812 }
      ;(globalThis as { document?: unknown }).document = {
        documentElement: { getBoundingClientRect: () => ({ width: 402, height: 874 }) },
        body: { getBoundingClientRect: () => ({ width: 402, height: 874 }) }
      }
      expect(wallpaperViewport()).toEqual([402, 874])
    } finally {
      ;(globalThis as { window?: unknown }).window = prevWindow
      ;(globalThis as { document?: unknown }).document = prevDocument
    }
  })

  it('sizes html/body/root to at least --app-height so standalone wallpapers cover the full screen', () => {
    const themeCss = readCssBundle('src/renderer/src/styles/theme.css')
    expect(themeCss).toMatch(/html,\s*body,\s*#root\s*\{[\s\S]*?height:\s*max\(100%,\s*var\(--app-height,\s*0px\)\)/)
  })
})
