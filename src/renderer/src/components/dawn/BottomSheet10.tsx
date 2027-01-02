/**
 * Adapted from DawnUI (bottom-sheet-10: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/bottom-sheet-10.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { isAndroidDevice } from '../../lib/androidRuntime'
import {
  clamp,
  createSpringLoop,
  DimSpring,
  isReducedMotion,
  rubber,
  selectBottomSheetDetent,
  Track,
  type SpringLoopHandle
} from './gesturePhysics'

/**
 * Two-detent Bottom Sheet:
 * - 'min' (legacy aliases 'peek' | 'half'): natural content-adaptive height (grows/shrinks with content)
 * - 'max' (legacy alias 'full'): full expanded height (default 88% of viewport)
 * Middle resting detent is intentionally removed so sheets only stop at content-fit min or max.
 */
export type BottomSheetDetent = 'min' | 'max' | 'peek' | 'half' | 'full'
type CanonicalDetent = 'min' | 'max'

export interface BottomSheet10Props {
  open: boolean
  onClose?: () => void
  /** Fired after the closing spring finishes and the sheet unmounts */
  onAfterClose?: () => void
  /** Initial detent when opening: defaults to 'min' (content-adaptive height) */
  initialDetent?: BottomSheetDetent
  /** Controlled detent */
  detent?: BottomSheetDetent
  onDetentChange?: (detent: CanonicalDetent) => void
  /** Maximum expanded viewport height fraction (default 0.88). Legacy 3-tuple still accepted (uses index 2). */
  detentRatios?: readonly [number, number, number]
  maxRatio?: number
  /** Allow swiping below min or tapping backdrop / Esc to close (default true) */
  dismissible?: boolean
  /** Optional header title */
  title?: string
  /** Optional header right slot */
  headerAction?: React.ReactNode
  /**
   * Optional background sink element ref. Defaults to querying `.content`.
   * NEVER targets `.app`, `#root`, `body`, or `html` so `.gs-plate` blur never breaks.
   */
  sinkTargetRef?: React.RefObject<HTMLElement | null>
  /** Disable background sink effect */
  disableSink?: boolean
  /** Render via document.body portal (default true) */
  portal?: boolean
  className?: string
  children: React.ReactNode
}

const OVERSHOOT_SKIRT = 28
const MIN_FLOOR_HEIGHT = 112
const DETENT_GAP_THRESHOLD = 28

function normalizeDetent(d?: BottomSheetDetent): CanonicalDetent {
  return d === 'max' || d === 'full' ? 'max' : 'min'
}

function resolveSafeSinkElement(ref?: React.RefObject<HTMLElement | null>): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const candidate = ref?.current ?? document.querySelector<HTMLElement>('.content')
  if (!candidate) return null
  // Hard invariant: NEVER transform .app, #root, body, or html!
  if (candidate.matches('.app, #root, body, html')) return null
  return candidate
}

function clearSinkStyles(el: HTMLElement | null): void {
  if (!el) return
  el.style.transform = ''
  el.style.transformOrigin = ''
  el.style.borderRadius = ''
  el.classList.remove('dawn-sheet-sunk')
}

