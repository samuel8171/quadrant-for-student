/**
 * Adapted from DawnUI (zoom-into: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/zoom-into.html)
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
  /** Fullscreen expanded view */
  detail: React.ReactNode
  /** Optional class applied to the grid tile */
  className?: string
  /** Optional flag to disable zoom on a specific card */
  disabled?: boolean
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
  const overlayBackdropRef = useRef<HTMLDivElement | null>(null)
  const detailWrapRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const loopRef = useRef<SpringLoopHandle | null>(null)

  const originRectRef = useRef<RectBox>({ x: 16, y: 120, w: 160, h: 120 })
  const tSpringRef = useRef(new DimSpring(0, [220, 24]))
  const pullSpringRef = useRef(new DimSpring(0, [300, 28]))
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
    const el = slotRefs.current.get(id)
    if (el) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        return { x: r.left, y: r.top, w: r.width, h: r.height }
      }
    }
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390
    return { x: 16, y: 120, w: vw - 32, h: 140 }
  }, [])

  // Trigger open / close spring transitions + hard unmount timer on close (<= 280ms)
  useEffect(() => {
    if (activeId) {
      originRectRef.current = measureSlot(activeId)
      setRenderedId(activeId)
      tSpringRef.current.tune(220, 24).set(1)
      pullSpringRef.current.set(0)
      loopRef.current?.wake()
      return
    }
    if (renderedId) {
      originRectRef.current = measureSlot(renderedId)
      tSpringRef.current.tune(360, 34).set(0)
      pullSpringRef.current.tune(420, 36).set(0)
      loopRef.current?.wake()
      const timer = window.setTimeout(() => {
        if (!activeIdRef.current) {
          if (gridRef.current) {
            gridRef.current.style.transform = ''
            gridRef.current.style.opacity = ''
          }
          setRenderedId(null)
        }
      }, 260)
      return () => window.clearTimeout(timer)
    }
  }, [activeId, renderedId, measureSlot])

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

  // Self-stopping rAF loop
  useEffect(() => {
    if (!renderedId) return

    const loop = createSpringLoop((dt) => {
      const reduced = isReducedMotion()
      const tS = tSpringRef.current
      const pS = pullSpringRef.current

      let moving = false
      if (tS.step(dt, reduced)) moving = true
      if (!dragRef.current.active && pS.step(dt, reduced)) moving = true

      const vw = typeof window !== 'undefined' ? window.innerWidth : 390
      const vh = typeof window !== 'undefined' ? window.innerHeight : 760
      const pull = Math.max(0, pS.x)
      const q = clamp(tS.x * (1 - clamp(pull / 220, 0, 0.58)), 0, 1.08)

      const slot = originRectRef.current
      const x = lerp(slot.x, 0, q)
      const y = lerp(slot.y, 0, q) + pull * 0.55
      const w = lerp(slot.w, vw, q)
      const h = lerp(slot.h, vh, q)
      const radius = lerp(16, pull > 2 ? 22 : 0, q)

      const cardEl = overlayCardRef.current
      if (cardEl) {
        cardEl.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`
        cardEl.style.width = `${Math.max(40, w).toFixed(2)}px`
        cardEl.style.height = `${Math.max(40, h).toFixed(2)}px`
        cardEl.style.borderRadius = `${Math.max(0, radius).toFixed(1)}px`
      }

      const bgEl = overlayBackdropRef.current
      if (bgEl) {
        bgEl.style.opacity = clamp(q, 0, 1).toFixed(3)
      }

      const detailEl = detailWrapRef.current
      if (detailEl) {
        const dOp = clamp((q - 0.35) / 0.55, 0, 1)
        detailEl.style.opacity = dOp.toFixed(3)
      }

      // Recede ONLY our own grid container (never .app / body); clear when settled at 0
      const gridEl = gridRef.current
      if (gridEl) {
        if (q > 0.01 && !reduced) {
          gridEl.style.transform = `scale(${(1 - q * 0.06).toFixed(4)})`
          gridEl.style.opacity = `${(1 - q * 0.35).toFixed(3)}`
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
      active: onBar, // Topbar has touch-action: none -> engage immediately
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
      if (!cancelled && (pull >= 90 || evaluateDismissGesture(pull, vy, 90, 400))) {
        setActiveId(null)
      } else {
        pullSpringRef.current.v = vy * 0.25
        pullSpringRef.current.set(0)
        loopRef.current?.wake()
      }
    },
    [setActiveId]
  )

  // Window-level drag tracking ensures multi-step CDP touch & pointer moves never drop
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
        ref={overlayCardRef}
        role="dialog"
        aria-modal="true"
        aria-label={openItem.title ?? '卡片详情'}
        className="dawn-zoom-surface"
        onPointerDown={onOverlayPointerDown}
        onTouchStart={onOverlayTouchStart}
      >
        <div className="dawn-zoom-topbar">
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
