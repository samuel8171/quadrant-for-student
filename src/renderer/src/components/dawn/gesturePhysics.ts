/**
 * Adapted from DawnUI (kit/dim & kit/w7: https://github.com/csuyincs-creator/dawnui)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

export type SpringPreset = readonly [stiffness: number, damping: number]

export const SPRING_SNAP: SpringPreset = [420, 34]
export const SPRING_LIVE: SpringPreset = [240, 17]
export const SPRING_SOFT: SpringPreset = [110, 19]

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export const EASE = {
  /** Minimum-jerk smooth curve (t^3 * (10 - 15t + 6t^2)) */
  mj: (t: number): number => {
    const u = clamp(t, 0, 1)
    return u * u * u * (10 + u * (-15 + 6 * u))
  },
  /** Cubic ease-in-out */
  io: (t: number): number => {
    const u = clamp(t, 0, 1)
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
  },
  /** Cubic ease-out */
  out: (t: number): number => {
    const u = clamp(t, 0, 1)
    return 1 - Math.pow(1 - u, 3)
  }
} as const

/**
 * Checks whether reduced motion is active via OS preference or Quadrant's
 * `html[data-motion-mode='reduced']` attribute. Safe in SSR/Node tests.
 */
export function isReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (document.documentElement?.getAttribute('data-motion-mode') === 'reduced') return true
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  return false
}

/**
 * DawnUI `kit/dim` fixed-substep Euler spring (h <= 0.004s).
 */
export class DimSpring {
  x: number
  to: number
  v: number
  k: number
  d: number

  constructor(initial: number, preset: SpringPreset = SPRING_LIVE) {
    this.x = initial
    this.to = initial
    this.v = 0
    this.k = preset[0]
    this.d = preset[1]
  }

  get rest(): boolean {
    return Math.abs(this.x - this.to) < 0.002 && Math.abs(this.v) < 0.002
  }

  set(target: number): this {
    this.to = target
    return this
  }

  snap(value: number): this {
    this.x = value
    this.to = value
    this.v = 0
    return this
  }

  tune(k: number, d: number): this {
    this.k = k
    this.d = d
    return this
  }

  step(dt: number, reduced = false): boolean {
    if (reduced) {
      this.x = this.to
      this.v = 0
      return false
    }
    const clampedDt = Math.min(Math.max(dt, 0), 0.05)
    if (clampedDt <= 0) return !this.rest
    const n = Math.max(1, Math.ceil(clampedDt / 0.004))
    const h = clampedDt / n
    let { x, v } = this
    const { to, k, d } = this
    for (let i = 0; i < n; i++) {
      const a = -k * (x - to) - d * v
      v += a * h
      x += v * h
    }
    this.x = x
    this.v = v
    if (this.rest) {
      this.x = this.to
      this.v = 0
      return false
    }
    return true
  }
}

/**
 * DawnUI `kit/w7` UIKit/SwiftUI response + dampingRatio spring (240Hz substep).
 */
export class W7Spring {
  x: number
  toVal: number
  vel: number
  k: number
  c: number

  constructor(initial: number, response = 0.35, dampingRatio = 0.85) {
    this.x = initial
    this.toVal = initial
    this.vel = 0
    this.k = 0
    this.c = 0
    this.tune(response, dampingRatio)
  }

  get rest(): boolean {
    return Math.abs(this.x - this.toVal) < 0.001 && Math.abs(this.vel) < 0.001
  }

  tune(response: number, dampingRatio: number): this {
    const r = Math.max(0.02, response)
    const omega = (2 * Math.PI) / r
    this.k = omega * omega
    this.c = 2 * dampingRatio * omega
    return this
  }

  to(target: number): this {
    this.toVal = target
    return this
  }

  jump(value: number): this {
    this.x = value
    this.toVal = value
    this.vel = 0
    return this
  }

  step(dt: number, reduced = false): boolean {
    if (reduced) {
      this.x = this.toVal
      this.vel = 0
      return false
    }
    const clampedDt = Math.min(Math.max(dt, 0), 0.05)
    if (clampedDt <= 0) return !this.rest
    const n = Math.max(1, Math.ceil(clampedDt * 240))
    const h = clampedDt / n
    let { x, vel } = this
    const { toVal, k, c } = this
    for (let i = 0; i < n; i++) {
      const a = -k * (x - toVal) - c * vel
      vel += a * h
      x += vel * h
    }
    this.x = x
    this.vel = vel
    if (this.rest) {
      this.x = this.toVal
      this.vel = 0
      return false
    }
    return true
  }
}

export interface TrackSample {
  x: number
  y: number
  t: number
}

