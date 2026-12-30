import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readCssBundle } from './helpers/readCssBundle'
import { syncMotionModeAttr, useMotionSettingsStore } from '../src/renderer/src/lib/motionSettings'

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8')

describe('Phase 4 motion performance mode & cleanup invariants', () => {
  it('syncs data-motion-mode attribute onto documentElement when mode changes or resets', () => {
    const prevDocument = (globalThis as { document?: unknown }).document
    const dataset: Record<string, string | undefined> = {}
    ;(globalThis as { document?: unknown }).document = {
      documentElement: { dataset }
    }
    try {
      syncMotionModeAttr('full')
      expect(dataset.motionMode).toBe('full')

      useMotionSettingsStore.getState().setMode('reduced')
      expect(dataset.motionMode).toBe('reduced')

      useMotionSettingsStore.getState().reset()
      expect(dataset.motionMode).toBe('full')
    } finally {
      ;(globalThis as { document?: unknown }).document = prevDocument
    }
  })

  it('keeps eager pre-mount in full mode and skips it in reduced mode', () => {
    const appSrc = read('src/renderer/src/App.tsx')
    expect(appSrc).toContain("if (motionMode !== 'full' || !loaded || !appMountReady || showSplash || recoveryData) return")
    expect(appSrc).toContain('<NowPage active={isActive} />')
    expect(appSrc).toContain('<MinePage active={isActive} />')
  })

  it('scopes DockGlass fast refraction and warmup skip to non-full motion mode', () => {
    const dockSrc = read('src/renderer/src/components/glass/DockGlass.tsx')
    const warmupSrc = read('src/renderer/src/components/glass/glassWarmup.ts')
    expect(dockSrc).toContain("refractionQuality={motionMode === 'full' ? 'full' : 'fast'}")
    expect(warmupSrc).toContain("if (useMotionSettingsStore.getState().mode !== 'full') return () => {}")
  })

  it('scopes static backdrop-filter disabling strictly to data-motion-mode=reduced', () => {
    const pageGlassCss = read('src/renderer/src/styles/page-glass.css')
    const lightCss = readCssBundle('src/renderer/src/styles/theme-light.css')
    const themeCss = readCssBundle('src/renderer/src/styles/theme.css')
    expect(pageGlassCss).toContain("html[data-motion-mode='reduced'][data-page-glass]")
    expect(lightCss).toContain("html[data-theme='light'][data-motion-mode='reduced'][data-page-glass]")
    expect(pageGlassCss).not.toMatch(/\.gs-layer[^{]*\{[^}]*backdrop-filter\s*:\s*none/)
    // Guard against backdrop-root isolation on .page-switch-up / .page-switch-down (regression: will-change: transform, opacity kills descendant backdrop-filter).
    expect(themeCss).not.toMatch(/\.page-switch-(?:up|down)\s*\{[^}]*will-change\s*:/)
    expect(pageGlassCss).toMatch(/will-change:\s*auto/)
  })

  it('lazy-loads photoCompress and hardens OCR cleanup', () => {
    const quadrantSrc = read('src/renderer/src/pages/QuadrantPage.tsx')
    const photoHookSrc = read('src/renderer/src/pages/quadrant/useQuadrantPhotos.ts')
    const ocrImportSrc = read('src/renderer/src/lib/timetableImport.ts')
    const timetableSrc = read('src/renderer/src/pages/TimetablePage.tsx')
    expect(quadrantSrc).not.toMatch(/^import\s+\{[^}]*compressPhoto[^}]*\}\s+from\s+'\.\.\/lib\/photoCompress'/m)
    expect(photoHookSrc).toContain("await import('../../lib/photoCompress')")
    expect(ocrImportSrc).toContain('releaseCanvas')
    expect(ocrImportSrc).toContain('AbortSignal')
    expect(ocrImportSrc).toContain('terminateOnce')
    expect(timetableSrc).toContain('ocrAbortRef')
  })
})
