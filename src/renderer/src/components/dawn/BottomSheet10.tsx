/**
 * Adapted from DawnUI (bottom-sheet-10: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/bottom-sheet-10.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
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

export type BottomSheetDetent = 'peek' | 'half' | 'full'

export interface BottomSheet10Props {
  open: boolean
  onClose?: () => void
  /** Initial detent when opening: 'peek' (0) | 'half' (1) | 'full' (2) */
  initialDetent?: BottomSheetDetent
  /** Controlled detent */
  detent?: BottomSheetDetent
  onDetentChange?: (detent: BottomSheetDetent) => void
  /** Viewport height fractions for [peek, half, full] (default [0.24, 0.52, 0.88]) */
  detentRatios?: readonly [number, number, number]
  /** Allow swiping below peek or tapping backdrop / Esc to close (default true) */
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

const DETENT_NAMES: readonly BottomSheetDetent[] = ['peek', 'half', 'full']
const OVERSHOOT_SKIRT = 28

function detentToIndex(d: BottomSheetDetent): number {
  const idx = DETENT_NAMES.indexOf(d)
  return idx >= 0 ? idx : 1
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
  initialDetent = 'half',
  detent: controlledDetent,
  onDetentChange,
  detentRatios = [0.24, 0.52, 0.88],
  dismissible = true,
  title,
  headerAction,
  sinkTargetRef,
  disableSink = false,
  portal = true,
  className,
  children
}: BottomSheet10Props): JSX.Element | null {
  const [mounted, setMounted] = useState(open)
  const [currentDetent, setCurrentDetent] = useState<BottomSheetDetent>(controlledDetent ?? initialDetent)

  const sheetRef = useRef<HTMLDivElement | null>(null)
  const backdropRef = useRef<HTMLDivElement | null>(null)
  const bodyScrollRef = useRef<HTMLDivElement | null>(null)
  const sinkElRef = useRef<HTMLElement | null>(null)
  const loopRef = useRef<SpringLoopHandle | null>(null)

  const hSpringRef = useRef(new DimSpring(0, [200, 19]))
  const openRef = useRef(open)
  openRef.current = open
  const ratiosRef = useRef(detentRatios)
  ratiosRef.current = detentRatios
  const disableSinkRef = useRef(disableSink)
  disableSinkRef.current = disableSink
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const dragRef = useRef<{
    pointerId: number | null
    startY: number
    startH: number
    active: boolean
    track: Track
  }>({
    pointerId: null,
    startY: 0,
    startH: 0,
    active: false,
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

  const getDetentHeights = useCallback((): [number, number, number] => {
    const vh = getAppHeight()
    const [r0, r1, r2] = ratiosRef.current
    return [Math.round(vh * r0), Math.round(vh * r1), Math.round(vh * r2)]
  }, [getAppHeight])

  const updateDetent = useCallback(
    (next: BottomSheetDetent) => {
      if (controlledDetent === undefined) setCurrentDetent(next)
      onDetentChange?.(next)
    },
    [controlledDetent, onDetentChange]
  )

  // Mount and drive spring on open/close/detent change + hard unmount fallback (<= 280ms)
  useEffect(() => {
    if (open) {
      setMounted(true)
      const targetDetent = controlledDetent ?? initialDetent
      if (controlledDetent === undefined) setCurrentDetent(targetDetent)
      const detents = getDetentHeights()
      const idx = detentToIndex(targetDetent)
      hSpringRef.current.tune(200, 19).set(detents[idx])
      loopRef.current?.wake()
      return
    }
    if (mounted) {
      hSpringRef.current.tune(360, 36).set(0)
      loopRef.current?.wake()
      const timer = window.setTimeout(() => {
        if (!openRef.current) {
          clearSinkStyles(sinkElRef.current)
          setMounted(false)
        }
      }, 280)
      return () => window.clearTimeout(timer)
    }
  }, [open, mounted, controlledDetent, initialDetent, getDetentHeights])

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

  // Self-stopping spring rAF loop
  useEffect(() => {
    if (!mounted) return

    sinkElRef.current = disableSinkRef.current ? null : resolveSafeSinkElement(sinkTargetRef)

    const loop = createSpringLoop((dt) => {
      const reduced = isReducedMotion()
      const hS = hSpringRef.current
      const isDragging = dragRef.current.active
      const moving = !isDragging && hS.step(dt, reduced)

      const detents = getDetentHeights()
      const h = Math.max(0, hS.x)

      const sheetEl = sheetRef.current
      if (sheetEl) {
        sheetEl.style.height = `${(h + OVERSHOOT_SKIRT).toFixed(2)}px`
        sheetEl.style.visibility = h <= 2 && !openRef.current ? 'hidden' : 'visible'
      }

      const bgEl = backdropRef.current
      if (bgEl) {
        const bgOp = clamp(h / Math.max(1, detents[0] * 1.1), 0, 1)
        bgEl.style.opacity = bgOp.toFixed(3)
        bgEl.style.pointerEvents = bgOp > 0.05 ? 'auto' : 'none'
      }

      // Safe background sink on `.content` ONLY (cleared completely when closed/settled)
      const sinkEl = sinkElRef.current
      if (sinkEl && !disableSinkRef.current) {
        const sinkT = clamp((h - detents[0] * 0.5) / Math.max(1, detents[2] - detents[0] * 0.5), 0, 1.05)
        if (sinkT > 0.005 && !reduced) {
          const scale = 1 - sinkT * 0.055
          const ty = sinkT * 4
          sinkEl.style.transformOrigin = '50% 0%'
          sinkEl.style.transform = `scale(${scale.toFixed(4)}) translateY(${ty.toFixed(2)}px)`
          sinkEl.style.borderRadius = `${(sinkT * 14).toFixed(1)}px`
          sinkEl.classList.add('dawn-sheet-sunk')
        } else {
          clearSinkStyles(sinkEl)
        }
      }

      // Unmount promptly as soon as closing sheet drops under 6px (no long sub-pixel spring tail)
      if (!openRef.current && h <= 6) {
        clearSinkStyles(sinkElRef.current)
        setMounted(false)
        return false
      }

      return moving
    })

    loopRef.current = loop
    if (openRef.current) {
      const detents = getDetentHeights()
      const idx = detentToIndex(controlledDetent ?? initialDetent)
      hSpringRef.current.tune(200, 19).set(detents[idx])
    }
    loop.wake()

    return () => {
      loop.destroy()
      loopRef.current = null
      clearSinkStyles(sinkElRef.current)
    }
  }, [mounted, getDetentHeights, sinkTargetRef, controlledDetent, initialDetent])

  if (!mounted) return null

  const startDrag = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if ((e.target as Element | null)?.closest('button, a, input, textarea, select, [data-no-sheet-drag]')) {
      return
    }
    const onHeader = Boolean((e.target as Element | null)?.closest('.dawn-sheet-header'))
    const scrollEl = bodyScrollRef.current
    const atTop = !scrollEl || scrollEl.scrollTop <= 1
    if (!onHeader && !atTop) return

    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startH: hSpringRef.current.x,
      active: false,
      track: new Track()
    }
    dragRef.current.track.reset(e.clientX, e.clientY)
  }

  const moveDrag = (e: React.PointerEvent<HTMLDivElement>): void => {
    const dr = dragRef.current
    if (dr.pointerId !== e.pointerId) return
    const dy = e.clientY - dr.startY
    const onHeader = Boolean((e.target as Element | null)?.closest('.dawn-sheet-header'))

    if (!dr.active) {
      if (Math.abs(dy) < 5) return
      const detents = getDetentHeights()
      if (!onHeader && dy < 0 && hSpringRef.current.x >= detents[2] - 4) {
        dr.pointerId = null
        return
      }
      dr.active = true
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Ignore
      }
    }

    dr.track.add(e.clientX, e.clientY)
    const detents = getDetentHeights()
    const lo = dismissible ? 0 : detents[0]
    const hi = detents[2]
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
    const detents = getDetentHeights()
    const hS = hSpringRef.current

    if (cancelled) {
      const idx = detentToIndex(currentDetent)
      hS.set(detents[idx])
      loopRef.current?.wake()
      return
    }

    if (dismissible && (hS.x < detents[0] * 0.55 || (hS.x < detents[0] * 1.15 && vy > 620))) {
      hS.v = -vy
      hS.tune(360, 36).set(0)
      loopRef.current?.wake()
      onClose?.()
      return
    }

    const picked = selectBottomSheetDetent(hS.x, vy, detents)
    hS.v = -vy
    hS.set(picked.height)
    loopRef.current?.wake()
    const nextDetent = DETENT_NAMES[picked.index] ?? 'half'
    updateDetent(nextDetent)
  }

  const cycleDetent = (): void => {
    const detents = getDetentHeights()
    const curIdx = detentToIndex(currentDetent)
    const nextIdx = (curIdx + 1) % 3
    const nextDetent = DETENT_NAMES[nextIdx]
    hSpringRef.current.set(detents[nextIdx])
    loopRef.current?.wake()
    updateDetent(nextDetent)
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
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
      >
        <div className="dawn-sheet-header">
          <button
            type="button"
            className="dawn-sheet-grab-btn"
            aria-label="切换抽屉高度"
            onClick={cycleDetent}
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
          {children}
        </div>
      </div>
    </div>
  )

  return portal && typeof document !== 'undefined' ? createPortal(tree, document.body) : tree
}

export default BottomSheet10
