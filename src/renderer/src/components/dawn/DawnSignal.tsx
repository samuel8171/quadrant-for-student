/**
 * Adapted from DawnUI (dawn-signal: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/dawn-signal.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useEffect, useRef } from 'react'
import { TAU, clamp, isReducedMotion, smoothstep } from './springPhysics'

export interface DawnSignalDot {
  /** Unit sphere X */
  a: number
  /** Unit sphere Y */
  b: number
  /** Unit sphere Z */
  c: number
  /** Deterministic jitter in [-0.5, 0.5] */
  j: number
}

/** Deterministic golden-angle Fibonacci lattice sphere adapted from DawnUI `dawn-signal`. */
export function buildDawnSignalDots(count = 680): DawnSignalDot[] {
  const n = Math.max(1, Math.floor(count))
  const dots: DawnSignalDot[] = new Array(n)
  for (let i = 0; i < n; i += 1) {
    const v = ((i + 0.5) * 2) / n - 1
    const angle = i * 2.399963
    const r = Math.sqrt(Math.max(0, 1 - v * v))
    // Deterministic pseudo-random jitter so SSR/test renders match cleanly
    const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453
    const j = (s - Math.floor(s)) - 0.5
    dots[i] = {
      a: r * Math.cos(angle),
      b: v,
      c: r * Math.sin(angle),
      j
    }
  }
  return dots
}

export interface ProjectedSignalDot {
  x: number
  y: number
  z: number
  band: number
  radius: number
  alpha: number
}

/** Project one 3D Fibonacci-sphere particle onto 2D canvas coordinates with DawnUI wave modulation. */
export function projectDawnSignalDot(
  dot: DawnSignalDot,
  opts: {
    cx: number
    cy: number
    baseRadius: number
    turn: number
    tilt: number
    timeMs: number
    reveal: number
  }
): ProjectedSignalDot {
  const ca = Math.cos(opts.turn)
  const sa = Math.sin(opts.turn)
  const cb = Math.cos(opts.tilt)
  const sb = Math.sin(opts.tilt)

  const u = dot.a * ca - dot.c * sa
  const v = dot.a * sa + dot.c * ca
  const b = dot.b * cb - v * sb
  const z = dot.b * sb + v * cb

  const band = Math.sin(7 * b + u * 3 + opts.timeMs * 0.0018 + z * 3)
  const easedReveal = smoothstep(0, 1, opts.reveal)
  const rScale = 0.62 + 0.38 * easedReveal
  const r = (opts.baseRadius + 7.5 * band + Math.cos(opts.timeMs * 0.002) * 4.5) * rScale
  const x = opts.cx + u * r
  const y = opts.cy + b * r
  const k = 0.76 + 0.35 * z + 0.24 * band + 0.29 * dot.j
  const radius = Math.max(0.55, k * 1.45)
  const alpha = clamp(k * 0.88 * easedReveal, 0, 0.96)

  return { x, y, z, band, radius, alpha }
}

export interface DawnSignalProps {
  /** Whether the particle sphere should emerge and animate continuously (e.g. Pomodoro running). */
  active: boolean
  /** Color tone aligned with Work (warm dawn gold) vs Rest (serene morning sky-teal). */
  tone?: 'work' | 'rest'
  /** Logical canvas square size in CSS pixels. */
  size?: number
  className?: string
}

const PALETTES = {
  work: {
    hi: '#f59e0b',
    mid: '#ea8a2e',
    lo: '#c26b17',
    haloInner: 'rgba(245, 166, 35, 0.16)',
    haloMid: 'rgba(234, 138, 46, 0.09)',
    haloOuter: 'rgba(234, 138, 46, 0)'
  },
  rest: {
    hi: '#38bdf8',
    mid: '#0ea5e9',
    lo: '#0f766e',
    haloInner: 'rgba(56, 189, 248, 0.15)',
    haloMid: 'rgba(15, 118, 110, 0.08)',
    haloOuter: 'rgba(14, 165, 233, 0)'
  }
} as const

/**
 * Light-theme ambient Dawn Signal particle sphere adapted from DawnUI `dawn-signal`.
 * Naturally blooms from behind the Pomodoro dial when `active` becomes true, spins continuously
 * while running, and smoothly retracts to 0% CPU when paused/idle/hidden/reduced-motion.
 */
