import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  classifySplashScreenProfile,
  computeSplashViewportLayout,
  LOTTIE_STAGE_HEIGHT,
  LOTTIE_STAGE_WIDTH
} from '../src/renderer/src/lib/splashLayout'
import {
  sanitizeSplashEnabled,
  SPLASH_ENABLED_DEFAULT,
  useSplashSettingsStore
} from '../src/renderer/src/lib/splashSettings'

const splashSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/SplashScreen.tsx'), 'utf8')
const demoSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/SplashScreenDemo.tsx'), 'utf8')
const appSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/App.tsx'), 'utf8')
const themeSettingsSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/ThemeSettingsPanel.tsx'), 'utf8')
const modernJson = JSON.parse(
  readFileSync(resolve(process.cwd(), 'src/renderer/src/assets/lottie/quadrant_ripple_splash.json'), 'utf8')
)
const classicJson = JSON.parse(
  readFileSync(resolve(process.cwd(), 'src/renderer/src/assets/lottie/quadrant_splash.json'), 'utf8')
)

interface LottieLayer {
  ty: number
  nm?: string
  td?: number
  tt?: number
  ef?: unknown
}

function assertCrossPlatformLottie(data: { w: number; h: number; fr: number; ip: number; op: number; layers: LottieLayer[] }): void {
  expect(data.w).toBe(LOTTIE_STAGE_WIDTH)
  expect(data.h).toBe(LOTTIE_STAGE_HEIGHT)
  expect(data.fr).toBe(60)
  expect(data.ip).toBe(0)
  expect(data.op).toBeGreaterThan(120)
  expect(data.layers.length).toBeGreaterThan(10)

  for (let i = 0; i < data.layers.length; i++) {
    const layer = data.layers[i]
    expect([3, 4]).toContain(layer.ty)
    expect(layer.ef).toBeUndefined()
    if (layer.tt !== undefined) {
      expect(i).toBeGreaterThan(0)
      expect(data.layers[i - 1].td).toBe(1)
    }
  }
}

describe('SplashScreen Lottie implementation constraints', () => {
  it('bundles valid cross-platform Lottie JSON assets for both modern and classic styles', () => {
    assertCrossPlatformLottie(modernJson)
    assertCrossPlatformLottie(classicJson)
    expect(modernJson.op).toBe(156)
    expect(classicJson.op).toBe(144)
  })

  it('uses lottie-web lightweight Canvas hero player and imports animations for both icon styles', () => {
    expect(splashSrc).toContain("from 'lottie-web/build/player/lottie_light_canvas'")
    expect(splashSrc).toContain("from '../assets/lottie/quadrant_ripple_splash.json'")
    expect(splashSrc).toContain("from '../assets/lottie/quadrant_splash.json'")
    expect(splashSrc).toContain("from 'motion/react'")
    expect(splashSrc).not.toContain('framer-motion')
    expect(demoSrc).toContain("from 'motion/react'")
    expect(demoSrc).not.toContain('framer-motion')
  })

  it('exposes the SplashScreenProps contract and cleans up Lottie instances & timers in StrictMode', () => {
    for (const prop of [
      'onComplete?: () => void',
      'iconStyle?: AppIconStyle',
      'backgroundColor?: string',
      'targetBackgroundColor?: string',
      'rippleSpeed?: number',
      'contained?: boolean'
    ]) {
      expect(splashSrc).toContain(prop)
    }
    expect(splashSrc).toContain("iconStyle = 'modern'")
    expect(splashSrc).toContain('anim.destroy()')
    expect(splashSrc).toContain('window.clearTimeout(safetyTimer)')
    expect(splashSrc).toContain('prefers-reduced-motion: reduce')
    expect(splashSrc).toContain('data-splash-engine="lottie"')
    expect(splashSrc).toContain('data-splash-renderer="canvas-hero"')
    expect(splashSrc).toContain('data-screen-profile={layout.profile}')
    expect(splashSrc).toContain("height: contained ? '100%' : '100dvh'")
    expect(splashSrc).toContain('prepareHeroLottieData')
    expect(splashSrc).toContain('onReadyToMountApp')
    expect(splashSrc).toContain('holdForPreload')
    expect(splashSrc).toContain('splash-focus-glow--breathing')
    expect(appSrc).toContain('SPLASH_PRELOAD_BUDGET_MS')
    expect(appSrc).toContain('holdForPreload={splashHoldForPreload}')
  })

  it('renders a debug replay wrapper with modern/classic switch, screen presets, and speed controls', () => {
    expect(demoSrc).toContain('重播动画')
    expect(demoSrc).toContain('splash-style-btn-')
    expect(demoSrc).toContain('SCREEN_PRESETS')
    expect(demoSrc).toContain('rippleSpeed')
    expect(demoSrc).toContain('targetBackgroundColor')
    expect(demoSrc).toContain('<AnimatePresence>')
  })
})

