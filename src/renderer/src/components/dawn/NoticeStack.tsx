/**
 * Adapted from DawnUI (notice-stack: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/notice-stack.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  clamp,
  createSpringLoop,
  DimSpring,
  isReducedMotion,
  SPRING_LIVE,
  Track,
  type SpringLoopHandle
} from './gesturePhysics'

export interface NoticeStackItem {
  id: string
  title: string
  subtitle?: string
  meta?: string
  icon?: React.ReactNode
  tone?: 'default' | 'accent' | 'warning' | 'danger'
  dismissible?: boolean
  onClick?: () => void
  actions?: React.ReactNode
}

export interface NoticeStackProps {
  items: readonly NoticeStackItem[]
  expanded?: boolean
  defaultExpanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
  onDismiss?: (id: string) => void
  title?: string
  collapseLabel?: string
  className?: string
}

interface CardAnim {
  y: DimSpring
  s: DimSpring
  x: DimSpring
  o: DimSpring
  due: number
  dismissing: boolean
  dismissNotified: boolean
}

const CARD_HEIGHT = 68
const CARD_GAP = 8
const STACK_PEEK = 9

export function NoticeStack({
  items,
  expanded: controlledExpanded,
  defaultExpanded = false,
  onExpandedChange,
  onDismiss,
  title = '提醒',
  collapseLabel = '收起',
  className
}: NoticeStackProps): JSX.Element | null {
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(defaultExpanded)
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : uncontrolledExpanded
  const setExpanded = useCallback(
    (next: boolean) => {
      if (controlledExpanded === undefined) setUncontrolledExpanded(next)
      onExpandedChange?.(next)
    },
    [controlledExpanded, onExpandedChange]
  )

  const [dismissingIds, setDismissingIds] = useState<ReadonlySet<string>>(new Set())
  const containerRef = useRef<HTMLDivElement | null>(null)
  const cardElsRef = useRef<Map<string, HTMLDivElement>>(new Map())
  const animsRef = useRef<Map<string, CardAnim>>(new Map())
  const loopRef = useRef<SpringLoopHandle | null>(null)
  const dismissTimersRef = useRef<Map<string, number>>(new Map())
  const lastSwipeEndAtRef = useRef<number>(0)

  const itemsRef = useRef(items)
  itemsRef.current = items
  const expandedRef = useRef(isExpanded)
  expandedRef.current = isExpanded
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss

  const dragRef = useRef<{
    id: string | null
    pointerId: number | null
    touchId: number | null
    startX: number
    startY: number
    lastDx: number
    locked: 'none' | 'horizontal' | 'vertical'
    track: Track
  }>({
    id: null,
    pointerId: null,
    touchId: null,
    startX: 0,
    startY: 0,
    lastDx: 0,
    locked: 'none',
    track: new Track()
  })

  const ensureAnim = useCallback((id: string, idx: number, exp: boolean): CardAnim => {
    let a = animsRef.current.get(id)
    if (!a) {
      const targetY = exp ? idx * (CARD_HEIGHT + CARD_GAP) : Math.min(idx, 2) * STACK_PEEK
      const targetS = exp ? 1 : 1 - Math.min(idx, 2) * 0.06
      const targetO = exp ? 1 : idx < 3 ? 1 : 0
      a = {
        y: new DimSpring(targetY, [230, 21]),
        s: new DimSpring(targetS, [230, 21]),
        x: new DimSpring(0, [260, 24]),
        o: new DimSpring(targetO, SPRING_LIVE),
        due: 0,
        dismissing: false,
        dismissNotified: false
      }
      animsRef.current.set(id, a)
    }
    return a
  }, [])

  const finalizeDismiss = useCallback((id: string) => {
    const a = animsRef.current.get(id)
    if (a?.dismissNotified) return
    if (a) a.dismissNotified = true
    const t = dismissTimersRef.current.get(id)
    if (t !== undefined) {
      window.clearTimeout(t)
      dismissTimersRef.current.delete(id)
    }
    animsRef.current.delete(id)
    onDismissRef.current?.(id)
    setDismissingIds((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }, [])

  const applyTargets = useCallback(
    (stagger: boolean) => {
      const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000
      const exp = expandedRef.current
      let visibleIdx = 0
      for (const item of itemsRef.current) {
        const a = ensureAnim(item.id, visibleIdx, exp)
        if (a.dismissing) continue
        const targetY = exp ? visibleIdx * (CARD_HEIGHT + CARD_GAP) : Math.min(visibleIdx, 2) * STACK_PEEK
        const targetS = exp ? 1 : 1 - Math.min(visibleIdx, 2) * 0.06
        const targetO = exp ? 1 : visibleIdx < 3 ? 1 : 0
        a.y.set(targetY)
        a.s.set(targetS)
        a.o.set(targetO)
        a.due = stagger && !isReducedMotion() ? nowSec + visibleIdx * 0.05 : 0
        visibleIdx++
      }
      loopRef.current?.wake()
    },
    [ensureAnim]
  )

  useEffect(() => {
    const loop = createSpringLoop((dt, nowSec) => {
      const reduced = isReducedMotion()
      let moving = false
      const list = itemsRef.current
      const exp = expandedRef.current
      const completedDismiss: string[] = []
      const width = containerRef.current?.clientWidth || 320

      let visibleRank = 0
      for (let i = 0; i < list.length; i++) {
        const item = list[i]
        const a = animsRef.current.get(item.id)
        if (!a) continue
        const isDraggingThis = dragRef.current.id === item.id && dragRef.current.locked === 'horizontal'

        if (a.due > nowSec && !reduced) {
          moving = true
        } else {
          if (a.y.step(dt, reduced)) moving = true
          if (a.s.step(dt, reduced)) moving = true
          if (!isDraggingThis && a.x.step(dt, reduced)) moving = true
          if (a.o.step(dt, reduced)) moving = true
        }

        const el = cardElsRef.current.get(item.id)
        if (el) {
          const back = exp ? 0 : Math.min(visibleRank, 2)
          const swipeFade = clamp(1 - Math.abs(a.x.x) / (width * 1.25), 0, 1)
          const op = clamp(a.o.x, 0, 1) * swipeFade
          el.style.transform = `translate3d(${a.x.x.toFixed(2)}px, ${a.y.x.toFixed(2)}px, 0) scale(${a.s.x.toFixed(4)})`
          el.style.opacity = op.toFixed(3)
          el.style.zIndex = String(20 - i)
          el.dataset.stackDepth = String(back)
          el.style.pointerEvents = op < 0.05 || a.dismissing ? 'none' : ''
        }

        if (!a.dismissing) {
          visibleRank++
        } else if (!a.dismissNotified && (Math.abs(a.x.x) >= width * 0.65 || a.o.x <= 0.14 || (a.x.rest && a.o.rest))) {
          completedDismiss.push(item.id)
        }
      }

      if (completedDismiss.length > 0) {
        for (const id of completedDismiss) {
          finalizeDismiss(id)
        }
      }

      return moving
    })

    loopRef.current = loop
    applyTargets(false)
    return () => {
      loop.destroy()
      loopRef.current = null
      for (const t of dismissTimersRef.current.values()) {
        window.clearTimeout(t)
      }
      dismissTimersRef.current.clear()
    }
  }, [applyTargets, finalizeDismiss])

  // Re-layout whenever expanded state or items change
  useLayoutEffect(() => {
    const alive = new Set(items.map((it) => it.id))
    for (const key of Array.from(animsRef.current.keys())) {
      if (!alive.has(key)) animsRef.current.delete(key)
    }
    applyTargets(isExpanded)
  }, [items, isExpanded, applyTargets])

  const beginSwipe = useCallback(
    (
      item: NoticeStackItem,
      clientX: number,
      clientY: number,
      target: EventTarget | null,
      pointerId: number | null,
      touchId: number | null
    ): void => {
      if (!expandedRef.current || item.dismissible === false || !onDismissRef.current) return
      if ((target as Element | null)?.closest('button, a, input, [data-no-swipe]')) return
      dragRef.current = {
        id: item.id,
        pointerId,
        touchId,
        startX: clientX,
        startY: clientY,
        lastDx: 0,
        locked: 'none',
        track: new Track()
      }
      dragRef.current.track.reset(clientX, clientY)
    },
    []
  )

  const updateSwipe = useCallback((clientX: number, clientY: number): void => {
    const dr = dragRef.current
    if (!dr.id) return
    const dx = clientX - dr.startX
    const dy = clientY - dr.startY
    if (dr.locked === 'none') {
      if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy)) {
        dr.locked = 'horizontal'
      } else if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        dr.locked = 'vertical'
        return
      } else {
        return
      }
    }
    if (dr.locked !== 'horizontal') return
    dr.lastDx = dx
    dr.track.add(clientX, clientY)
    const a = animsRef.current.get(dr.id)
    if (a) {
      a.x.snap(dx)
      loopRef.current?.wake()
    }
  }, [])

  const finishSwipe = useCallback(
    (cancelled: boolean): void => {
      const dr = dragRef.current
      if (!dr.id) return
      const itemId = dr.id
      const wasHorizontal = dr.locked === 'horizontal'
      const lastDx = dr.lastDx
      const vx = dr.track.vel().x
      dr.id = null
      dr.pointerId = null
      dr.touchId = null
      dr.locked = 'none'
      dr.lastDx = 0

      if (!wasHorizontal) return
      lastSwipeEndAtRef.current = Date.now()
      const a = animsRef.current.get(itemId)
      if (!a) return
      const width = containerRef.current?.clientWidth || 320
      const dist = Math.max(Math.abs(a.x.x), Math.abs(lastDx))
      const shouldDismiss = !cancelled && (dist >= 72 || Math.abs(vx) >= 480)

      if (shouldDismiss) {
        const dir = Math.sign(a.x.x || lastDx || vx || -1)
        a.dismissing = true
        a.x.v = vx
        a.x.tune(340, 30).set(dir * (width + 60))
        a.o.set(0)
        setDismissingIds((prev) => new Set(prev).add(itemId))
        applyTargets(false)
        // Hard fallback guarantees onDismiss fires within 220ms and remaining cards refill
        const timer = window.setTimeout(() => finalizeDismiss(itemId), 220)
        dismissTimersRef.current.set(itemId, timer)
      } else {
        a.x.v = vx * 0.4
        a.x.set(0)
        loopRef.current?.wake()
      }
    },
    [applyTargets, finalizeDismiss]
  )

  // Window-level drag tracking ensures multi-step pointer & touch swipes never drop
  useEffect(() => {
    const onWinPointerMove = (e: PointerEvent): void => {
      if (dragRef.current.pointerId !== e.pointerId) return
      updateSwipe(e.clientX, e.clientY)
    }
    const onWinPointerUp = (e: PointerEvent): void => {
      if (dragRef.current.pointerId !== e.pointerId) return
      finishSwipe(false)
    }
    const onWinPointerCancel = (e: PointerEvent): void => {
      if (dragRef.current.pointerId !== e.pointerId) return
      finishSwipe(true)
    }
    const onWinTouchMove = (e: TouchEvent): void => {
      const tid = dragRef.current.touchId
      if (tid === null || dragRef.current.pointerId !== null) return
      const t = Array.from(e.touches).find((item) => item.identifier === tid)
      if (t) updateSwipe(t.clientX, t.clientY)
    }
    const onWinTouchEnd = (e: TouchEvent): void => {
      const tid = dragRef.current.touchId
      if (tid === null || dragRef.current.pointerId !== null) return
      if (Array.from(e.changedTouches).some((item) => item.identifier === tid)) finishSwipe(false)
    }
    const onWinTouchCancel = (e: TouchEvent): void => {
      const tid = dragRef.current.touchId
      if (tid === null || dragRef.current.pointerId !== null) return
      if (Array.from(e.changedTouches).some((item) => item.identifier === tid)) finishSwipe(true)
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
  }, [updateSwipe, finishSwipe])

  if (items.length === 0) return null

  const activeItemsCount = items.filter((it) => !dismissingIds.has(it.id)).length
  const visibleCollapsed = Math.min(Math.max(activeItemsCount, 1), 3)
  const stageHeight = isExpanded
    ? Math.max(CARD_HEIGHT, activeItemsCount * CARD_HEIGHT + Math.max(0, activeItemsCount - 1) * CARD_GAP)
    : CARD_HEIGHT + (visibleCollapsed - 1) * STACK_PEEK

  return (
    <section
      className={`dawn-notice-stack${isExpanded ? ' is-expanded' : ''}${className ? ` ${className}` : ''}`}
      aria-label={title}
    >
      {items.length > 1 && (
        <div className="dawn-notice-header">
          <span className="dawn-notice-heading">
            {title}
            <span className="dawn-notice-count">{activeItemsCount}</span>
          </span>
          <button
            type="button"
            className="dawn-notice-toggle"
            aria-expanded={isExpanded}
            onClick={() => setExpanded(!isExpanded)}
          >
            {isExpanded ? collapseLabel : '展开全部'}
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        className="dawn-notice-stage"
        style={{ height: `${stageHeight}px` }}
      >
        {items.map((item, idx) => (
          <div
            key={item.id}
            ref={(node) => {
              if (node) cardElsRef.current.set(item.id, node)
              else cardElsRef.current.delete(item.id)
            }}
            role="button"
            tabIndex={!isExpanded && idx > 0 ? -1 : 0}
            className={`dawn-notice-card dawn-notice-card--${item.tone ?? 'default'}`}
            data-stack-depth={isExpanded ? '0' : String(Math.min(idx, 2))}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return
              beginSwipe(item, e.clientX, e.clientY, e.target, e.pointerId, null)
            }}
            onTouchStart={(e) => {
              if (dragRef.current.pointerId !== null) return
              const t = e.touches[0]
              if (t) beginSwipe(item, t.clientX, t.clientY, e.target, null, t.identifier)
            }}
            onClick={(e) => {
              if (Date.now() - lastSwipeEndAtRef.current < 260) return
              if ((e.target as Element | null)?.closest('button, a, input, [data-no-swipe]')) return
              if (!isExpanded && items.length > 1) {
                setExpanded(true)
              } else {
                item.onClick?.()
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                if (!isExpanded && items.length > 1) setExpanded(true)
                else item.onClick?.()
              }
            }}
          >
            {item.icon && (
              <span className="dawn-notice-icon" aria-hidden="true">
                {item.icon}
              </span>
            )}
            <div className="dawn-notice-body">
              <div className="dawn-notice-row">
                <span className="dawn-notice-title">{item.title}</span>
                {item.meta && <span className="dawn-notice-meta">{item.meta}</span>}
              </div>
              {item.subtitle && <div className="dawn-notice-sub">{item.subtitle}</div>}
            </div>
            {item.actions && (
              <div className="dawn-notice-actions" data-no-swipe="">
                {item.actions}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

export default NoticeStack