/**
 * 6-sample pointer velocity tracker (80ms lookback window, seconds-based timestamps).
 */
export class Track {
  private samples: TrackSample[] = []
  private readonly maxSamples = 6

  reset(x?: number, y?: number, t?: number): void {
    this.samples = []
    if (x !== undefined && y !== undefined) {
      this.add(x, y, t)
    }
  }

  add(x: number, y: number, t?: number): void {
    const timeSec = t !== undefined ? t : nowSec()
    this.samples.push({ x, y, t: timeSec })
    if (this.samples.length > this.maxSamples) {
      this.samples.shift()
    }
  }

  vel(): { x: number; y: number } {
    const len = this.samples.length
    if (len < 2) return { x: 0, y: 0 }
    const last = this.samples[len - 1]
    let ref = this.samples[0]
    for (let i = len - 2; i >= 0; i--) {
      if (last.t - this.samples[i].t <= 0.08) {
        ref = this.samples[i]
      } else {
        break
      }
    }
    const dt = Math.max(0.016, last.t - ref.t)
    return {
      x: (last.x - ref.x) / dt,
      y: (last.y - ref.y) / dt
    }
  }
}

function nowSec(): number {
  return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000
}

/**
 * 160ms deceleration projection for fling targeting (DawnUI `kit/dim`).
 */
export function project(v: number): number {
  return v * 0.16
}

/**
 * Rubber-band resistance outside `[lo, hi]` (DawnUI `kit/dim`).
 */
export function rubber(x: number, lo: number, hi: number, k = 0.35): number {
  if (x < lo) return lo - ((lo - x) * k) / (1 + (lo - x) * 0.02)
  if (x > hi) return hi + ((x - hi) * k) / (1 + (x - hi) * 0.02)
  return x
}

/**
 * Dynamic elevation shadow string for lifted cards (DawnUI `kit/dim`).
 */
export function elev(level: number): string {
  const t = clamp(level, 0, 1.4)
  const y1 = (0.4 + 7 * t).toFixed(2)
  const b1 = (1 + 16 * t).toFixed(2)
  const a1 = (0.28 + 0.3 * t).toFixed(3)
  const y2 = (0.3 + 1.2 * t).toFixed(2)
  const b2 = (0.8 + 2.4 * t).toFixed(2)
  const a2 = (0.45 - 0.2 * t).toFixed(3)
  const insetA = (0.05 + 0.05 * t).toFixed(3)
  return `0 ${y1}px ${b1}px rgba(0,0,0,${a1}), 0 ${y2}px ${b2}px rgba(0,0,0,${a2}), inset 0 0.75px 0 rgba(255,255,255,${insetA})`
}

export interface SpringLoopHandle {
  /** Wakes the rAF loop if not already running. */
  wake: () => void
  /** Permanently cancels rAF and detaches visibility listener. */
  destroy: () => void
  readonly running: boolean
}

/**
 * Creates a self-stopping `requestAnimationFrame` loop that:
 * - Runs `onFrame(dtSec, nowSec)` while it returns `true` (active/unsettled)
 * - Auto-stops immediately once `onFrame` returns `false` (zero idle rAF!)
 * - Pauses automatically when `document.hidden` becomes `true` and resumes cleanly on wake.
 */
export function createSpringLoop(onFrame: (dtSec: number, nowSec: number) => boolean): SpringLoopHandle {
  let rafId: number | null = null
  let lastMs = 0
  let destroyed = false
  let wantRun = false

  const tick = (ms: number): void => {
    rafId = null
    if (destroyed) return
    if (typeof document !== 'undefined' && document.hidden) {
      lastMs = 0
      return
    }
    const dt = lastMs > 0 ? Math.min((ms - lastMs) / 1000, 0.05) : 1 / 60
    lastMs = ms
    const keepGoing = onFrame(dt, ms / 1000)
    if (keepGoing && !destroyed) {
      wantRun = true
      rafId = window.requestAnimationFrame(tick)
    } else {
      wantRun = false
      lastMs = 0
    }
  }

  const wake = (): void => {
    if (destroyed || typeof window === 'undefined') return
    wantRun = true
    if (typeof document !== 'undefined' && document.hidden) return
    if (rafId === null) {
      lastMs = 0
      rafId = window.requestAnimationFrame(tick)
    }
  }

  const handleVisibility = (): void => {
    if (destroyed) return
    if (typeof document !== 'undefined' && document.hidden) {
      if (rafId !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      lastMs = 0
    } else if (wantRun) {
      wake()
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility)
  }

  return {
    wake,
    destroy: () => {
      destroyed = true
      wantRun = false
      if (rafId !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility)
      }
    },
    get running(): boolean {
      return rafId !== null
    }
  }
}

