/**
 * Adapted from DawnUI (elastic-tabs: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/elastic-tabs.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import {
  DimSpring,
  SettlingLoop,
  VelocityTrack,
  clamp,
  isReducedMotion,
  projectVelocity,
  rubberBand
} from './springPhysics'

export interface ElasticTabItem<T extends string = string> {
  value: T
  label: ReactNode
  disabled?: boolean
  title?: string
  className?: string
  dataTutorialId?: string
  dataTestId?: string
  dataGlassControl?: string
  ariaLabel?: string
}

export interface ElasticTabsProps<T extends string = string> {
  items: readonly ElasticTabItem<T>[]
  value: T
  onChange: (value: T) => void
  /**
   * Accessibility semantics:
   * - 'tab': role="tablist" + role="tab" + aria-selected
   * - 'pressed': role="group" + aria-pressed (preserves Quadrant responsiveLayout & motionSettings tests)
   * - 'radio': role="radiogroup" + role="radio" + aria-checked (preserves NightCheckSection semantics)
   */
  semantics?: 'tab' | 'pressed' | 'radio'
  size?: 'sm' | 'md' | 'lg'
  /**
   * 'pill' (default): full capsule segmented control.
   * 'rounded': rounded-square segmented control matching concentric outer header cards
   * (inner radius = outer radius - padding).
   */
  shape?: 'pill' | 'rounded'
  fullWidth?: boolean
  className?: string
  ariaLabel?: string
  dataTutorialId?: string
  dataTestId?: string
  /** Optional click handler modifier (e.g. stopPropagation inside Quadrant canvas bubbles) */
  stopPropagation?: boolean
}

export interface TabRect {
  left: number
  width: number
}

/**
 * Interpolate pill `[left, right]` span from a continuous fractional tab index `u`,
 * supporting variable-width tabs and gentle elastic overshoot past `[0, n - 1]`.
 */
export function interpolateTabSpan(rects: readonly TabRect[], u: number): { left: number; right: number } {
  const n = rects.length
  if (n === 0) return { left: 0, right: 0 }
  if (n === 1) return { left: rects[0].left, right: rects[0].left + rects[0].width }

  if (u <= 0) {
    const r0 = rects[0]
    const shift = u * Math.min(r0.width, 44) * 0.45
    return { left: r0.left + shift, right: r0.left + r0.width + shift * 0.55 }
  }
  if (u >= n - 1) {
    const last = rects[n - 1]
    const over = u - (n - 1)
    const shift = over * Math.min(last.width, 44) * 0.45
    return { left: last.left + shift * 0.55, right: last.left + last.width + shift }
  }

  const i = Math.floor(u)
  const frac = u - i
  const r0 = rects[i]
  const r1 = rects[Math.min(n - 1, i + 1)]
  const l0 = r0.left
  const l1 = r1.left
  const e0 = r0.left + r0.width
  const e1 = r1.left + r1.width
  return {
    left: l0 + (l1 - l0) * frac,
    right: e0 + (e1 - e0) * frac
  }
}

/** Map a local X coordinate inside the tab stage to a continuous fractional tab index. */
function xToContinuousIndex(rects: readonly TabRect[], localX: number): number {
  const n = rects.length
  if (n <= 1) return 0
  const centers = rects.map((r) => r.left + r.width / 2)
  if (localX <= centers[0]) {
    const step = Math.max(24, centers[1] - centers[0])
    return (localX - centers[0]) / step
  }
  if (localX >= centers[n - 1]) {
    const step = Math.max(24, centers[n - 1] - centers[n - 2])
    return n - 1 + (localX - centers[n - 1]) / step
  }
  for (let i = 0; i < n - 1; i += 1) {
    if (localX >= centers[i] && localX <= centers[i + 1]) {
      const span = Math.max(1, centers[i + 1] - centers[i])
      return i + (localX - centers[i]) / span
    }
  }
  return 0
}

/**
 * Spring-elastic segmented control faithfully adapted from DawnUI `elastic-tabs`.
 *
 * Uses DawnUI's 3-spring physics:
 * - `p`: continuous tab-index spring (`[210, 21]`) giving lively spring travel and momentum
 * - `a` & `b`: asymmetric leading (`[520, 38]`) vs trailing (`[150, 21]`) edge springs so the
 *   highlight visibly stretches across tabs and gathers with elastic bounce
 * - Interactive horizontal pointer drag/slide along the track with rubber-band edge resistance
 *   and velocity-projected momentum snap on release.
 */
