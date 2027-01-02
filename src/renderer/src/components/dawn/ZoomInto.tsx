/**
 * Adapted from DawnUI (zoom-into: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/zoom-into.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  clamp,
  createSpringLoop,
  DimSpring,
  evaluateDismissGesture,
  isReducedMotion,
  lerp,
  Track,
  type SpringLoopHandle
} from './gesturePhysics'

export interface ZoomIntoItem {
  id: string
  title?: string
  /** Compact grid card view */
  card: React.ReactNode
  /** Maximized card view */
  detail: React.ReactNode
  /** Optional class applied to the grid tile */
  className?: string
  /** Optional flag to disable zoom on a specific card */
  disabled?: boolean
  /** Optional tutorial spotlight anchor id attached to the grid tile */
  dataTutorialId?: string
}

export interface ZoomIntoProps {
  items: readonly ZoomIntoItem[]
  /** Controlled expanded card id */
  activeId?: string | null
  onActiveIdChange?: (id: string | null) => void
  /** Number of grid columns on mobile/compact layout (default 2) */
  columns?: number
  className?: string
  closeLabel?: string
}

interface RectBox {
  x: number
  y: number
  w: number
  h: number
}

function readViewportMetrics(): { vw: number; vh: number; safeTop: number; safeBottom: number } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { vw: 390, vh: 760, safeTop: 0, safeBottom: 0 }
  }
  const style = window.getComputedStyle(document.documentElement)
  const parsePx = (prop: string, fallback: number): number => {
    const raw = style.getPropertyValue(prop).trim()
    if (raw.endsWith('px')) {
      const n = parseFloat(raw)
      if (Number.isFinite(n) && n >= 0) return n
    }
    return fallback
  }
  const vw = document.documentElement.clientWidth || window.innerWidth || 390
  const appH = parsePx('--app-height', 0)
  const vh = appH > 100 ? Math.min(appH, window.innerHeight || appH) : window.innerHeight || 760
  const safeTop = parsePx('--safe-top', 0)
  const safeBottom = parsePx('--safe-bottom', 0)
  return { vw, vh, safeTop, safeBottom }
}

