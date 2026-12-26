import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readCssBundle } from './helpers/readCssBundle'
import {
  MOTION_MODES,
  MOTION_MODE_DEFAULT,
  sanitizeMotionMode,
  useMotionSettingsStore
} from '../src/renderer/src/lib/motionSettings'

const appSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/App.tsx'), 'utf8')
const sidebarSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/Sidebar.tsx'), 'utf8')
const themeSettingsSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/ThemeSettingsPanel.tsx'), 'utf8')
const modalSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/glass/GlassModal.tsx'), 'utf8')
const menuSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/glass/AnimatedGlassMenu.tsx'), 'utf8')
const surfaceSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/glass/GlassSurface.tsx'), 'utf8')
const lightCss = readCssBundle('src/renderer/src/styles/theme-light.css')

describe('Motion mode settings (完整动画 / 更少动画)', () => {
  it('defaults to full, sanitizes invalid values, and updates/resets store', () => {
    expect(MOTION_MODE_DEFAULT).toBe('full')
    expect(MOTION_MODES.map((m) => m.value)).toEqual(['full', 'reduced'])
    expect(sanitizeMotionMode(undefined)).toBe('full')
    expect(sanitizeMotionMode('full')).toBe('full')
    expect(sanitizeMotionMode('reduced')).toBe('reduced')
    expect(sanitizeMotionMode('bogus')).toBe('full')

    useMotionSettingsStore.getState().setMode('reduced')
    expect(useMotionSettingsStore.getState().mode).toBe('reduced')
    useMotionSettingsStore.getState().reset()
    expect(useMotionSettingsStore.getState().mode).toBe('full')
  })

  it('wires full/reduced motion toggle into ThemeSettingsPanel, GlassModal, and AnimatedGlassMenu', () => {
    expect(themeSettingsSrc).toContain('motion-mode-btn-')
    expect(themeSettingsSrc).toContain('resetMotionMode()')
    expect(modalSrc).toContain('useEffectiveMotionMode')
    expect(modalSrc).toContain('computeExactMorphDelta')
    expect(modalSrc).toContain('refractionQuality={refractionQuality}')
    expect(modalSrc).toContain('suspendRefraction={false}')
    expect(menuSrc).toContain('useEffectiveMotionMode')
    expect(menuSrc).toContain('refractionQuality={refractionQuality}')
    expect(menuSrc).toContain('suspendRefraction={false}')
    expect(surfaceSrc).toContain('gs-filter-svg')
  })
})

describe('Round-2 UX regression guards', () => {
  it('mounts splashOverlay in a single stable top-level Fragment slot so it never replays twice', () => {
    const matches = appSrc.match(/^\s*\{splashOverlay\}\s*$/gm) ?? []
    expect(matches).toHaveLength(1)
  })

  it('triggers main-page navigation on pointerdown in Sidebar for zero release delay', () => {
    expect(sidebarSrc).toContain('onPointerDown')
    expect(sidebarSrc).toContain('requestPage(p)')
  })

  it('keeps timetable primary (+) button accent-blue in light theme', () => {
    expect(lightCss).toMatch(/html\[data-theme='light'\]\s+\.timetable-icon-btn:not\(\.primary\)/)
    expect(lightCss).toMatch(/html\[data-theme='light'\]\s+\.timetable-icon-btn\.primary\s*\{[\s\S]*background:\s*var\(--accent\)/)
  })
})
