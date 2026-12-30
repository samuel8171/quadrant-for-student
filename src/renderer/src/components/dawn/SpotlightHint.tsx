/**
 * Adapted from DawnUI (spotlight-hint: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/spotlight-hint.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import type { ReactNode } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { EASE, SettlingLoop, clamp, isReducedMotion, mix } from './springPhysics'

export interface SpotlightRect {
  x: number
  y: number
  w: number
  h: number
  /** Corner radius in px (auto-clamped to min(w/2, h/2)) */
  r: number
}

/** Build SVG rounded-rect subpath used inside an `evenodd` mask hole. */
export function buildRoundedRectPath(x: number, y: number, w: number, h: number, rRaw: number): string {
  const safeW = Math.max(0, w)
  const safeH = Math.max(0, h)
  const r = Math.min(Math.max(0, rRaw), safeW / 2, safeH / 2)
  const x2 = x + safeW
  const y2 = y + safeH
  return `M${(x + r).toFixed(2)} ${y.toFixed(2)}H${(x2 - r).toFixed(2)}A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x2.toFixed(2)} ${(y + r).toFixed(2)}V${(y2 - r).toFixed(2)}A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${(x2 - r).toFixed(2)} ${y2.toFixed(2)}H${(x + r).toFixed(2)}A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x.toFixed(2)} ${(y2 - r).toFixed(2)}V${(y + r).toFixed(2)}A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${(x + r).toFixed(2)} ${y.toFixed(2)}Z`
}

/**
 * Pure DawnUI `spotlight-hint` shrink-travel-expand iris interpolation:
 * contracts by `1 - 0.55 * sin(u * PI)` at midpoint u=0.5 while traveling from `from` -> `to`.
 */
export function interpolateSpotlightIris(
  from: SpotlightRect,
  to: SpotlightRect,
  uRaw: number
): SpotlightRect {
  const u = clamp(uRaw, 0, 1)
  if (u <= 0) return { ...from }
  if (u >= 1) return { ...to }
  const e = EASE.io(u)
  const iris = 1 - 0.55 * Math.sin(u * Math.PI)
  const cx = mix(from.x + from.w / 2, to.x + to.w / 2, e)
  const cy = mix(from.y + from.h / 2, to.y + to.h / 2, e)
  const w = mix(from.w, to.w, e) * iris
  const h = mix(from.h, to.h, e) * iris
  const r = mix(from.r, to.r, e) * iris
  return { x: cx - w / 2, y: cy - h / 2, w, h, r }
}

export interface SpotlightHintProps {
  /** Whether the spotlight overlay is visible */
  active: boolean
  /** Target rect in viewport coordinates (or null for dimmed full-backdrop step without cutout) */
  targetRect: SpotlightRect | null
  /** Extra padding around the target rect in px (default 6) */
  padding?: number
  /** Z-index for the backdrop & iris ring (allows raising above modals: e.g. 48/49 or 140/142) */
  zIndex?: number
  /** Allow clicks on the illuminated control inside the cutout to pass straight through (default true) */
  interactiveCutout?: boolean
  /** Called when user clicks the dimmed area outside the cutout (also triggers iris attention pulse) */
  onBackdropClick?: () => void
  /** Optional custom tooltip/card rendered above the overlay */
  children?: ReactNode
  /** Portal to document.body (default true) */
  portal?: boolean
  className?: string
}

/**
 * SVG `evenodd` spotlight mask with DawnUI's shrink-travel-expand iris morph (`1 - 0.55*sin(u*PI)`).
 * Clicking the dimmed backdrop pulses the iris toward the highlighted control; the illuminated cutout
 * remains directly pointer-interactive (four non-overlapping blocker strips surround the cutout so
 * clicks inside the hole hit the real DOM control directly!).
 */