export function ElasticTabs<T extends string = string>({
  items,
  value,
  onChange,
  semantics = 'tab',
  size = 'md',
  shape = 'pill',
  fullWidth = false,
  className = '',
  ariaLabel,
  dataTutorialId,
  dataTestId,
  stopPropagation = false
}: ElasticTabsProps<T>): JSX.Element {
  const stageRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const clipLayerRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([])

  const activeIdx = Math.max(
    0,
    items.findIndex((it) => it.value === value)
  )

  const itemsRef = useRef(items)
  const onChangeRef = useRef(onChange)
  const activeIdxRef = useRef(activeIdx)
  itemsRef.current = items
  onChangeRef.current = onChange
  activeIdxRef.current = activeIdx

  // DawnUI 3-spring state: `p` (continuous tab index), `a` (left px), `b` (right px)
  const pageSpringRef = useRef<DimSpring>(new DimSpring(activeIdx, 210, 21))
  const leftSpringRef = useRef<DimSpring>(new DimSpring(0, 520, 38))
  const rightSpringRef = useRef<DimSpring>(new DimSpring(0, 520, 38))
  const initializedRef = useRef(false)
  const prevIdxRef = useRef(activeIdx)
  const stageWidthRef = useRef(0)
  const cachedRectsRef = useRef<TabRect[]>([])
  const pillRadiusRef = useRef<string>(shape === 'rounded' ? '5px' : '999px')
  const suppressClickRef = useRef(false)

  const dragRef = useRef<{
    pointerId: number
    startX: number
    startClientX: number
    stageLeft: number
    startU: number
    moved: boolean
    lastDir: number
    lastU: number
    track: VelocityTrack
  } | null>(null)

  const paintIndicator = useCallback((l: number, r: number) => {
    const totalW = stageWidthRef.current
    const safeL = clamp(l, -14, Math.max(0, totalW - 8))
    const safeR = clamp(r, safeL + 16, totalW + 14)
    const w = Math.max(16, safeR - safeL)

    // Pill has fixed `-16px` horizontal bleed (`left: -16px; right: -16px`) so clip-path
    // animates elastic width & ±14px rubber-band overshoot with 0 layout reflows and crisp corners.
    const pill = pillRef.current
    if (pill) {
      if (totalW > 0) {
        const bleed = 16
        const pillClipL = Math.max(0, safeL + bleed)
        const pillClipR = Math.max(0, totalW + bleed - (safeL + w))
        pill.style.clipPath = `inset(0 ${pillClipR.toFixed(2)}px 0 ${pillClipL.toFixed(2)}px round ${pillRadiusRef.current})`
        pill.style.opacity = '1'
      } else {
        pill.style.opacity = '0'
      }
    }
    const clip = clipLayerRef.current
    if (clip && totalW > 0) {
      const clipL = clamp(safeL, 0, totalW)
      const clipR = clamp(totalW - (safeL + w), 0, totalW)
      clip.style.clipPath = `inset(0 ${clipR.toFixed(2)}px 0 ${clipL.toFixed(2)}px round ${pillRadiusRef.current})`
    }
  }, [])

  const loopRef = useRef<SettlingLoop | null>(null)
  useEffect(() => {
    const driver = new SettlingLoop((dt) => {
      const rects = cachedRectsRef.current
      if (rects.length === 0) return false

      const ps = pageSpringRef.current
      const ls = leftSpringRef.current
      const rs = rightSpringRef.current
      const reduced = isReducedMotion()
      const drag = dragRef.current

      if (!drag) {
        ps.step(dt, reduced)
      }

      const span = interpolateTabSpan(rects, ps.x)
      const movingRight = drag ? drag.lastDir >= 0 : ps.v > 0.001 || (Math.abs(ps.v) <= 0.001 && ps.to >= ps.x)

      // DawnUI elastic-tabs asymmetric dual-edge springs: leading edge stiff, trailing edge soft
      ls.k = movingRight ? 150 : 520
      ls.d = movingRight ? 21 : 38
      rs.k = movingRight ? 520 : 150
      rs.d = movingRight ? 38 : 21

      ls.set(span.left).step(dt, reduced)
      rs.set(span.right).step(dt, reduced)
      paintIndicator(ls.x, rs.x)

      return Boolean(drag) || !ps.rest || !ls.rest || !rs.rest
    })
    loopRef.current = driver
    return () => {
      driver.dispose()
      loopRef.current = null
    }
  }, [paintIndicator])

  /** Measure stage & tab buttons ONCE on mount / resize / items change (zero layout reads inside rAF). */
  const refreshGeometryCache = useCallback((): boolean => {
    const stage = stageRef.current
    if (!stage) return false
    const totalW = stage.clientWidth
    if (totalW <= 0) return false
    const rects: TabRect[] = []
    for (let i = 0; i < itemsRef.current.length; i += 1) {
      const b = btnRefs.current[i]
      rects.push(b ? { left: b.offsetLeft, width: b.offsetWidth } : { left: 0, width: 0 })
    }
    if (rects.every((r) => r.width <= 0)) return false
    stageWidthRef.current = totalW
    cachedRectsRef.current = rects
    const pill = pillRef.current
    if (pill && typeof window !== 'undefined') {
      const computedR = window.getComputedStyle(pill).borderTopLeftRadius
      if (computedR) pillRadiusRef.current = computedR
    }
    return true
  }, [])

  const targetActiveTab = useCallback(
    (animate: boolean, forceRemeasure: boolean) => {
      if (forceRemeasure || cachedRectsRef.current.length !== items.length || stageWidthRef.current <= 0) {
        if (!refreshGeometryCache()) return
      }
      const rects = cachedRectsRef.current
      if (!rects[activeIdx] || rects[activeIdx].width <= 0) return

      const ps = pageSpringRef.current
      const ls = leftSpringRef.current
      const rs = rightSpringRef.current
      const reduced = isReducedMotion()

      if (!animate || !initializedRef.current || reduced) {
        initializedRef.current = true
        ps.snap(activeIdx)
        const span = interpolateTabSpan(rects, activeIdx)
        ls.snap(span.left)
        rs.snap(span.right)
        paintIndicator(span.left, span.right)
        return
      }

      ps.set(activeIdx)
      loopRef.current?.wake()
    },
    [activeIdx, items.length, paintIndicator, refreshGeometryCache]
  )

  useLayoutEffect(() => {
    targetActiveTab(false, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length])

  useLayoutEffect(() => {
    const shouldAnimate = initializedRef.current && prevIdxRef.current !== activeIdx
    prevIdxRef.current = activeIdx
    targetActiveTab(shouldAnimate, false)
  }, [activeIdx, targetActiveTab])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      if (dragRef.current) return
      const prevW = stageWidthRef.current
      if (!refreshGeometryCache()) return
      const ps = pageSpringRef.current
      const ls = leftSpringRef.current
      const rs = rightSpringRef.current
      const isAnimating = initializedRef.current && (!ps.rest || !ls.rest || !rs.rest)
      if (!initializedRef.current || (!isAnimating && Math.abs(stageWidthRef.current - prevW) > 0.5)) {
        initializedRef.current = true
        const idx = activeIdxRef.current
        ps.snap(idx)
        const span = interpolateTabSpan(cachedRectsRef.current, idx)
        ls.snap(span.left)
        rs.snap(span.right)
        paintIndicator(span.left, span.right)
      }
    })
    ro.observe(stage)
    return () => ro.disconnect()
  }, [paintIndicator, refreshGeometryCache])

  // Interactive horizontal drag/slide across the tab track (DawnUI elastic-tabs)
  const onStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (stopPropagation) e.stopPropagation()
    if (e.button !== 0 || items.length < 2) return
    if (cachedRectsRef.current.length !== items.length || stageWidthRef.current <= 0) {
      if (!refreshGeometryCache()) return
    }
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    const track = new VelocityTrack()
    const nowSec = performance.now() / 1000
    track.push(e.clientX, 0, nowSec)
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX - rect.left,
      startClientX: e.clientX,
      stageLeft: rect.left,
      startU: pageSpringRef.current.x,
      moved: false,
      lastDir: 0,
      lastU: pageSpringRef.current.x,
      track
    }
  }

  const onStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.startClientX
    if (!drag.moved) {
      if (Math.abs(dx) < 5) return
      drag.moved = true
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* ignore synthetic pointer events */
      }
    }
    const rects = cachedRectsRef.current
    const n = itemsRef.current.length
    if (rects.length === 0 || n < 2) return

    const localX = e.clientX - drag.stageLeft
    const rawU = xToContinuousIndex(rects, localX)
    const boundedU = rubberBand(rawU, 0, n - 1, 0.28)
    const deltaU = boundedU - drag.lastU
    if (Math.abs(deltaU) > 0.0005) drag.lastDir = deltaU
    drag.lastU = boundedU
    drag.track.push(e.clientX, 0, performance.now() / 1000)

    pageSpringRef.current.snap(boundedU)
    loopRef.current?.wake()
  }

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null

    if (drag.moved) {
      suppressClickRef.current = true
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 60)
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId)
        }
      } catch {
        /* ignore */
      }

      const n = itemsRef.current.length
      const avgW = Math.max(28, stageWidthRef.current / Math.max(1, n))
      const vx = cancelled ? 0 : drag.track.vel().x / avgW
      const ps = pageSpringRef.current
      ps.v = clamp(vx, -12, 12)
      let targetIdx = cancelled
        ? activeIdxRef.current
        : clamp(Math.round(ps.x + projectVelocity(vx) * 0.65), 0, n - 1)
      if (itemsRef.current[targetIdx]?.disabled) {
        targetIdx = activeIdxRef.current
      }
      ps.set(targetIdx)
      loopRef.current?.wake()
      const nextItem = itemsRef.current[targetIdx]
      if (nextItem && !nextItem.disabled && targetIdx !== activeIdxRef.current) {
        onChangeRef.current(nextItem.value)
      }
    }
  }

  const moveFocus = (nextIdx: number): void => {
    const n = items.length
    if (n === 0) return
    const idx = clamp(nextIdx, 0, n - 1)
    if (items[idx]?.disabled) return
    btnRefs.current[idx]?.focus()
    onChange(items[idx].value)
  }

  const containerRole = semantics === 'tab' ? 'tablist' : semantics === 'radio' ? 'radiogroup' : 'group'

  return (
    <div
      role={containerRole}
      aria-label={ariaLabel}
      data-tutorial-id={dataTutorialId}
      data-testid={dataTestId}
      className={`dawn-et dawn-et--${size}${shape === 'rounded' ? ' dawn-et--rounded' : ''}${fullWidth ? ' is-full' : ''}${className ? ` ${className}` : ''}`}
      onPointerDown={stopPropagation ? (e) => e.stopPropagation() : undefined}
    >
      <div
        ref={stageRef}
        className="dawn-et-stage"
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
      >
        <span className="dawn-et-pill-wrap" aria-hidden="true">
          <span ref={pillRef} className="dawn-et-pill" />
        </span>

        <div className="dawn-et-row dawn-et-row--base">
          {items.map((item, idx) => {
            const selected = item.value === value
            const roleProps =
              semantics === 'tab'
                ? { role: 'tab' as const, 'aria-selected': selected }
                : semantics === 'radio'
                  ? { role: 'radio' as const, 'aria-checked': selected }
                  : { 'aria-pressed': selected }

            return (
              <button
                key={item.value}
                ref={(el) => {
                  btnRefs.current[idx] = el
                }}
                type="button"
                disabled={item.disabled}
                title={item.title}
                aria-label={item.ariaLabel}
                data-tutorial-id={item.dataTutorialId}
                data-testid={item.dataTestId}
                data-glass-control={item.dataGlassControl}
                className={`dawn-et-btn${selected ? ' is-active' : ''}${item.className ? ` ${item.className}` : ''}`}
                {...roleProps}
                onClick={(e) => {
                  if (stopPropagation) e.stopPropagation()
                  if (suppressClickRef.current) return
                  if (!item.disabled && item.value !== value) onChange(item.value)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') {
                    e.preventDefault()
                    moveFocus((idx + 1) % items.length)
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault()
                    moveFocus((idx - 1 + items.length) % items.length)
                  } else if (e.key === 'Home') {
                    e.preventDefault()
                    moveFocus(0)
                  } else if (e.key === 'End') {
                    e.preventDefault()
                    moveFocus(items.length - 1)
                  }
                }}
              >
                {item.label}
              </button>
            )
          })}
        </div>

        {/* Inverted foreground layer clipped dynamically to the live elastic pill bounds */}
        <div ref={clipLayerRef} className="dawn-et-row dawn-et-row--clip" aria-hidden="true">
          {items.map((item) => (
            <span key={item.value} className={`dawn-et-clip-item${item.className ? ` ${item.className}` : ''}`}>
              {item.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

export default ElasticTabs