/* ---------- Pure Gesture Math Helpers (shared by components & unit tests) ---------- */

/**
 * Selects the nearest resting detent for `BottomSheet10` given current height,
 * vertical pointer velocity (`vy < 0` = upward flick -> taller sheet), and sorted detents.
 */
export function selectBottomSheetDetent(
  currentHeight: number,
  velocityY: number,
  detents: readonly number[]
): { index: number; height: number } {
  if (detents.length === 0) return { index: 0, height: currentHeight }
  const aim = currentHeight - project(velocityY)
  let bestIdx = 0
  let bestDist = Math.abs(detents[0] - aim)
  for (let i = 1; i < detents.length; i++) {
    const dist = Math.abs(detents[i] - aim)
    if (dist < bestDist) {
      bestDist = dist
      bestIdx = i
    }
  }
  return { index: bestIdx, height: detents[bestIdx] }
}

export type SwipeOutcome = 'full-left' | 'open-left' | 'open-right' | 'closed'

export interface SwipeEvaluateParams {
  offsetX: number
  velocityX: number
  openLeftWidth: number
  fullLeftThreshold: number
  canFullLeft: boolean
  openRightWidth?: number
  hasRightActions?: boolean
  flickVelocity?: number
}

/**
 * Determines final state on release for `SwipeActions`.
 */
export function evaluateSwipeOutcome(params: SwipeEvaluateParams): SwipeOutcome {
  const {
    offsetX,
    velocityX,
    openLeftWidth,
    fullLeftThreshold,
    canFullLeft,
    openRightWidth = 0,
    hasRightActions = false,
    flickVelocity = 340
  } = params

  if (offsetX < 0) {
    const reveal = -offsetX
    if (canFullLeft && (reveal >= fullLeftThreshold || (reveal >= openLeftWidth * 0.85 && velocityX < -flickVelocity * 2.1))) {
      return 'full-left'
    }
    if (openLeftWidth > 0 && (reveal >= openLeftWidth * 0.5 || velocityX < -flickVelocity)) {
      return 'open-left'
    }
    return 'closed'
  }

  if (offsetX > 0 && hasRightActions && openRightWidth > 0) {
    if (offsetX >= openRightWidth * 0.5 || velocityX > flickVelocity) {
      return 'open-right'
    }
  }

  return 'closed'
}

/**
 * Pull-to-dismiss decision for `PageStack` / `ZoomInto` / `NoticeStack`.
 */
export function evaluateDismissGesture(
  dragDistance: number,
  velocity: number,
  thresholdDistance: number,
  velocityThreshold = 320
): boolean {
  return dragDistance >= thresholdDistance || (dragDistance > 12 && velocity >= velocityThreshold)
}

/**
 * Computes continuous optical index, lens offset, and per-item magnification
 * for `PrismDock` (`scale = 1 + 0.2 * clamp(1 - |n - i|, 0, 1)`).
 */
export function computePrismLensState(
  pointerX: number,
  padLeft: number,
  slotWidth: number,
  itemCount: number
): {
  continuousIndex: number
  snapIndex: number
  lensTranslateX: number
  counterTranslateX: number
  scales: number[]
} {
  if (itemCount <= 0 || slotWidth <= 0) {
    return {
      continuousIndex: 0,
      snapIndex: 0,
      lensTranslateX: 0,
      counterTranslateX: 0,
      scales: []
    }
  }
  const continuousIndex = clamp((pointerX - padLeft - slotWidth / 2) / slotWidth, 0, itemCount - 1)
  const snapIndex = clamp(Math.floor((pointerX - padLeft) / slotWidth), 0, itemCount - 1)
  const lensTranslateX = continuousIndex * slotWidth
  const counterTranslateX = -lensTranslateX
  const scales: number[] = []
  for (let i = 0; i < itemCount; i++) {
    scales.push(1 + 0.2 * clamp(1 - Math.abs(continuousIndex - i), 0, 1))
  }
  return { continuousIndex, snapIndex, lensTranslateX, counterTranslateX, scales }
}

/**
 * One-stroke range painting with backtrack for `SwipeCheck`.
 * Rows outside `[min(anchor, current), max(anchor, current)]` revert to their exact `orig` state.
 */
export function applySwipeCheckRange(
  orig: readonly boolean[],
  anchor: number,
  current: number,
  targetValue: boolean
): boolean[] {
  const lo = Math.min(anchor, current)
  const hi = Math.max(anchor, current)
  return orig.map((prev, idx) => (idx >= lo && idx <= hi ? targetValue : prev))
}