export function ZoomInto({
  items,
  activeId: controlledActiveId,
  onActiveIdChange,
  columns = 2,
  className,
  closeLabel = '收起'
}: ZoomIntoProps): JSX.Element {
  const [uncontrolledId, setUncontrolledId] = useState<string | null>(null)
  const activeId = controlledActiveId !== undefined ? controlledActiveId : uncontrolledId

  const setActiveId = useCallback(
    (next: string | null) => {
      if (controlledActiveId === undefined) setUncontrolledId(next)
      onActiveIdChange?.(next)
    },
    [controlledActiveId, onActiveIdChange]
  )

  // Keep last active item rendered until zoom-out spring settles
  const [renderedId, setRenderedId] = useState<string | null>(activeId)
  const slotRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const gridRef = useRef<HTMLDivElement | null>(null)
  const overlayCardRef = useRef<HTMLDivElement | null>(null)
  const overlayShadowRef = useRef<HTMLDivElement | null>(null)
  const overlayBackdropRef = useRef<HTMLDivElement | null>(null)
  const topbarRef = useRef<HTMLDivElement | null>(null)
  const detailWrapRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const loopRef = useRef<SpringLoopHandle | null>(null)

  const originRectRef = useRef<RectBox>({ x: 16, y: 120, w: 160, h: 120 })
  const targetRectRef = useRef<RectBox>({ x: 14, y: 64, w: 362, h: 520 })
  const tSpringRef = useRef(new DimSpring(0, [200, 22]))
  const pullSpringRef = useRef(new DimSpring(0, [260, 24]))
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId

  const dragRef = useRef<{
    pointerId: number | null
    touchId: number | null
    startX: number
    startY: number
    lastDy: number
    onTopbar: boolean
    active: boolean
    track: Track
  }>({
    pointerId: null,
    touchId: null,
    startX: 0,
    startY: 0,
    lastDy: 0,
    onTopbar: false,
    active: false,
    track: new Track()
  })

  const measureSlot = useCallback((id: string): RectBox => {
    const { vw, vh } = readViewportMetrics()
    const el = slotRefs.current.get(id)
    if (el) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        return {
          x: clamp(r.left, 8, Math.max(8, vw - r.width - 8)),
          y: clamp(r.top, 8, Math.max(8, vh - r.height - 8)),
          w: Math.min(r.width, vw - 16),
          h: Math.min(r.height, vh - 16)
        }
      }
    }
    return { x: 16, y: 120, w: vw - 32, h: 140 }
  }, [])

  /**
   * Compute DawnUI Zoom Into maximized floating card bounds strictly inside safe viewport:
   * generous inset around all 4 edges so it reads unmistakably as a maximized card (not a
   * full-bleed page) and is mathematically guaranteed never to escape the viewport.
   */
  const computeTargetCardRect = useCallback((): RectBox => {
    const { vw, vh, safeTop, safeBottom } = readViewportMetrics()
    const marginX = clamp(Math.round(vw * 0.045), 14, 22)
    const topMargin = safeTop + 20
    const bottomMargin = safeBottom + 20
    const maxW = Math.max(240, vw - marginX * 2)
    const maxH = Math.max(260, vh - topMargin - bottomMargin)

    const topbarH = topbarRef.current?.getBoundingClientRect().height ?? 44
    const contentH = detailWrapRef.current?.scrollHeight ?? 0
    const scrollPadY = 26
    const preferredH = contentH > 0 ? Math.ceil(topbarH + contentH + scrollPadY) : Math.round(maxH * 0.72)
    const h = clamp(preferredH, Math.min(280, maxH), maxH)
    const x = Math.round((vw - maxW) / 2)
    const y = Math.round(topMargin + Math.max(0, (maxH - h) / 2))

    return { x, y, w: maxW, h }
  }, [])

  // Trigger open / close spring transitions + hard unmount timer on close (<= 280ms)
  useEffect(() => {
    if (activeId) {
      originRectRef.current = measureSlot(activeId)
      targetRectRef.current = computeTargetCardRect()
      setRenderedId(activeId)
      tSpringRef.current.tune(200, 22).set(1)
      pullSpringRef.current.set(0)
      loopRef.current?.wake()
      return
    }
    if (renderedId) {
      originRectRef.current = measureSlot(renderedId)
      tSpringRef.current.tune(340, 32).set(0)
      pullSpringRef.current.tune(400, 34).set(0)
      loopRef.current?.wake()
      const timer = window.setTimeout(() => {
        if (!activeIdRef.current) {
          if (gridRef.current) {
            gridRef.current.style.transform = ''
            gridRef.current.style.filter = ''
            gridRef.current.style.opacity = ''
          }
          setRenderedId(null)
        }
      }, 280)
      return () => window.clearTimeout(timer)
    }
  }, [activeId, renderedId, measureSlot, computeTargetCardRect])

  // Re-measure maximized card bounds whenever detail content mounts or resizes
  useLayoutEffect(() => {
    if (!renderedId) return
    const updateBounds = (): void => {
      targetRectRef.current = computeTargetCardRect()
      loopRef.current?.wake()
    }
    updateBounds()
    const detailEl = detailWrapRef.current
    if (typeof ResizeObserver !== 'undefined' && detailEl) {
      const ro = new ResizeObserver(updateBounds)
      ro.observe(detailEl)
      window.addEventListener('resize', updateBounds)
      return () => {
        ro.disconnect()
        window.removeEventListener('resize', updateBounds)
      }
    }
    window.addEventListener('resize', updateBounds)
    return () => window.removeEventListener('resize', updateBounds)
  }, [renderedId, computeTargetCardRect])

  // Escape key closes zoomed card (capture phase)
  useEffect(() => {
    if (!activeId) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setActiveId(null)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [activeId, setActiveId])

  // Self-stopping rAF loop implementing DawnUI Zoom Into depth & pull-to-shrink physics (GPU FLIP)
  useEffect(() => {
    if (!renderedId) return
    let lockedW = 0
    let lockedH = 0

    const loop = createSpringLoop((dt) => {
      const reduced = isReducedMotion()
      const tS = tSpringRef.current
      const pS = pullSpringRef.current

      let moving = false
      if (tS.step(dt, reduced)) moving = true
      if (!dragRef.current.active && pS.step(dt, reduced)) moving = true

      const { vw, vh, safeTop, safeBottom } = readViewportMetrics()
      const pull = Math.max(0, pS.x)
      // DawnUI zoom-into: pulling down continuously shrinks the card back toward its grid slot
      const q = clamp(tS.x * (1 - clamp(pull / 200, 0, 0.58)), 0, 1.04)

      const slot = originRectRef.current
      const full = targetRectRef.current
      const fullW = Math.max(48, full.w)
      const fullH = Math.max(48, full.h)

      const rawW = lerp(slot.w, fullW, q)
      const rawH = lerp(slot.h, fullH, q)
      const w = clamp(rawW, 48, Math.max(48, vw - 16))
      const h = clamp(rawH, 48, Math.max(48, vh - safeTop - safeBottom - 16))

      const rawX = lerp(slot.x, full.x, q)
      const rawY = lerp(slot.y, full.y, q) + pull * 0.52
      // Strict viewport guard: card can never escape page boundaries even during spring overshoot
      const x = clamp(rawX, 8, Math.max(8, vw - w - 8))
      const y = clamp(rawY, safeTop + 8, Math.max(safeTop + 8, vh - safeBottom - h - 8))
      const radius = lerp(16, 24, clamp(q, 0, 1))
      const sx = clamp(w / fullW, 0.12, 1.15)
      const sy = clamp(h / fullH, 0.12, 1.15)
      const isSettledFull =
        !moving && !dragRef.current.active && Math.abs(sx - 1) < 0.002 && Math.abs(sy - 1) < 0.002
      const transformStr = isSettledFull
        ? `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`
        : `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale3d(${sx.toFixed(4)}, ${sy.toFixed(4)}, 1)`
      const radiusStr = isSettledFull
        ? `${radius.toFixed(1)}px`
        : `${(radius / sx).toFixed(2)}px / ${(radius / sy).toFixed(2)}px`

      const cardEl = overlayCardRef.current
      if (cardEl) {
        if (lockedW !== fullW || lockedH !== fullH) {
          lockedW = fullW
          lockedH = fullH
          cardEl.style.width = `${fullW.toFixed(2)}px`
          cardEl.style.height = `${fullH.toFixed(2)}px`
        }
        cardEl.style.transform = transformStr
        cardEl.style.borderRadius = radiusStr
      }

      const shadowEl = overlayShadowRef.current
      if (shadowEl) {
        if (shadowEl.dataset.w !== `${fullW}` || shadowEl.dataset.h !== `${fullH}`) {
          shadowEl.dataset.w = `${fullW}`
          shadowEl.dataset.h = `${fullH}`
          shadowEl.style.width = `${fullW.toFixed(2)}px`
          shadowEl.style.height = `${fullH.toFixed(2)}px`
        }
        shadowEl.style.transform = transformStr
        shadowEl.style.borderRadius = radiusStr
        shadowEl.style.opacity = clamp(0.18 + clamp(q, 0, 1.15) * 0.82, 0, 1).toFixed(3)
      }

      const bgEl = overlayBackdropRef.current
      if (bgEl) {
        bgEl.style.opacity = clamp(q, 0, 1).toFixed(3)
      }

      const detailEl = detailWrapRef.current
      if (detailEl) {
        const dOp = clamp((q - 0.32) / 0.52, 0, 1)
        detailEl.style.opacity = dOp.toFixed(3)
        detailEl.style.transform = reduced ? '' : `translateY(${((1 - dOp) * 6).toFixed(2)}px)`
      }

      // Recede ONLY our own grid container (never .app / body); clear when settled at 0
      const gridEl = gridRef.current
      if (gridEl) {
        if (q > 0.01 && !reduced) {
          gridEl.style.transform = `scale(${(1 - q * 0.07).toFixed(4)})`
          gridEl.style.opacity = `${(1 - q * 0.38).toFixed(3)}`
        } else {
          gridEl.style.transform = ''
          gridEl.style.opacity = ''
        }
      }

      if (!activeIdRef.current && tS.x <= 0.03) {
        if (gridEl) {
          gridEl.style.transform = ''
          gridEl.style.opacity = ''
        }
        setRenderedId(null)
        return false
      }

      return moving
    })

    loopRef.current = loop
    loop.wake()
    return () => {
      loop.destroy()
      loopRef.current = null
      if (gridRef.current) {
        gridRef.current.style.transform = ''
        gridRef.current.style.opacity = ''
      }
    }
  }, [renderedId])

  const beginDrag = useCallback((clientX: number, clientY: number, target: EventTarget | null, pointerId: number | null, touchId: number | null) => {
    const targetEl = target as Element | null
    if (targetEl?.closest('button, a, input, textarea, select, [data-no-zoom-drag]')) {
      return false
    }
    const onBar = Boolean(targetEl?.closest('.dawn-zoom-topbar'))
    const scrollEl = scrollRef.current
    if (!onBar && scrollEl && scrollEl.scrollTop > 1) return false

    dragRef.current = {
      pointerId,
      touchId,
      startX: clientX,
      startY: clientY,
      lastDy: 0,
      onTopbar: onBar,
      active: onBar,
      track: new Track()
    }
    dragRef.current.track.reset(clientX, clientY)
    return true
  }, [])

  const updateDrag = useCallback((clientX: number, clientY: number): void => {
    const dr = dragRef.current
    const dy = clientY - dr.startY
    const dx = clientX - dr.startX

    if (!dr.active) {
      if (dy > 8 && dy >= Math.abs(dx)) {
        const scrollEl = scrollRef.current
        if (!dr.onTopbar && scrollEl && scrollEl.scrollTop > 1) {
          dr.pointerId = null
          dr.touchId = null
          return
        }
        dr.active = true
      } else if (dy < -10 || Math.abs(dx) > 14) {
        dr.pointerId = null
        dr.touchId = null
        return
      } else {
        return
      }
    }

    dr.lastDy = dy
    dr.track.add(clientX, clientY)
    pullSpringRef.current.snap(Math.max(0, dy))
    loopRef.current?.wake()
  }, [])

  const finishDrag = useCallback(
    (cancelled: boolean): void => {
      const dr = dragRef.current
      const wasActive = dr.active
      const lastDy = dr.lastDy
      const vy = dr.track.vel().y
      dr.pointerId = null
      dr.touchId = null
      dr.active = false
      dr.lastDy = 0

      if (!wasActive) return
      const pull = Math.max(pullSpringRef.current.x, lastDy)
      if (!cancelled && (pull >= 72 || evaluateDismissGesture(pull, vy, 72, 340))) {
        setActiveId(null)
      } else {
        pullSpringRef.current.v = vy * 0.25
        pullSpringRef.current.set(0)
        loopRef.current?.wake()
      }
    },
    [setActiveId]
  )

  useEffect(() => {
    if (!renderedId) return
    const onWinPointerMove = (e: PointerEvent): void => {
      if (dragRef.current.pointerId !== e.pointerId) return
      updateDrag(e.clientX, e.clientY)
    }
    const onWinPointerUp = (e: PointerEvent): void => {
      if (dragRef.current.pointerId !== e.pointerId) return
      finishDrag(false)
    }
    const onWinPointerCancel = (e: PointerEvent): void => {
      if (dragRef.current.pointerId !== e.pointerId) return
      finishDrag(true)
    }
    const onWinTouchMove = (e: TouchEvent): void => {
      const tid = dragRef.current.touchId
      if (tid === null || dragRef.current.pointerId !== null) return
      const t = Array.from(e.touches).find((item) => item.identifier === tid)
      if (!t) return
      updateDrag(t.clientX, t.clientY)
    }
    const onWinTouchEnd = (e: TouchEvent): void => {
      const tid = dragRef.current.touchId
      if (tid === null || dragRef.current.pointerId !== null) return
      const ended = Array.from(e.changedTouches).some((item) => item.identifier === tid)
      if (ended) finishDrag(false)
    }
    const onWinTouchCancel = (e: TouchEvent): void => {
      const tid = dragRef.current.touchId
      if (tid === null || dragRef.current.pointerId !== null) return
      const ended = Array.from(e.changedTouches).some((item) => item.identifier === tid)
      if (ended) finishDrag(true)
    }

    window.addEventListener('pointermove', onWinPointerMove)
    window.addEventListener('pointerup', onWinPointerUp)
    window.addEventListener('pointercancel', onWinPointerCancel)
    window.addEventListener('touchmove', onWinTouchMove, { passive: true })
    window.addEventListener('touchend', onWinTouchEnd)
    window.addEventListener('touchcancel', onWinTouchCancel)
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove)
      window.removeEventListener('pointerup', onWinPointerUp)
      window.removeEventListener('pointercancel', onWinPointerCancel)
      window.removeEventListener('touchmove', onWinTouchMove)
      window.removeEventListener('touchend', onWinTouchEnd)
      window.removeEventListener('touchcancel', onWinTouchCancel)
    }
  }, [renderedId, updateDrag, finishDrag])

  const openItem = renderedId ? items.find((it) => it.id === renderedId) ?? null : null

  const onOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    beginDrag(e.clientX, e.clientY, e.target, e.pointerId, null)
  }

  const onOverlayTouchStart = (e: React.TouchEvent<HTMLDivElement>): void => {
    if (dragRef.current.pointerId !== null) return
    const t = e.touches[0]
    if (!t) return
    beginDrag(t.clientX, t.clientY, e.target, null, t.identifier)
  }

  const portalTree = openItem ? (
    <div className="dawn-zoom-portal" role="presentation">
      <div
        ref={overlayBackdropRef}
        className="dawn-zoom-backdrop"
        aria-hidden="true"
        onClick={() => setActiveId(null)}
      />
      <div
        ref={overlayShadowRef}
        className="dawn-zoom-shadow"
        aria-hidden="true"
      />
      <div
        ref={overlayCardRef}
        role="dialog"
        aria-modal="true"
        aria-label={openItem.title ?? '卡片详情'}
        className="dawn-zoom-surface"
        onPointerDown={onOverlayPointerDown}
        onTouchStart={onOverlayTouchStart}
      >
        <div ref={topbarRef} className="dawn-zoom-topbar">
          <span className="dawn-zoom-grab" aria-hidden="true" />
          {openItem.title && <span className="dawn-zoom-title">{openItem.title}</span>}
          <button
            type="button"
            className="dawn-zoom-close"
            aria-label={closeLabel}
            data-no-zoom-drag=""
            onClick={() => setActiveId(null)}
          >
            {closeLabel}
          </button>
        </div>
        <div ref={scrollRef} className="dawn-zoom-scroll">
          <div ref={detailWrapRef} className="dawn-zoom-detail">
            {openItem.detail}
          </div>
        </div>
      </div>
    </div>
  ) : null

  return (
    <>
      <div
        ref={gridRef}
        className={`dawn-zoom-grid${className ? ` ${className}` : ''}`}
        style={{ '--dawn-zoom-cols': columns } as React.CSSProperties}
      >
        {items.map((item) => {
          const isGhost = renderedId === item.id
          return (
            <div
              key={item.id}
              ref={(node) => {
                if (node) slotRefs.current.set(item.id, node)
                else slotRefs.current.delete(item.id)
              }}
              role={item.disabled ? undefined : 'button'}
              tabIndex={item.disabled ? undefined : 0}
              className={`dawn-zoom-slot${isGhost ? ' is-ghost' : ''}${item.className ? ` ${item.className}` : ''}`}
              data-tutorial-id={item.dataTutorialId}
              aria-expanded={activeId === item.id}
              onClick={(e) => {
                if (item.disabled) return
                if ((e.target as Element | null)?.closest('button, a, input, [data-no-zoom]')) return
                setActiveId(item.id)
              }}
              onKeyDown={(e) => {
                if (item.disabled) return
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setActiveId(item.id)
                }
              }}
            >
              <div className="dawn-zoom-slot-inner">{item.card}</div>
            </div>
          )
        })}
      </div>
      {portalTree && (typeof document !== 'undefined' ? createPortal(portalTree, document.body) : portalTree)}
    </>
  )
}

export default ZoomInto
