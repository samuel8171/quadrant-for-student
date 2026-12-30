/**
 * Adapted from DawnUI (kit/dim & kit/w7: https://github.com/csuyincs-creator/dawnui)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

export const TAU = Math.PI * 2

export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v))
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t
export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

export const EASE = {
  /** Minimum-jerk hand curve */
  mj: (t: number): number => t * t * t * (10 + t * (-15 + 6 * t)),
  in: (t: number): number => t * t * t,
  out: (t: number): number => 1 - Math.pow(1 - t, 3),
  io: (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  lin: (t: number): number => t
}

/** Check whether user prefers reduced motion via OS media query or Quadrant motion setting. */
export function isReducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset.motionMode === 'reduced') {
    return true
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  return false
}

export type SpringPreset = readonly [number, number]
export const SPRING_SNAP: SpringPreset = [420, 34]
export const SPRING_LIVE: SpringPreset = [240, 17]
export const SPRING_SOFT: SpringPreset = [110, 19]

/**
 * Stiffness/damping spring from DawnUI `kit/dim`.
 * Substepped at <= 4ms (250Hz) for numerical stability across frame rates.
 */
export class DimSpring {
  k: number
  d: number
  v = 0
  x: number
  to: number

  constructor(initial: number, k = 170, d = 26) {
    this.k = k
    this.d = d
    this.x = initial
    this.to = initial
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

  step(dt: number, reduced = false): number {
    if (reduced) return this.snap(this.to).x
    if (this.rest) {
      this.x = this.to
      this.v = 0
      return this.x
    }
    const clampedDt = clamp(dt, 0, 0.05)
    const steps = Math.max(1, Math.ceil(clampedDt / 0.004))
    const h = clampedDt / steps
    for (let i = 0; i < steps; i++) {
      const a = -this.k * (this.x - this.to) - this.d * this.v
      this.v += a * h
      this.x += this.v * h
    }
    if (this.rest) {
      this.x = this.to
      this.v = 0
    }
    return this.x
  }

  get rest(): boolean {
    return Math.abs(this.x - this.to) < 0.002 && Math.abs(this.v) < 0.002
  }
}

export function createSpring(initial: number, preset: SpringPreset = SPRING_LIVE): DimSpring {
  return new DimSpring(initial, preset[0], preset[1])
}

/**
 * UIKit / SwiftUI response + damping-ratio spring from DawnUI `kit/w7`.
 */
export class W7Spring {
  v: number
  t: number
  vel = 0
  k = 0
  c = 0

  constructor(initial = 0, response = 0.35, damping = 0.82) {
    this.v = initial
    this.t = initial
    this.tune(response, damping)
  }

  tune(response: number, damping: number): this {
    this.k = (TAU / response) ** 2
    this.c = (2 * damping * TAU) / response
    return this
  }

  to(target: number, velocity?: number): this {
    this.t = target
    if (velocity !== undefined) this.vel = velocity
    return this
  }

  jump(value: number): this {
    this.v = value
    this.t = value
    this.vel = 0
    return this
  }

  step(dt: number, reduced = false): number {
    if (reduced) return this.jump(this.t).v
    if (this.rest) return this.v
    const clampedDt = clamp(dt, 0, 0.05)
    const steps = Math.max(1, Math.ceil(clampedDt * 240))
    const h = clampedDt / steps
    for (let i = 0; i < steps; i++) {
      this.vel += (-this.k * (this.v - this.t) - this.c * this.vel) * h
      this.v += this.vel * h
    }
    const eps = Math.max(1, Math.abs(this.t)) * 2e-4
    if (Math.abs(this.v - this.t) < eps && Math.abs(this.vel) < eps * 10) {
      this.v = this.t
      this.vel = 0
    }
    return this.v
  }

  get rest(): boolean {
    return this.v === this.t && this.vel === 0
  }
}

/** 6-point velocity tracker over an 80ms trailing window (px/s). */
export class VelocityTrack {
  private pts: Array<{ x: number; y: number; t: number }> = []

  push(x: number, y: number, tSec: number): void {
    this.pts.push({ x, y, t: tSec })
    while (this.pts.length > 6) this.pts.shift()
  }

  reset(): void {
    this.pts = []
  }

  vel(): { x: number; y: number } {
    if (this.pts.length < 2) return { x: 0, y: 0 }
    const last = this.pts[this.pts.length - 1]
    let ref = this.pts[0]
    for (const p of this.pts) {
      if (last.t - p.t <= 0.08) {
        ref = p
        break
      }
    }
    const dt = Math.max(0.016, last.t - ref.t)
    return { x: (last.x - ref.x) / dt, y: (last.y - ref.y) / dt }
  }
}

/** 160ms deceleration projection for flick snap targeting. */
export const projectVelocity = (v: number): number => v * 0.16

/** Asymptotic rubber-band clamp past [lo, hi]. */
export function rubberBand(x: number, lo: number, hi: number, k = 0.35): number {
  if (x < lo) return lo - ((lo - x) * k) / (1 + (lo - x) * 0.02)
  if (x > hi) return hi + ((x - hi) * k) / (1 + (x - hi) * 0.02)
  return x
}

/**
 * On-demand requestAnimationFrame driver that automatically halts once `onFrame` returns `false`
 * (all springs settled) and pauses cleanly whenever `document.hidden` becomes true.
 */
export class SettlingLoop {
  private rafId = 0
  private lastMs = 0
  private active = false
  private onFrame: (dtSec: number, nowSec: number) => boolean
  private boundVis: () => void

  constructor(onFrame: (dtSec: number, nowSec: number) => boolean) {
    this.onFrame = onFrame
    this.boundVis = () => {
      if (typeof document === 'undefined') return
      if (document.hidden) {
        this.pauseRaf()
      } else if (this.active && !this.rafId) {
        this.lastMs = 0
        this.rafId = requestAnimationFrame(this.tick)
      }
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.boundVis)
    }
  }

  private tick = (nowMs: number): void => {
    this.rafId = 0
    if (!this.active || (typeof document !== 'undefined' && document.hidden)) return
    const dt = this.lastMs ? clamp((nowMs - this.lastMs) / 1000, 0, 0.05) : 1 / 60
    this.lastMs = nowMs
    const keepRunning = this.onFrame(dt, nowMs / 1000)
    if (keepRunning && this.active) {
      this.rafId = requestAnimationFrame(this.tick)
    } else {
      this.active = false
      this.lastMs = 0
    }
  }

  private pauseRaf(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
    this.lastMs = 0
  }

  wake(): void {
    if (typeof window === 'undefined') return
    this.active = true
    if (typeof document !== 'undefined' && document.hidden) return
    if (!this.rafId) {
      this.lastMs = 0
      this.rafId = requestAnimationFrame(this.tick)
    }
  }

  stop(): void {
    this.active = false
    this.pauseRaf()
  }

  dispose(): void {
    this.stop()
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundVis)
    }
  }
}
