/**
 * Adapted from DawnUI (prism-dock: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/prism-dock.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  clamp,
  computePrismLensState,
  createSpringLoop,
  DimSpring,
  isReducedMotion,
  rubber,
  type SpringLoopHandle
} from './gesturePhysics'

export interface PrismDockItem {
  id: string
  label: string
  icon: React.ReactNode
  badge?: number | string
  ariaLabel?: string
  dataTutorialId?: string
}

export interface PrismDockProps {
  items: readonly PrismDockItem[]
  activeId: string
  onSelect: (id: string) => void
  /**
   * 'embedded' (default): renders transparently inside Quadrant's `<aside class="sidebar">`
   * without disturbing the R3-F2 3-layer `<DockGlass />` stack.
   * 'standalone': includes its own frosted capsule backdrop.
   */
  variant?: 'embedded' | 'standalone'
  className?: string
  itemClassName?: string
  ariaLabel?: string
}

const PAD_X = 6
/** Horizontal movement (px) before leaving anchored slot hold and entering continuous scrub */
const DRAG_DEADZONE_PX = 7
/** Stationary hold duration (ms) before entering refractive magnified state */
const HOLD_DELAY_MS = 80
/** Ignore sub-pixel capacitive finger tremor while holding/scrubbing */
const POINTER_NOISE_PX = 1.2
/** Smooth critically-damped tracking spring during scrub (fluid follow, zero finger-tremor twitch) */
const SCRUB_SPRING = [320, 30] as const
/** Smooth glide when pressing another slot directly before dragging */
const PRESS_GLIDE_SPRING = [240, 22] as const
/** Signature DawnUI Prism Dock bouncy pop spring on tap / release (matches --dawn-pop overshoot) */
const POP_SETTLE_SPRING = [230, 19] as const
/** Slightly firmer settle spring at dock boundaries (first/last slot) so edges cushion smoothly without wall-brake */
const EDGE_SETTLE_SPRING = [260, 25] as const
/** Give the lens pop-back spring a brief head start after dragging before mounting heavy edge pages (Now/Mine) */
const DRAG_COMMIT_DELAY_MS = 110