export function SpotlightHint({
  active,
  targetRect,
  padding = 6,
  zIndex = 48,
  interactiveCutout = true,
  onBackdropClick,
  children,
  portal = true,
  className = ''
}: SpotlightHintProps): JSX.Element | null {
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800
  }))
  const dkPathRef = useRef<SVGPathElement>(null)
  const ringPathRef = useRef<SVGPathElement>(null)

  const curRectRef = useRef<SpotlightRect | null>(null)
  const tweenRef = useRef<{ from: SpotlightRect; to: SpotlightRect; t0: number; dur: number } | null>(null)
  const pulseStartRef = useRef<number>(-1)
  const loopRef = useRef<SettlingLoop | null>(null)

  const paddedTarget: SpotlightRect | null = targetRect
    ? {
        x: targetRect.x - padding,
        y: targetRect.y - padding,
        w: targetRect.w + padding * 2,
        h: targetRect.h + padding * 2,
        r: targetRect.r + Math.min(padding, 6)
      }
    : null

  const paintSvg = useCallback(
    (rect: SpotlightRect | null, nowSec: number) => {
      const vw = viewport.w
      const vh = viewport.h
      const outer = `M-2 -2H${vw + 2}V${vh + 2}H-2Z`
      if (!rect) {
        dkPathRef.current?.setAttribute('d', outer)
        ringPathRef.current?.setAttribute('d', '')
        return
      }
      let scale = 1
      if (pulseStartRef.current >= 0) {
        const pu = clamp((nowSec - pulseStartRef.current) / 0.45, 0, 1)
        scale = 1 + 0.14 * Math.sin(pu * Math.PI)
        if (pu >= 1) pulseStartRef.current = -1
      }
      const cx = rect.x + rect.w / 2
      const cy = rect.y + rect.h / 2
      const w = rect.w * scale
      const h = rect.h * scale
      const hole = buildRoundedRectPath(cx - w / 2, cy - h / 2, w, h, rect.r * scale)
      dkPathRef.current?.setAttribute('d', outer + hole)
      ringPathRef.current?.setAttribute('d', hole)
    },
    [viewport.w, viewport.h]
  )

  useEffect(() => {
    if (!active) return
    const onResize = (): void => {
      setViewport({ w: window.innerWidth, h: window.innerHeight })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [active])

  useEffect(() => {
    if (!active) {
      curRectRef.current = null
      tweenRef.current = null
      pulseStartRef.current = -1
      return
    }
    const driver = new SettlingLoop((_dt, nowSec) => {
      const tw = tweenRef.current
      if (tw) {
        const u = clamp((nowSec - tw.t0) / tw.dur, 0, 1)
        const next = interpolateSpotlightIris(tw.from, tw.to, u)
        curRectRef.current = next
        paintSvg(next, nowSec)
        if (u >= 1) {
          curRectRef.current = tw.to
          tweenRef.current = null
        }
        return Boolean(tweenRef.current) || pulseStartRef.current >= 0
      }
      if (pulseStartRef.current >= 0) {
        paintSvg(curRectRef.current, nowSec)
        return pulseStartRef.current >= 0
      }
      return false
    })
    loopRef.current = driver
    return () => {
      driver.dispose()
      loopRef.current = null
    }
  }, [active, paintSvg])

  const targetKey = paddedTarget
    ? `${paddedTarget.x.toFixed(1)},${paddedTarget.y.toFixed(1)},${paddedTarget.w.toFixed(1)},${paddedTarget.h.toFixed(1)},${paddedTarget.r.toFixed(1)}`
    : 'none'

  useEffect(() => {
    if (!active) return
    const nowSec = performance.now() / 1000
    if (!paddedTarget) {
      curRectRef.current = null
      tweenRef.current = null
      paintSvg(null, nowSec)
      return
    }
    const prev = curRectRef.current
    if (!prev || isReducedMotion()) {
      curRectRef.current = paddedTarget
      tweenRef.current = null
      paintSvg(paddedTarget, nowSec)
      return
    }
    // Only run full shrink-travel-expand morph when moving meaningfully; small scroll/resize adjustments snap cleanly
    const dist = Math.hypot(
      prev.x + prev.w / 2 - (paddedTarget.x + paddedTarget.w / 2),
      prev.y + prev.h / 2 - (paddedTarget.y + paddedTarget.h / 2)
    )
    const sizeDiff = Math.abs(prev.w - paddedTarget.w) + Math.abs(prev.h - paddedTarget.h)
    if (dist < 18 && sizeDiff < 18) {
      curRectRef.current = paddedTarget
      tweenRef.current = null
      paintSvg(paddedTarget, nowSec)
      return
    }
    tweenRef.current = { from: prev, to: paddedTarget, t0: nowSec, dur: 0.56 }
    loopRef.current?.wake()
  }, [active, targetKey, paintSvg]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!active) return null

  const triggerDarkClick = (): void => {
    if (!isReducedMotion() && curRectRef.current) {
      pulseStartRef.current = performance.now() / 1000
      loopRef.current?.wake()
    }
    onBackdropClick?.()
  }

  // Four non-overlapping click-shield strips leave the cutout 100% live and pointer-interactive
  const hole = paddedTarget
  const topH = hole ? Math.max(0, hole.y) : viewport.h
  const botTop = hole ? Math.min(viewport.h, hole.y + hole.h) : viewport.h
  const leftW = hole ? Math.max(0, hole.x) : 0
  const rightLeft = hole ? Math.min(viewport.w, hole.x + hole.w) : viewport.w

  const overlay = (
    <div
      className={`dawn-sp-root${className ? ` ${className}` : ''}`}
      style={{ zIndex }}
      aria-hidden={children ? undefined : 'true'}
    >
      <svg
        className="dawn-sp-svg"
        width={viewport.w}
        height={viewport.h}
        viewBox={`0 0 ${viewport.w} ${viewport.h}`}
        aria-hidden="true"
      >
        <path ref={dkPathRef} className="dawn-sp-dk" />
        <path ref={ringPathRef} className="dawn-sp-ring" />
      </svg>

      {interactiveCutout && hole ? (
        <>
          <div
            className="dawn-sp-shield"
            style={{ top: 0, left: 0, right: 0, height: topH }}
            onClick={triggerDarkClick}
          />
          <div
            className="dawn-sp-shield"
            style={{ top: botTop, left: 0, right: 0, bottom: 0 }}
            onClick={triggerDarkClick}
          />
          <div
            className="dawn-sp-shield"
            style={{ top: topH, left: 0, width: leftW, height: Math.max(0, botTop - topH) }}
            onClick={triggerDarkClick}
          />
          <div
            className="dawn-sp-shield"
            style={{ top: topH, left: rightLeft, right: 0, height: Math.max(0, botTop - topH) }}
            onClick={triggerDarkClick}
          />
        </>
      ) : (
        <div
          className="dawn-sp-shield"
          style={{ inset: 0 }}
          onClick={triggerDarkClick}
        />
      )}

      {children}
    </div>
  )

  if (portal && typeof document !== 'undefined') {
    return createPortal(overlay, document.body)
  }
  return overlay
}

export default SpotlightHint