export function DawnSignal({
  active,
  tone = 'work',
  size = 520,
  className = ''
}: DawnSignalProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dotsRef = useRef<DawnSignalDot[] | null>(null)
  const activeRef = useRef(active)
  const toneRef = useRef(tone)
  activeRef.current = active
  toneRef.current = tone

  const stateRef = useRef({
    turn: 0.2,
    tilt: 0.26,
    reveal: 0,
    rafId: 0,
    lastMs: 0
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!dotsRef.current) dotsRef.current = buildDawnSignalDots(680)

    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const cx = size / 2
    const cy = size / 2
    const baseRadius = size * 0.365
    const dots = dotsRef.current
    const st = stateRef.current

    const drawFrame = (nowMs: number, dtSec: number): boolean => {
      const reduced = isReducedMotion()
      const targetReveal = activeRef.current ? 1 : 0
      if (reduced) {
        st.reveal = targetReveal
      } else {
        const rate = targetReveal > st.reveal ? 1.15 : 1.8
        st.reveal += clamp(targetReveal - st.reveal, -dtSec * rate, dtSec * rate)
      }

      if (!reduced && st.reveal > 0.002) {
        st.turn += 0.32 * dtSec
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size, size)

      if (st.reveal <= 0.002) {
        st.reveal = 0
        return false
      }

      const pal = PALETTES[toneRef.current]
      const eased = smoothstep(0, 1, st.reveal)

      // Soft ambient dawn halo behind the dial
      const halo = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.46)
      halo.addColorStop(0, pal.haloInner)
      halo.addColorStop(0.62, pal.haloMid)
      halo.addColorStop(1, pal.haloOuter)
      ctx.globalAlpha = eased
      ctx.fillStyle = halo
      ctx.fillRect(0, 0, size, size)

      // Normal source-over compositing so luminous amber/sky particles stay crisp on light canvas
      ctx.globalCompositeOperation = 'source-over'
      for (let i = 0; i < dots.length; i += 1) {
        const p = projectDawnSignalDot(dots[i], {
          cx,
          cy,
          baseRadius,
          turn: st.turn,
          tilt: st.tilt,
          timeMs: nowMs,
          reveal: st.reveal
        })
        if (p.alpha <= 0.02) continue
        ctx.fillStyle = p.band > 0.62 ? pal.hi : p.band > -0.32 ? pal.mid : pal.lo
        ctx.globalAlpha = p.alpha
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.radius, 0, TAU)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      // Keep animating while active or while retracting back to 0 (halt immediately under reduced motion)
      if (reduced) return false
      return activeRef.current || st.reveal > 0.002
    }

    const tick = (nowMs: number): void => {
      st.rafId = 0
      if (typeof document !== 'undefined' && document.hidden) {
        st.lastMs = 0
        return
      }
      const dt = st.lastMs ? clamp((nowMs - st.lastMs) / 1000, 0, 0.05) : 1 / 60
      st.lastMs = nowMs
      const keepGoing = drawFrame(nowMs, dt)
      if (keepGoing) {
        st.rafId = requestAnimationFrame(tick)
      } else {
        st.lastMs = 0
      }
    }

    const startLoop = (): void => {
      if (st.rafId) return
      if (typeof document !== 'undefined' && document.hidden) return
      st.lastMs = 0
      st.rafId = requestAnimationFrame(tick)
    }

    const onVis = (): void => {
      if (document.hidden) {
        if (st.rafId) {
          cancelAnimationFrame(st.rafId)
          st.rafId = 0
        }
        st.lastMs = 0
      } else if (activeRef.current || st.reveal > 0.002) {
        startLoop()
      }
    }

    document.addEventListener('visibilitychange', onVis)
    if (active || st.reveal > 0.002) {
      startLoop()
    } else {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size, size)
    }

    return () => {
      document.removeEventListener('visibilitychange', onVis)
      if (st.rafId) {
        cancelAnimationFrame(st.rafId)
        st.rafId = 0
      }
      st.lastMs = 0
    }
  }, [active, tone, size])

  return (
    <canvas
      ref={canvasRef}
      className={`dawn-signal-canvas${active ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  )
}

export default DawnSignal
