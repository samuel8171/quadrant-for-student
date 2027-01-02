import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({
  isNativePlatform: vi.fn(),
  getPlatform: vi.fn()
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: native,
  registerPlugin: () => ({})
}))

import { isAndroidDevice } from '../src/renderer/src/lib/androidRuntime'

const read = (rel: string): string => readFileSync(resolve(process.cwd(), rel), 'utf8')

describe('Android UI polish & performance regressions', () => {
  it('detects Android devices via Capacitor native runtime or Android user agent', () => {
    try {
      native.isNativePlatform.mockReturnValue(true)
      native.getPlatform.mockReturnValue('android')
      vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' })
      expect(isAndroidDevice()).toBe(true)

      native.isNativePlatform.mockReturnValue(false)
      native.getPlatform.mockReturnValue('web')
      vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 15; TB373FU)' })
      expect(isAndroidDevice()).toBe(true)

      vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })
      expect(isAndroidDevice()).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('sets data-android in main.tsx and probe/main.tsx for Android devices', () => {
    const mainSrc = read('src/renderer/src/main.tsx')
    const probeSrc = read('src/renderer/probe/main.tsx')
    expect(mainSrc).toContain("document.documentElement.setAttribute('data-android', '')")
    expect(probeSrc).toContain("document.documentElement.setAttribute('data-android', '')")
  })

  it('fixes ElasticTabs stacking order and prevents settings button resets from enlarging base labels', () => {
    const dawnCss = read('src/renderer/src/components/dawn/dawn.css')
    const shellCss = read('src/renderer/src/styles/settings/shell.css')
    const mineCss = read('src/renderer/src/styles/mine-dashboard.css')
    const moneyCss = read('src/renderer/src/styles/settings/money-settings.css')

    expect(dawnCss).toMatch(/\.dawn-et-row--base\s*\{[^}]*z-index:\s*1;/)
    expect(dawnCss).toMatch(/\.dawn-et-pill\s*\{[\s\S]*?z-index:\s*2;/)
    expect(dawnCss).toMatch(/\.dawn-et-row--clip\s*\{[^}]*z-index:\s*3;/)
    expect(dawnCss).toMatch(/\.dawn-et-btn,\s*\.dawn-et-clip-item\s*\{[\s\S]*?font-family:\s*inherit;[\s\S]*?line-height:\s*1;/)

    expect(shellCss).toContain('.settings-frame button:where(:not(.mine-switch):not(.dawn-et-btn))')
    expect(shellCss).toContain('.settings-frame .settings-subtabs :is(.dawn-et-btn, .dawn-et-clip-item)')
    expect(mineCss).toContain('.settings-frame .dawn-et.settings-elastic-tabs :is(.dawn-et-btn, .dawn-et-clip-item)')
    expect(moneyCss).toContain('.settings-frame .glass-modes:not(.dawn-et)')
  })

  it('enables grouped card settings on Android portrait while preserving desktop and landscape layouts', () => {
    const settingsSrc = read('src/renderer/src/components/GlassSettingsDialog.tsx')
    expect(settingsSrc).toContain('isAndroidDevice()')
    expect(settingsSrc).toContain('const grouped = !desktop && (narrow || (android && portrait))')
    expect(settingsSrc).toContain("window.addEventListener('orientationchange', change)")
  })

  it('separates FullscreenFrame backdrop and content onto GPU layers without clip-path over cards', () => {
    const fsSrc = read('src/renderer/src/components/dawn/FullscreenFrame.tsx')
    const dawnCss = read('src/renderer/src/components/dawn/dawn.css')
    const nowSrc = read('src/renderer/src/pages/NowPage.tsx')
    const nowCss = read('src/renderer/src/components/now/now.css')

    expect(fsSrc).not.toContain('clipPath')
    expect(fsSrc).toContain('dawn-fs-backdrop')
    expect(fsSrc).toContain('dawn-fs-surface')
    expect(dawnCss).toMatch(/\.dawn-fs-backdrop\s*\{[\s\S]*?z-index:\s*1;/)
    expect(dawnCss).toMatch(/\.dawn-fs-surface\s*\{[\s\S]*?z-index:\s*2;/)
    expect(nowSrc).toContain('const bgActive = active && !dashboardFullscreen')
    expect(nowSrc).toContain('renderDesktopCoreGrid(active && dashboardFullscreen)')
    expect(nowCss).toContain('.now-dashboard-fs .dawn-gm')
    expect(nowCss).toContain('html[data-android] :is(.now-pomo-glow-orb, .now-pomo-jelly-bell, .now-pomo-jelly-plume)')
  })

  it('keeps BottomSheet10 on GPU translate3d with hidden initial mount and full-viewport backdrop overscan', () => {
    const sheetSrc = read('src/renderer/src/components/dawn/BottomSheet10.tsx')
    const gestureCss = read('src/renderer/src/components/dawn/dawn-gestures.css')

    expect(sheetSrc).toContain("style={{ visibility: 'hidden', transform: 'translate3d(0, 100%, 0)' }}")
    expect(sheetSrc).toContain('syncSheetShellLayout')
    expect(sheetSrc).toContain('sheetEl.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0)`')
    expect(sheetSrc).toContain('disableSinkRef.current || android ? null')
    expect(gestureCss).toMatch(/\.dawn-sheet-backdrop\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?inset:\s*-48px;/)
    expect(gestureCss).toContain('min-height: var(--sheet-content-min-h, 100%);')
    expect(gestureCss).toContain('html[data-android] .dawn-sheet-panel')
  })

  it('suspends SVG refraction during fast morph on Android and removes redundant mask blur / menu layout projection', () => {
    const surfaceSrc = read('src/renderer/src/components/glass/GlassSurface.tsx')
    const menuSrc = read('src/renderer/src/components/glass/AnimatedGlassMenu.tsx')
    const glassCss = read('src/renderer/src/components/glass/glass.css')
    const modalsCss = read('src/renderer/src/styles/theme/modals.css')
    const pageGlassCss = read('src/renderer/src/styles/page-glass.css')

    expect(surfaceSrc).toContain("const effectiveSuspendRefraction = suspendRefraction || (isAndroidDevice() && refractionQuality === 'fast')")
    expect(menuSrc).not.toContain("layout: reduced ? undefined : 'position'")
    expect(glassCss).toMatch(/html\[data-android\]\s*\{[^}]*--gs-mask-blur:\s*0px;/)
    expect(modalsCss).toContain('html[data-android] .modal-mask')
    expect(modalsCss).toContain(':not(.settle-commit):not(.settle-btn-danger)')
    expect(pageGlassCss).toContain('html[data-android][data-page-glass]')
  })

  it('uses elastic rubber-band edges and defers heavy page switch after PrismDock drag release', () => {
    const dockSrc = read('src/renderer/src/components/dawn/PrismDock.tsx')
    expect(dockSrc).toContain('rubber(txPx, 0, maxTx')
    expect(dockSrc).toContain('EDGE_SETTLE_SPRING')
    expect(dockSrc).toContain('DRAG_COMMIT_DELAY_MS')
  })

  it('right-aligns reminder timing tabs inline and exposes Pomodoro overlay toggles inside Pomodoro views', () => {
    const deviceSrc = read('src/renderer/src/components/DeviceSettings.tsx')
    const shellCss = read('src/renderer/src/styles/settings/shell.css')
    const cardSrc = read('src/renderer/src/components/now/NowPomodoroCard.tsx')
    const focusSrc = read('src/renderer/src/components/now/PomodoroFocusView.tsx')

    expect(deviceSrc).toContain('className="settings-timing-tabs"')
    expect(deviceSrc).not.toContain('settings-elastic-tabs settings-timing-tabs')
    expect(shellCss).toMatch(/\.settings-frame\s+\.dawn-et\.settings-timing-tabs\s*\{[\s\S]*?width:\s*auto;[\s\S]*?margin-left:\s*auto;/)
    expect(cardSrc).toContain('toggleAndroidPomodoroOverlay')
    expect(focusSrc).toContain('toggleAndroidPomodoroOverlay')
  })
})