export function BottomSheet10({
  open,
  onClose,
  onAfterClose,
  initialDetent = 'min',
  detent: controlledDetent,
  onDetentChange,
  detentRatios,
  maxRatio,
  dismissible = true,
  title,
  headerAction,
  sinkTargetRef,
  disableSink = false,
  portal = true,
  className,
  children
}: BottomSheet10Props): JSX.Element | null {
  const effectiveMaxRatio = maxRatio ?? detentRatios?.[2] ?? 0.88
  const [mounted, setMounted] = useState(open)
  const [currentDetent, setCurrentDetent] = useState<CanonicalDetent>(() =>
    normalizeDetent(controlledDetent ?? initialDetent)
  )

  const sheetRef = useRef<HTMLDivElement | null>(null)
  const headerRef = useRef<HTMLDivElement | null>(null)
  const backdropRef = useRef<HTMLDivElement | null>(null)
  const bodyScrollRef = useRef<HTMLDivElement | null>(null)
  const contentMeasureRef = useRef<HTMLDivElement | null>(null)
  const sinkElRef = useRef<HTMLElement | null>(null)
  const loopRef = useRef<SpringLoopHandle | null>(null)

  const hSpringRef = useRef(new DimSpring(0, [220, 22]))
  const measuredMinRef = useRef<number>(260)
  const maxHRef = useRef<number>(640)
  const headerHRef = useRef<number>(36)
  const shellLockedRef = useRef<boolean>(false)
  const currentDetentRef = useRef<CanonicalDetent>(currentDetent)
  currentDetentRef.current = currentDetent
  const openRef = useRef(open)
  openRef.current = open
  const maxRatioRef = useRef(effectiveMaxRatio)
  maxRatioRef.current = effectiveMaxRatio
  const disableSinkRef = useRef(disableSink)
  disableSinkRef.current = disableSink
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const onAfterCloseRef = useRef(onAfterClose)
  onAfterCloseRef.current = onAfterClose
  const closedNotifiedRef = useRef(false)
  const suppressGrabClickRef = useRef(false)
  const measuringRef = useRef(false)

  const dragRef = useRef<{
    pointerId: number | null
    startY: number
    startH: number
    active: boolean
    fromGrabOrHeader: boolean
    track: Track
  }>({
    pointerId: null,
    startY: 0,
    startH: 0,
    active: false,
    fromGrabOrHeader: false,
    track: new Track()
  })

  const getAppHeight = useCallback((): number => {
    if (typeof window === 'undefined') return 720
    const cssVal = window.getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim()
    if (cssVal.endsWith('px')) {
      const parsed = parseFloat(cssVal)
      if (Number.isFinite(parsed) && parsed > 100) return parsed
    }
    return window.innerHeight || 720
  }, [])

  const getMaxHeight = useCallback((): number => {
    return Math.round(getAppHeight() * maxRatioRef.current)
  }, [getAppHeight])

  /** Measure natural visible height needed by the sheet's header + content (immune to max-height flex stretch) */
  const measureMinHeight = useCallback((): number => {
    const maxH = getMaxHeight()
    const headerEl = headerRef.current
    const contentEl = contentMeasureRef.current
    const bodyEl = bodyScrollRef.current
    if (!contentEl) {
      return clamp(measuredMinRef.current, MIN_FLOOR_HEIGHT, maxH)
    }
    measuringRef.current = true
    contentEl.classList.add('is-measuring')
    const headerH = headerEl ? headerEl.getBoundingClientRect().height : 36
    const contentH = contentEl.scrollHeight
    contentEl.classList.remove('is-measuring')
    measuringRef.current = false
    const padTop = bodyEl ? parseFloat(window.getComputedStyle(bodyEl).paddingTop) || 0 : 6
    const padBottomBody = bodyEl ? parseFloat(window.getComputedStyle(bodyEl).paddingBottom) || 0 : 0
    // Content (or its sticky footer) carries the bottom clearance including OVERSHOOT_SKIRT;
    // subtract OVERSHOOT_SKIRT once because the rAF loop adds OVERSHOOT_SKIRT back to sheetEl.style.height.
    const needed = Math.ceil(headerH + padTop + contentH + padBottomBody - OVERSHOOT_SKIRT + 4)
    const clamped = clamp(needed, MIN_FLOOR_HEIGHT, maxH)
    measuredMinRef.current = clamped
    return clamped
  }, [getMaxHeight])

  /** Strictly 2 detents: [min (content-fit), max (88% vh)], or [max] when content already fills max */
  const getDetents = useCallback((): number[] => {
    const maxH = getMaxHeight()
    const minH = clamp(measuredMinRef.current, MIN_FLOOR_HEIGHT, maxH)
    if (maxH - minH > DETENT_GAP_THRESHOLD) {
      return [minH, maxH]
    }
    return [maxH]
  }, [getMaxHeight])

  const getTargetHeightFor = useCallback(
    (detentName: CanonicalDetent): number => {
      const detents = getDetents()
      return detentName === 'max' ? detents[detents.length - 1] : detents[0]
    },
    [getDetents]
  )

  const updateDetent = useCallback(
    (next: CanonicalDetent) => {
      currentDetentRef.current = next
      if (controlledDetent === undefined) setCurrentDetent(next)
      onDetentChange?.(next)
    },
    [controlledDetent, onDetentChange]
  )

  const finishUnmount = useCallback(() => {
    clearSinkStyles(sinkElRef.current)
    setMounted(false)
    if (!closedNotifiedRef.current) {
      closedNotifiedRef.current = true
      onAfterCloseRef.current?.()
    }
  }, [])

  /** Switch panel shell into fixed max-height GPU-transform mode (0px visual shift). */
  const lockShellForMotion = useCallback((currentH: number) => {
    const sheetEl = sheetRef.current
    if (!sheetEl) return
    const maxH = maxHRef.current || getMaxHeight()
    maxHRef.current = maxH
    if (!shellLockedRef.current) {
      shellLockedRef.current = true
      sheetEl.style.height = `${maxH + OVERSHOOT_SKIRT}px`
    }
    const ty = Math.max(-OVERSHOOT_SKIRT, maxH - Math.max(0, currentH))
    sheetEl.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0)`
  }, [getMaxHeight])

  /** Commit settled resting height once motion stops so sticky footers pin cleanly at visible bottom. */
  const commitSettledHeight = useCallback((settledH: number) => {
    const sheetEl = sheetRef.current
    if (!sheetEl) return
    shellLockedRef.current = false
    sheetEl.style.height = `${Math.max(0, settledH) + OVERSHOOT_SKIRT}px`
    sheetEl.style.transform = 'translate3d(0, 0, 0)'
  }, [])

  // Mount and drive spring on open/close/detent change + hard unmount fallback (<= 280ms)
  useEffect(() => {
    if (open) {
      closedNotifiedRef.current = false
      setMounted(true)
      const targetDetent = normalizeDetent(controlledDetent ?? initialDetent)
      currentDetentRef.current = targetDetent
      if (controlledDetent === undefined) setCurrentDetent(targetDetent)
      return
    }
    if (mounted) {
      lockShellForMotion(hSpringRef.current.x)
      hSpringRef.current.tune(360, 36).set(0)
      loopRef.current?.wake()
      const timer = window.setTimeout(() => {
        if (!openRef.current) finishUnmount()
      }, 280)
      return () => window.clearTimeout(timer)
    }
  }, [open, mounted, controlledDetent, initialDetent, finishUnmount, lockShellForMotion])

  /** Apply constant max-height panel shell + detent-scoped content min-height (never mutated per frame). */
  const syncSheetShellLayout = useCallback(() => {
    const maxH = getMaxHeight()
    maxHRef.current = maxH
    const headerEl = headerRef.current
    const headerH = headerEl ? Math.ceil(headerEl.getBoundingClientRect().height) : headerHRef.current
    headerHRef.current = headerH
    const sheetEl = sheetRef.current
    if (sheetEl) {
      if (shellLockedRef.current) {
        sheetEl.style.height = `${maxH + OVERSHOOT_SKIRT}px`
      } else {
        const restingH = Math.max(0, hSpringRef.current.x)
        sheetEl.style.height = `${restingH + OVERSHOOT_SKIRT}px`
        sheetEl.style.transform = 'translate3d(0, 0, 0)'
      }
    }
    const contentEl = contentMeasureRef.current
    if (contentEl) {
      const minH = clamp(measuredMinRef.current, MIN_FLOOR_HEIGHT, maxH)
      if (currentDetentRef.current === 'min' && maxH - minH > DETENT_GAP_THRESHOLD) {
        contentEl.style.setProperty('--sheet-content-min-h', `${Math.max(64, minH - headerH)}px`)
      } else {
        contentEl.style.setProperty('--sheet-content-min-h', '100%')
      }
    }
  }, [getMaxHeight])

  // Measure content height synchronously after mount and whenever content resizes dynamically
  useLayoutEffect(() => {
    if (!mounted) return
    const syncToContent = (force = false): void => {
      if (measuringRef.current || !openRef.current || dragRef.current.active) return
      if (!force && !hSpringRef.current.rest) return
      const prevMin = measuredMinRef.current
      const prevMax = maxHRef.current
      const nextMin = measureMinHeight()
      syncSheetShellLayout()
      if (!force && Math.abs(nextMin - prevMin) <= 2 && Math.abs(maxHRef.current - prevMax) <= 2) return
      const target = getTargetHeightFor(currentDetentRef.current)
      hSpringRef.current.tune(220, 22).set(target)
      loopRef.current?.wake()
    }

    syncToContent(true)

    const onResize = (): void => syncToContent(true)
    window.addEventListener('resize', onResize)
    const contentEl = contentMeasureRef.current
    const headerEl = headerRef.current
    if (typeof ResizeObserver !== 'undefined' && contentEl) {
      const ro = new ResizeObserver(() => syncToContent(false))
      ro.observe(contentEl)
      if (headerEl) ro.observe(headerEl)
      return () => {
        window.removeEventListener('resize', onResize)
        ro.disconnect()
      }
    }
    return () => window.removeEventListener('resize', onResize)
  }, [mounted, open, controlledDetent, initialDetent, measureMinHeight, getTargetHeightFor, syncSheetShellLayout])

  // Escape key closes sheet FIRST in capture phase before any underlying FullscreenFrame sees it
  useEffect(() => {
    if (!open || !dismissible) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation()
        }
        onCloseRef.current?.()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, dismissible])

  // Self-stopping spring rAF loop (GPU translate3d only — zero per-frame layout height reflow)
  useEffect(() => {
    if (!mounted) return

    const android = isAndroidDevice()
    sinkElRef.current = disableSinkRef.current || android ? null : resolveSafeSinkElement(sinkTargetRef)
    shellLockedRef.current = true
    syncSheetShellLayout()

    const loop = createSpringLoop((dt) => {
      const reduced = isReducedMotion()
      const hS = hSpringRef.current
      const isDragging = dragRef.current.active
      const moving = !isDragging && hS.step(dt, reduced)

      const detents = getDetents()
      const minH = detents[0]
      const maxH = maxHRef.current || detents[detents.length - 1]
      const h = Math.max(0, hS.x)

      const sheetEl = sheetRef.current
      if (sheetEl) {
        if (!isDragging && !moving && openRef.current && h > 6) {
          commitSettledHeight(h)
        } else {
          lockShellForMotion(h)
        }
        sheetEl.style.visibility = h <= 2 && !openRef.current ? 'hidden' : 'visible'
      }

      const bgEl = backdropRef.current
      if (bgEl) {
        const bgOp = clamp(h / Math.max(1, Math.min(minH, 160)), 0, 1)
        bgEl.style.opacity = bgOp.toFixed(3)
        bgEl.style.pointerEvents = bgOp > 0.05 ? 'auto' : 'none'
      }

      // Safe background sink on `.content` ONLY (skipped on Android to prevent GPU layer thrash)
      const sinkEl = sinkElRef.current
      if (sinkEl && !disableSinkRef.current && !android) {
        const sinkT = clamp(h / Math.max(1, maxH), 0, 1.04)
        if (sinkT > 0.005 && !reduced) {
          const scale = 1 - sinkT * 0.045
          const ty = sinkT * 3.5
          sinkEl.style.transformOrigin = '50% 0%'
          sinkEl.style.transform = `scale(${scale.toFixed(4)}) translateY(${ty.toFixed(2)}px)`
          const nextRadius = `${(sinkT * 14).toFixed(1)}px`
          if (sinkEl.style.borderRadius !== nextRadius) sinkEl.style.borderRadius = nextRadius
          sinkEl.classList.add('dawn-sheet-sunk')
        } else {
          clearSinkStyles(sinkEl)
        }
      }

      // Unmount promptly as soon as closing sheet drops under 6px
      if (!openRef.current && h <= 6) {
        finishUnmount()
        return false
      }

      return moving
    })

    loopRef.current = loop
    if (openRef.current) {
      measureMinHeight()
      syncSheetShellLayout()
      const target = getTargetHeightFor(currentDetentRef.current)
      hSpringRef.current.tune(220, 22).set(target)
    }
    loop.wake()

    return () => {
      loop.destroy()
      loopRef.current = null
      clearSinkStyles(sinkElRef.current)
    }
  }, [mounted, getDetents, measureMinHeight, getTargetHeightFor, sinkTargetRef, finishUnmount, syncSheetShellLayout, lockShellForMotion, commitSettledHeight])

  if (!mounted) return null

  const startDrag = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const target = e.target as Element | null
    const onGrab = Boolean(target?.closest('[data-sheet-grab]'))
    const onHeader = onGrab || Boolean(target?.closest('.dawn-sheet-header'))

    // Allow dragging directly ON the top grab handle button! Block other interactive controls.
    if (!onGrab && target?.closest('button, a, input, textarea, select, [data-no-sheet-drag]')) {
      return
    }

    const scrollEl = bodyScrollRef.current
    const atTop = !scrollEl || scrollEl.scrollTop <= 1
    if (!onHeader && !atTop) return

    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startH: hSpringRef.current.x,
      active: false,
      fromGrabOrHeader: onHeader,
      track: new Track()
    }
    dragRef.current.track.reset(e.clientX, e.clientY)
  }

  const moveDrag = (e: React.PointerEvent<HTMLDivElement>): void => {
    const dr = dragRef.current
    if (dr.pointerId !== e.pointerId) return
    const dy = e.clientY - dr.startY

    if (!dr.active) {
      if (Math.abs(dy) < 4) return
      const detents = getDetents()
      const maxH = detents[detents.length - 1]
      if (!dr.fromGrabOrHeader && dy < 0 && hSpringRef.current.x >= maxH - 4) {
        dr.pointerId = null
        return
      }
      dr.active = true
      lockShellForMotion(hSpringRef.current.x)
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Ignore
      }
    }

    dr.track.add(e.clientX, e.clientY)
    const detents = getDetents()
    const lo = dismissible ? 0 : detents[0]
    const hi = detents[detents.length - 1]
    const rawH = dr.startH - dy
    const clampedH = rubber(rawH, lo, hi, 0.35)
    hSpringRef.current.snap(Math.max(0, clampedH))
    loopRef.current?.wake()
  }

  const endDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const dr = dragRef.current
    if (dr.pointerId !== e.pointerId) return
    const wasActive = dr.active
    const vy = dr.track.vel().y
    dr.pointerId = null
    dr.active = false

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // Ignore
    }

    if (!wasActive) return

    // Prevent the trailing click event on the grab button after dragging it
    suppressGrabClickRef.current = true
    window.setTimeout(() => {
      suppressGrabClickRef.current = false
    }, 60)

    const detents = getDetents()
    const minH = detents[0]
    const hS = hSpringRef.current

    if (cancelled) {
      hS.set(getTargetHeightFor(currentDetentRef.current))
      loopRef.current?.wake()
      return
    }

    const dismissDrop = Math.min(92, minH * 0.28)
    const shouldDismiss =
      dismissible &&
      (hS.x < minH - dismissDrop ||
        (hS.x < minH - 16 && vy > 460) ||
        (detents.length === 1 && hS.x < minH * 0.78 && vy > 320))

    if (shouldDismiss) {
      hS.v = -vy
      hS.tune(360, 36).set(0)
      loopRef.current?.wake()
      onClose?.()
      return
    }

    const picked = selectBottomSheetDetent(hS.x, vy, detents)
    hS.v = -vy
    hS.tune(220, 22).set(picked.height)
    loopRef.current?.wake()
    const nextDetent: CanonicalDetent = detents.length > 1 && picked.index === detents.length - 1 ? 'max' : 'min'
    updateDetent(nextDetent)
    syncSheetShellLayout()
  }

  const toggleDetentFromGrab = (): void => {
    if (suppressGrabClickRef.current) return
    const detents = getDetents()
    if (detents.length <= 1) {
      if (dismissible) onClose?.()
      return
    }
    const nextDetent: CanonicalDetent = currentDetentRef.current === 'min' ? 'max' : 'min'
    lockShellForMotion(hSpringRef.current.x)
    hSpringRef.current.tune(220, 22).set(nextDetent === 'max' ? detents[detents.length - 1] : detents[0])
    loopRef.current?.wake()
    updateDetent(nextDetent)
    syncSheetShellLayout()
  }

  const tree = (
    <div className={`dawn-sheet-portal${className ? ` ${className}` : ''}`} role="presentation">
      <div
        ref={backdropRef}
        className="dawn-sheet-backdrop"
        aria-hidden="true"
        onClick={() => {
          if (dismissible) onClose?.()
        }}
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? '底部抽屉'}
        className="dawn-sheet-panel"
        style={{ visibility: 'hidden', transform: 'translate3d(0, 100%, 0)' }}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
      >
        <div ref={headerRef} className="dawn-sheet-header">
          <button
            type="button"
            className="dawn-sheet-grab-btn"
            data-sheet-grab=""
            aria-label="拖动或点击调节高度与关闭"
            onClick={toggleDetentFromGrab}
          >
            <span className="dawn-sheet-grab" aria-hidden="true" />
          </button>
          {(title || headerAction) && (
            <div className="dawn-sheet-head-row">
              {title ? <h3 className="dawn-sheet-title">{title}</h3> : <span />}
              {headerAction && (
                <div className="dawn-sheet-head-action" data-no-sheet-drag="">
                  {headerAction}
                </div>
              )}
            </div>
          )}
        </div>
        <div ref={bodyScrollRef} className="dawn-sheet-body">
          <div ref={contentMeasureRef} className="dawn-sheet-content">
            {children}
          </div>
        </div>
      </div>
    </div>
  )

  return portal && typeof document !== 'undefined' ? createPortal(tree, document.body) : tree
}

export default BottomSheet10