export function PrismDock({
  items,
  activeId,
  onSelect,
  variant = 'embedded',
  className,
  itemClassName,
  ariaLabel = '主导航'
}: PrismDockProps): JSX.Element {
  const navRef = useRef<HTMLElement | null>(null)
  const lensRef = useRef<HTMLElement | null>(null)
  const magRef = useRef<HTMLSpanElement | null>(null)
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([])

  const activeIndex = Math.max(
    0,
    items.findIndex((it) => it.id === activeId)
  )

  const [slotWidth, setSlotWidth] = useState<number>(64)
  const [held, setHeld] = useState(false)

  const slotWidthRef = useRef<number>(slotWidth)
  slotWidthRef.current = slotWidth
  const itemCountRef = useRef<number>(items.length)
  itemCountRef.current = items.length
  const heldRef = useRef<boolean>(false)
  heldRef.current = held
  const initializedRef = useRef<boolean>(false)
  const optimisticIdxRef = useRef<number | null>(null)
  const activeIndexRef = useRef<number>(activeIndex)
  activeIndexRef.current = activeIndex
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const holdTimerRef = useRef<number | null>(null)
  const pendingSelectRafRef = useRef<number | null>(null)
  const pendingSelectTimerRef = useRef<number | null>(null)

  // Continuous lens X translation in px, synchronized between lens and counter-translated mag strip in lockstep
  const xSpringRef = useRef<DimSpring>(new DimSpring(activeIndex * 64, POP_SETTLE_SPRING))
  const loopRef = useRef<SpringLoopHandle | null>(null)

  const pointerStateRef = useRef<{
    pointerId: number | null
    startX: number
    startY: number
    lastRawX: number
    smoothedX: number
    navLeft: number
    navSlotWidth: number
    dragging: boolean
    lastSnap: number
    suppressClick: boolean
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    lastRawX: 0,
    smoothedX: 0,
    navLeft: 0,
    navSlotWidth: 64,
    dragging: false,
    lastSnap: activeIndex,
    suppressClick: false
  })

  const paintOpticalPosition = useCallback((txPx: number, sw: number, isHeld: boolean) => {
    const lensEl = lensRef.current
    const magEl = magRef.current
    const count = itemCountRef.current
    if (!lensEl || !magEl || sw <= 0 || count <= 0) return

    const maxTx = Math.max(0, (count - 1) * sw)
    const edgeOverscroll = Math.min(PAD_X - 1, sw * 0.14)
    const visualTx = clamp(rubber(txPx, 0, maxTx, 0.24), -edgeOverscroll, maxTx + edgeOverscroll)
    const continuousIndex = clamp(visualTx / sw, 0, count - 1)
    const nearestIdx = clamp(Math.round(continuousIndex), 0, count - 1)

    // Keep lens and inner magnified strip locked on the exact same frame (zero optical jitter)
    lensEl.style.transform = `translate3d(${visualTx.toFixed(2)}px, 0, 0)`
    magEl.style.transform = `translate3d(${(-visualTx).toFixed(2)}px, 0, 0)`

    const reduced = isReducedMotion()
    for (let i = 0; i < count; i++) {
      const btn = btnRefs.current[i]
      if (!btn) continue
      btn.classList.toggle('is-under-lens', isHeld && i === nearestIdx)
      const iconWrap = btn.querySelector<HTMLElement>('.dawn-prism-icon')
      if (iconWrap) {
        if (isHeld && !reduced) {
          // DawnUI Prism Dock proximity magnification: 1 + 0.2 * clamp(1 - |n - i|, 0, 1)
          const scale = 1 + 0.2 * clamp(1 - Math.abs(continuousIndex - i), 0, 1)
          iconWrap.style.transform = `scale(${scale.toFixed(3)})`
        } else {
          iconWrap.style.transform = ''
        }
      }
    }
  }, [])

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
  }, [])

  const enterHeld = useCallback(() => {
    clearHoldTimer()
    if (heldRef.current) return
    heldRef.current = true
    setHeld(true)
    paintOpticalPosition(xSpringRef.current.x, slotWidthRef.current, true)
  }, [clearHoldTimer, paintOpticalPosition])

  // Self-stopping rAF loop synchronizing lens & counter-translated inner strip on the exact same frame
  useEffect(() => {
    const loop = createSpringLoop((dt) => {
      const reduced = isReducedMotion()
      const xS = xSpringRef.current
      const moving = xS.step(dt, reduced)
      paintOpticalPosition(xS.x, slotWidthRef.current, heldRef.current)
      return moving
    })
    loopRef.current = loop
    return () => {
      clearHoldTimer()
      if (pendingSelectRafRef.current !== null) {
        window.cancelAnimationFrame(pendingSelectRafRef.current)
        pendingSelectRafRef.current = null
      }
      if (pendingSelectTimerRef.current !== null) {
        window.clearTimeout(pendingSelectTimerRef.current)
        pendingSelectTimerRef.current = null
      }
      loop.destroy()
      loopRef.current = null
    }
  }, [clearHoldTimer, paintOpticalPosition])

  // Measure slot width reactively via ResizeObserver
  useLayoutEffect(() => {
    const el = navRef.current
    if (!el || items.length === 0) return
    const measure = (): void => {
      const rect = el.getBoundingClientRect()
      const inner = Math.max(0, rect.width - PAD_X * 2)
      if (inner > 0) {
        const prevSw = slotWidthRef.current
        const nextSw = inner / items.length
        const isFirstInit = !initializedRef.current
        const widthChanged = Math.abs(nextSw - prevSw) > 0.5
        if (!isFirstInit && !widthChanged) return

        slotWidthRef.current = nextSw
        setSlotWidth(nextSw)
        if (!heldRef.current && pointerStateRef.current.pointerId === null) {
          const idx = optimisticIdxRef.current ?? activeIndexRef.current
          const targetTx = idx * nextSw
          xSpringRef.current.snap(targetTx)
          initializedRef.current = true
          paintOpticalPosition(targetTx, nextSw, false)
        }
      }
    }
    measure()
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure)
      ro.observe(el)
      return () => ro.disconnect()
    }
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [items.length, paintOpticalPosition])

  // Sync lens to activeIndex whenever not actively held/scrubbing
  useEffect(() => {
    if (optimisticIdxRef.current === activeIndex) {
      optimisticIdxRef.current = null
    }
    if (heldRef.current || pointerStateRef.current.pointerId !== null) return

    const sw = slotWidthRef.current
    const targetTx = activeIndex * sw
    const xS = xSpringRef.current

    if (!initializedRef.current || isReducedMotion()) {
      initializedRef.current = true
      xS.snap(targetTx)
      paintOpticalPosition(targetTx, sw, false)
      return
    }

    if (Math.abs(xS.to - targetTx) > 0.5 || Math.abs(xS.x - targetTx) > 0.5) {
      xS.tune(POP_SETTLE_SPRING[0], POP_SETTLE_SPRING[1]).set(targetTx)
      loopRef.current?.wake()
    }
  }, [activeIndex, slotWidth, paintOpticalPosition])

  const computeFromCachedRect = useCallback(
    (clientX: number, navLeft: number, sw: number) => {
      const localX = clientX - navLeft
      return computePrismLensState(localX, PAD_X, sw, items.length)
    },
    [items.length]
  )

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const el = navRef.current
    if (!el || items.length === 0) return

    const rect = el.getBoundingClientRect()
    const inner = Math.max(1, rect.width - PAD_X * 2)
    const sw = inner / items.length
    slotWidthRef.current = sw

    const pressed = computeFromCachedRect(e.clientX, rect.left, sw)
    pointerStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastRawX: e.clientX,
      smoothedX: e.clientX,
      navLeft: rect.left,
      navSlotWidth: sw,
      dragging: false,
      lastSnap: pressed.snapIndex,
      suppressClick: false
    }
    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events without active pointer
    }

    clearHoldTimer()
    if (pendingSelectRafRef.current !== null) {
      window.cancelAnimationFrame(pendingSelectRafRef.current)
      pendingSelectRafRef.current = null
    }
    if (pendingSelectTimerRef.current !== null) {
      window.clearTimeout(pendingSelectTimerRef.current)
      pendingSelectTimerRef.current = null
    }
    const pointerId = e.pointerId
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null
      if (pointerStateRef.current.pointerId === pointerId) {
        enterHeld()
      }
    }, HOLD_DELAY_MS)

    // Anchor cleanly to the pressed slot's center (never jump to off-center finger noise)
    const slotCenterTx = pressed.snapIndex * sw
    if (isReducedMotion()) {
      xSpringRef.current.snap(slotCenterTx)
      paintOpticalPosition(slotCenterTx, sw, false)
    } else {
      xSpringRef.current.tune(PRESS_GLIDE_SPRING[0], PRESS_GLIDE_SPRING[1]).set(slotCenterTx)
      paintOpticalPosition(xSpringRef.current.x, sw, false)
      loopRef.current?.wake()
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>): void => {
    const ps = pointerStateRef.current
    if (ps.pointerId !== e.pointerId) return

    const dxFromStart = e.clientX - ps.startX
    if (!ps.dragging) {
      // Hold deadzone: resting thumb micro-tremor never twitches the popped prism lens
      if (Math.abs(dxFromStart) < DRAG_DEADZONE_PX) return
      ps.dragging = true
      ps.lastRawX = e.clientX
      ps.smoothedX = e.clientX
      enterHeld()
    } else {
      // Sub-pixel capacitive noise filter while holding still during a drag
      if (Math.abs(e.clientX - ps.lastRawX) < POINTER_NOISE_PX) return
      ps.lastRawX = e.clientX
      ps.smoothedX = ps.smoothedX * 0.42 + e.clientX * 0.58
    }

    const state = computeFromCachedRect(ps.smoothedX, ps.navLeft, ps.navSlotWidth)
    ps.lastSnap = state.snapIndex
    const maxTx = Math.max(0, (items.length - 1) * ps.navSlotWidth)
    const rawTx = ps.smoothedX - ps.navLeft - PAD_X - ps.navSlotWidth / 2
    const elasticTx = rubber(rawTx, 0, maxTx, 0.28)
    if (isReducedMotion()) {
      xSpringRef.current.snap(state.lensTranslateX)
      paintOpticalPosition(state.lensTranslateX, ps.navSlotWidth, true)
    } else {
      xSpringRef.current.tune(SCRUB_SPRING[0], SCRUB_SPRING[1]).set(elasticTx)
      loopRef.current?.wake()
    }
  }

  const finishPointer = (e: React.PointerEvent<HTMLElement>, commit: boolean): void => {
    const ps = pointerStateRef.current
    if (ps.pointerId !== e.pointerId) return
    clearHoldTimer()
    const wasDragging = ps.dragging
    const sw = ps.navSlotWidth || slotWidthRef.current
    const navLeft = ps.navLeft
    const fallbackSnap = ps.lastSnap
    ps.pointerId = null
    ps.dragging = false

    const el = navRef.current
    if (el) {
      try {
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      } catch {
        // Ignore
      }
    }

    const wasHeld = heldRef.current
    if (wasHeld) {
      heldRef.current = false
      setHeld(false)
    }
    if (wasDragging) {
      ps.suppressClick = true
      window.setTimeout(() => {
        ps.suppressClick = false
      }, 60)
    }

    const releaseX = wasDragging ? ps.smoothedX : e.clientX
    const state = computeFromCachedRect(releaseX, navLeft, sw)
    const targetIdx = commit ? (wasDragging ? state.snapIndex : fallbackSnap) : activeIndex
    const targetTx = targetIdx * sw
    const isEdgeSlot = targetIdx === 0 || targetIdx === items.length - 1
    const settleSpring = isEdgeSlot ? EDGE_SETTLE_SPRING : POP_SETTLE_SPRING

    optimisticIdxRef.current = targetIdx
    if (isReducedMotion()) {
      xSpringRef.current.snap(targetTx)
      paintOpticalPosition(targetTx, sw, false)
    } else {
      xSpringRef.current.tune(settleSpring[0], settleSpring[1]).set(targetTx)
      paintOpticalPosition(xSpringRef.current.x, sw, false)
      loopRef.current?.wake()
    }

    if (commit && items[targetIdx] && items[targetIdx].id !== activeId) {
      const targetId = items[targetIdx].id
      if (pendingSelectRafRef.current !== null) {
        window.cancelAnimationFrame(pendingSelectRafRef.current)
        pendingSelectRafRef.current = null
      }
      if (pendingSelectTimerRef.current !== null) {
        window.clearTimeout(pendingSelectTimerRef.current)
        pendingSelectTimerRef.current = null
      }
      const dispatchSelect = (): void => {
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          pendingSelectRafRef.current = window.requestAnimationFrame(() => {
            pendingSelectRafRef.current = null
            React.startTransition(() => {
              onSelectRef.current(targetId)
            })
          })
        } else {
          React.startTransition(() => {
            onSelectRef.current(targetId)
          })
        }
      }
      if ((wasDragging || wasHeld) && !isReducedMotion() && typeof window !== 'undefined') {
        pendingSelectTimerRef.current = window.setTimeout(() => {
          pendingSelectTimerRef.current = null
          dispatchSelect()
        }, DRAG_COMMIT_DELAY_MS)
      } else {
        dispatchSelect()
      }
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number): void => {
    if (items.length === 0) return
    let nextIdx: number | null = null
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % items.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = items.length - 1

    if (nextIdx !== null) {
      e.preventDefault()
      btnRefs.current[nextIdx]?.focus()
      onSelect(items[nextIdx].id)
    }
  }

  const rootClasses = [
    'dawn-prism-dock',
    variant === 'standalone' ? 'dawn-prism-dock--standalone' : 'dawn-prism-dock--embedded',
    held ? 'is-held' : '',
    className ?? ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <nav
      ref={navRef}
      className={rootClasses}
      aria-label={ariaLabel}
      style={
        {
          '--dawn-prism-count': items.length,
          '--dawn-prism-slot': `${slotWidth}px`
        } as React.CSSProperties
      }
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, true)}
      onPointerCancel={(e) => finishPointer(e, false)}
    >
      {/* Refractive sliding prism lens containing counter-translated magnified icon strip */}
      <i
        ref={lensRef}
        className="dawn-prism-lens"
        aria-hidden="true"
        style={{ width: `${slotWidth}px` }}
      >
        <span
          ref={magRef}
          className="dawn-prism-mag"
          style={{ width: `${slotWidth * items.length}px` }}
        >
          {items.map((item) => (
            <b
              key={item.id}
              className="dawn-prism-mag-slot"
              style={{ width: `${slotWidth}px` }}
            >
              <span className="dawn-prism-mag-icon">{item.icon}</span>
              <span className="dawn-prism-mag-label">{item.label}</span>
            </b>
          ))}
        </span>
      </i>

      {items.map((item, idx) => {
        const isActive = item.id === activeId
        return (
          <button
            key={item.id}
            ref={(node) => {
              btnRefs.current[idx] = node
            }}
            type="button"
            className={`dawn-prism-btn${itemClassName ? ` ${itemClassName}` : ''}${isActive ? ' active' : ''}`}
            aria-pressed={isActive}
            aria-current={isActive ? 'page' : undefined}
            aria-label={item.ariaLabel ?? item.label}
            data-tutorial-id={item.dataTutorialId}
            onClick={(e) => {
              if (pointerStateRef.current.suppressClick) return
              // Keyboard activation (detail === 0) or direct click fallback
              if (e.detail === 0 && item.id !== activeId) {
                onSelect(item.id)
              }
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
          >
            <i className="dawn-prism-icon" aria-hidden="true" style={{ fontStyle: 'normal' }}>
              {item.icon}
              {item.badge !== undefined && item.badge !== '' && item.badge !== 0 && (
                <em className="dawn-prism-badge" style={{ fontStyle: 'normal' }}>{item.badge}</em>
              )}
            </i>
            <span className="dawn-prism-label">{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

export default PrismDock