describe('Universal screen-adaptive splash curtain layout', () => {
  const screenCases = [
    { name: 'fold cover 22:9', width: 280, height: 740, profile: 'compact-phone' },
    { name: 'tall phone 20.5:9', width: 412, height: 915, profile: 'phone-portrait' },
    { name: 'phone landscape', width: 844, height: 390, profile: 'phone-landscape' },
    { name: 'tablet portrait 3:4', width: 768, height: 1024, profile: 'tablet' },
    { name: 'laptop 16:10', width: 1280, height: 800, profile: 'desktop' },
    { name: 'ultrawide 21:9', width: 3440, height: 1440, profile: 'ultrawide' },
    { name: 'super-wide 32:9', width: 3840, height: 1080, profile: 'ultrawide' },
    { name: '4k 16:9', width: 3840, height: 2160, profile: 'desktop' }
  ] as const

  it('fits the hero safely inside every screen aspect ratio without clipping or extreme scaling', () => {
    for (const sc of screenCases) {
      const layout = computeSplashViewportLayout({ width: sc.width, height: sc.height })
      expect(classifySplashScreenProfile(sc.width, sc.height)).toBe(sc.profile)
      expect(layout.stageScale).toBeGreaterThanOrEqual(0.22)
      expect(layout.stageScale).toBeLessThanOrEqual(0.96)
      // Core hero (440x470 in Lottie space) must comfortably remain inside viewport
      expect(layout.stageScale * 440).toBeLessThan(sc.width * 0.85)
      expect(layout.stageScale * 470).toBeLessThan(sc.height * 0.72)
      expect(layout.iconPixelSize).toBeGreaterThanOrEqual(72)
      expect(layout.iconPixelSize).toBeLessThanOrEqual(270)
    }
  })

  it('scales continuously across viewport aspect changes without cliffs and applies safe-area centering', () => {
    let prev = computeSplashViewportLayout({ width: 500, height: 700 }).stageScale
    for (let w = 520; w <= 1200; w += 20) {
      const cur = computeSplashViewportLayout({ width: w, height: 700 }).stageScale
      expect(Math.abs(cur - prev)).toBeLessThan(0.03)
      prev = cur
    }

    const notched = computeSplashViewportLayout({
      width: 390,
      height: 844,
      safeTop: 48,
      safeBottom: 24,
      safeLeft: 0,
      safeRight: 0
    })
    expect(notched.offsetY).toBe(12)
    expect(notched.offsetX).toBe(0)

    const ultrawide = computeSplashViewportLayout({ width: 3440, height: 1440 })
    const standard = computeSplashViewportLayout({ width: 1280, height: 800 })
    expect(ultrawide.ambientPrimaryRadiusX).toBeGreaterThan(standard.ambientPrimaryRadiusX)
  })
})

describe('Splash animation enable/disable setting', () => {
  it('defaults to enabled, sanitizes persisted values, and updates store cleanly', () => {
    expect(SPLASH_ENABLED_DEFAULT).toBe(true)
    expect(sanitizeSplashEnabled(undefined)).toBe(true)
    expect(sanitizeSplashEnabled('true')).toBe(true)
    expect(sanitizeSplashEnabled('false')).toBe(false)
    expect(sanitizeSplashEnabled(false)).toBe(false)
    expect(sanitizeSplashEnabled('0')).toBe(false)

    useSplashSettingsStore.getState().setEnabled(false)
    expect(useSplashSettingsStore.getState().enabled).toBe(false)
    useSplashSettingsStore.getState().reset()
    expect(useSplashSettingsStore.getState().enabled).toBe(true)
  })

  it('wires splash toggle into App startup and ThemeSettingsPanel', () => {
    expect(appSrc).toContain('useSplashSettingsStore')
    expect(appSrc).toContain('useSplashSettingsStore.getState().enabled')
    expect(themeSettingsSrc).toContain('splash-enabled-switch')
    expect(themeSettingsSrc).toContain('role="switch"')
    expect(themeSettingsSrc).toContain('resetSplashEnabled()')
  })
})
