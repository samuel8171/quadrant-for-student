export const LOTTIE_STAGE_WIDTH = 1080
export const LOTTIE_STAGE_HEIGHT = 1920
export const LOTTIE_ICON_BASE_SIZE = 280

// Safe visual hero envelope centered at (540, 960) in Lottie canvas coordinates:
// covers the 280px icon, flying tiles, lifted icon + "象限" + "QUADRANT", plus breathing margin.
const HERO_SAFE_WIDTH = 520
const HERO_SAFE_HEIGHT = 580

const MIN_STAGE_SCALE = 0.22
const MAX_STAGE_SCALE = 0.96

export type SplashScreenProfile =
  | 'compact-phone'
  | 'phone-portrait'
  | 'phone-landscape'
  | 'tablet'
  | 'desktop'
  | 'ultrawide'

export interface SplashViewportInput {
  width: number
  height: number
  safeTop?: number
  safeBottom?: number
  safeLeft?: number
  safeRight?: number
}

export interface SplashViewportLayout {
  profile: SplashScreenProfile
  stageScale: number
  iconPixelSize: number
  offsetX: number
  offsetY: number
  /** Aspect-adaptive wide-field ambient glow sizing (viewport % units) */
  ambientPrimaryRadiusX: number
  ambientPrimaryRadiusY: number
  ambientSecondaryRadiusX: number
  ambientSecondaryRadiusY: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

export function classifySplashScreenProfile(width: number, height: number): SplashScreenProfile {
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  const aspect = w / h
  const shortSide = Math.min(w, h)

  if (aspect >= 2.05 && w >= 1600) return 'ultrawide'
  if (aspect >= 1.35 && h < 540) return 'phone-landscape'
  if (w < 360 || (shortSide < 390 && aspect < 0.72)) return 'compact-phone'
  if (aspect < 0.72 && shortSide < 600) return 'phone-portrait'
  if (shortSide >= 600 && Math.max(w, h) <= 1380 && aspect >= 0.62 && aspect <= 1.5) return 'tablet'
  return 'desktop'
}

/**
 * Computes a continuous, cliff-free optical layout for the 1080x1920 Lottie splash stage
 * and its full-bleed ambient curtain across every screen geometry:
 * foldable cover (22:9), phones (portrait & landscape), split-screen squares,
 * tablets (3:4 & 4:3), laptops (16:10), desktops (16:9), ultrawides (21:9 / 32:9), and 4K.
 */
export function computeSplashViewportLayout(input: SplashViewportInput): SplashViewportLayout {
  const width = Math.max(200, input.width)
  const height = Math.max(200, input.height)
  const safeTop = Math.max(0, input.safeTop ?? 0)
  const safeBottom = Math.max(0, input.safeBottom ?? 0)
  const safeLeft = Math.max(0, input.safeLeft ?? 0)
  const safeRight = Math.max(0, input.safeRight ?? 0)

  const usableW = Math.max(180, width - safeLeft - safeRight)
  const usableH = Math.max(180, height - safeTop - safeBottom)
  const shortSide = Math.min(usableW, usableH)
  const aspect = usableW / usableH

  // Hard geometric safety cap: hero never clips and always retains generous margins
  const safeCapX = (usableW * 0.84) / HERO_SAFE_WIDTH
  const safeCapY = (usableH * 0.74) / HERO_SAFE_HEIGHT
  const safeCap = Math.min(safeCapX, safeCapY)

  // Smooth sub-linear optical icon size anchored at 390px phone -> ~114px icon,
  // growing gracefully to ~161px on 1280x800 laptop, ~186px on 1080p, ~259px on 4K.
  const compactLandscapeDamp =
    1 - 0.12 * smoothstep(520, 360, usableH) * smoothstep(1.35, 1.85, aspect)
  const targetIconPx = 114 * Math.pow(shortSide / 390, 0.48) * compactLandscapeDamp
  const targetScale = targetIconPx / LOTTIE_ICON_BASE_SIZE

  const stageScale = clamp(Math.min(safeCap, targetScale), MIN_STAGE_SCALE, MAX_STAGE_SCALE)

  // Subtle optical centering inside asymmetric safe-area insets (notches / gesture bars)
  const offsetX = Math.round(((safeLeft - safeRight) / 2) * 10) / 10
  const offsetY = Math.round(((safeTop - safeBottom) / 2) * 10) / 10

  // Aspect-adaptive full-viewport ambient aurora radii so neither 21:9/32:9 ultrawides
  // nor 22:9 ultra-tall phones ever show flat unlit wings or abrupt glow cutoffs.
  const wideFactor = smoothstep(1.1, 2.4, aspect)
  const tallFactor = smoothstep(0.85, 0.42, aspect)

  const ambientPrimaryRadiusX = Math.round(58 + wideFactor * 26 + tallFactor * 22)
  const ambientPrimaryRadiusY = Math.round(54 + tallFactor * 16 - wideFactor * 4)
  const ambientSecondaryRadiusX = Math.round(46 + wideFactor * 24 + tallFactor * 18)
  const ambientSecondaryRadiusY = Math.round(46 + tallFactor * 14)

  return {
    profile: classifySplashScreenProfile(width, height),
    stageScale: Math.round(stageScale * 10000) / 10000,
    iconPixelSize: Math.round(stageScale * LOTTIE_ICON_BASE_SIZE),
    offsetX,
    offsetY,
    ambientPrimaryRadiusX,
    ambientPrimaryRadiusY,
    ambientSecondaryRadiusX,
    ambientSecondaryRadiusY
  }
}
