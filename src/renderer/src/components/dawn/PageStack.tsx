/**
 * Adapted from DawnUI (page-stack: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/page-stack.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  clamp,
  createSpringLoop,
  DimSpring,
  evaluateDismissGesture,
  isReducedMotion,
  Track,
  type SpringLoopHandle
} from './gesturePhysics'

export interface PageStackLayer {
  id: string
  title?: string
  content: React.ReactNode
}

export interface PageStackProps {
  /** Underlying root content that recedes smoothly when a secondary page is stacked on top. */
  children: React.ReactNode
  /** Convenience single-layer mode: whether secondary page is open */
  open?: boolean
  /** Convenience single-layer mode: secondary page content */
  overlay?: React.ReactNode
  /** Convenience single-layer mode: optional top bar title */
  overlayTitle?: string
  /** Convenience single-layer mode: called when dismissed via pull-down, edge-swipe, top strip tap, or Esc */
  onClose?: () => void
  /** Multi-layer stack mode (takes precedence over `open`/`overlay` when provided) */
  layers?: readonly PageStackLayer[]
  /** Multi-layer mode pop handler */
  onPop?: () => void
  /** Render stacked sheet layers in a body portal (default true so overlays escape scroll/overflow clips). */
  portal?: boolean
  /** Top peek offset in px so underlying page edge remains visible & tappable */
  topOffset?: number
  className?: string
}

const LAYER_STEP = 12

export function PageStack({
  children,
  open = false,
  overlay,
  overlayTitle,
  onClose,
  layers: explicitLayers,
  onPop,
  portal = true,
  topOffset = 18,
  className
}: PageStackProps): JSX.Element {
  const activeLayers: readonly PageStackLayer[] = useMemo(() => {
    if (explicitLayers) return explicitLayers
    if (open && overlay !== undefined) {
      return [{ id: '__single__', title: overlayTitle, content: overlay }]
    }
    return []
  }, [explicitLayers, open, overlay, overlayTitle])

  const handlePop = useCallback(() => {
    if (explicitLayers) {
      onPop?.()
    } else {
      onClose?.()
    }
  }, [explicitLayers, onPop, onClose])

  // Retain last rendered layers during close animation so exit glide is visible
  const [renderedLayers, setRenderedLayers] = useState<readonly PageStackLayer[]>(activeLayers)
  const depth = activeLayers.length

  const underRef = useRef<HTMLDivElement | null>(null)
  const underScrimRef = useRef<HTMLDivElement | null>(null)
  const layerRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const scrollRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const springsRef = useRef<Map<string, DimSpring>>(new Map())
  const loopRef = useRef<SpringLoopHandle | null>(null)

  const depthRef = useRef(depth)
  depthRef.current = depth
  const renderedRef = useRef(renderedLayers)
  renderedRef.current = renderedLayers
  const topOffsetRef = useRef(topOffset)
  topOffsetRef.current = topOffset

  const dragRef = useRef<{
    id: string | null
    layerIdx: number
    pointerId: number | null
    touchId: number | null
    mode: 'none' | 'pull-down' | 'edge-right'
    onHeader: boolean
    startX: number
    startY: number
    lastDy: number
    lastDx: number
    track: Track
  }>({
    id: null,
    layerIdx: 0,
    pointerId: null,
    touchId: null,
    mode: 'none',
    onHeader: false,
    startX: 0,
    startY: 0,
    lastDy: 0,
    lastDx: 0,
    track: new Track()
  })

  const getViewportHeight = (): number => {
    if (typeof window === 'undefined') return 720
    return window.innerHeight || 720
  }

  const clearUnderStyles = useCallback(() => {
    const underEl = underRef.current
    if (underEl) {
      underEl.style.transform = ''
      underEl.style.filter = ''
      underEl.style.borderRadius = ''
    }
    if (underScrimRef.current) {
      underScrimRef.current.style.opacity = '0'
      underScrimRef.current.style.pointerEvents = 'none'
    }
  }, [])

  // Sync renderedLayers & spring targets + fast close fallback (<= 260ms)
  useEffect(() => {
    const vh = getViewportHeight()
    if (activeLayers.length > 0) {
      setRenderedLayers(activeLayers)
      for (const layer of activeLayers) {
        let s = springsRef.current.get(layer.id)
        if (!s) {
          s = new DimSpring(vh, [240, 26])
          springsRef.current.set(layer.id, s)
        }
        s.tune(240, 26).set(0)
      }
      for (const [id, s] of springsRef.current.entries()) {
        if (!activeLayers.some((l) => l.id === id)) {
          s.tune(360, 34).set(vh)
        }
      }
      loopRef.current?.wake()
      return
    }

    if (renderedLayers.length > 0) {
      for (const s of springsRef.current.values()) {
        s.tune(360, 34).set(vh)
      }
      loopRef.current?.wake()
      const timer = window.setTimeout(() => {
        if (depthRef.current === 0) {
          springsRef.current.clear()
          clearUnderStyles()
          setRenderedLayers([])
        }
      }, 260)
      return () => window.clearTimeout(timer)
    } else {
      clearUnderStyles()
    }
  }, [activeLayers, renderedLayers.length, clearUnderStyles])

  // Always wake loop AFTER renderedLayers commits to DOM so springs step immediately
  useLayoutEffect(() => {
    if (renderedLayers.length > 0) {
      loopRef.current?.wake()
    }
  }, [renderedLayers])

  // Reset scrollTop when switching sub-pages inside the same single-layer PageStack (e.g. Goals -> Subtasks)
  useEffect(() => {
    if (!open) return
    const scrollEl = scrollRefs.current.get('__single__')
    if (scrollEl) scrollEl.scrollTop = 0
  }, [open, overlayTitle])

  // Escape key pops top layer (capture phase)
  useEffect(() => {
    if (depth === 0) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        handlePop()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [depth, handlePop])

  // Self-stopping spring rAF loop
  useEffect(() => {
    const loop = createSpringLoop((dt) => {
      const reduced = isReducedMotion()
      const vh = getViewportHeight()
      const list = renderedRef.current
      let moving = false

      const progressByIndex: number[] = []

      for (let i = 0; i < list.length; i++) {
        const layer = list[i]
        const s = springsRef.current.get(layer.id)
        if (!s) {
          progressByIndex.push(0)
          continue
        }
        const draggingThis = dragRef.current.id === layer.id && dragRef.current.mode !== 'none'
        if (!draggingThis && s.step(dt, reduced)) moving = true
        const travel = Math.max(1, vh - (topOffsetRef.current + i * LAYER_STEP))
        progressByIndex.push(clamp(1 - s.x / travel, 0, 1))
      }

      // Recede ONLY `.dawn-page-stack-under` (NEVER `.app` or `body`!) while open/animating
      const rootAbove = progressByIndex[0] ?? 0
      const underEl = underRef.current
      if (underEl) {
        if (depthRef.current > 0 || rootAbove > 0.01) {
          const eff = reduced ? (depthRef.current > 0 ? 1 : 0) : rootAbove
          if (eff > 0.01) {
            const scale = 1 - eff * 0.05
            const ty = eff * 8
            underEl.style.transform = `scale(${scale.toFixed(4)}) translate3d(0, ${ty.toFixed(2)}px, 0)`
            if (underEl.style.borderRadius !== '16px') underEl.style.borderRadius = '16px'
          } else {
            underEl.style.transform = ''
            if (underEl.style.borderRadius) underEl.style.borderRadius = ''
          }
        } else {
          // Clear transform completely once closed & settled so descendant backdrop-filter stays alive
          underEl.style.transform = ''
          if (underEl.style.borderRadius) underEl.style.borderRadius = ''
        }
      }
      if (underScrimRef.current) {
        const scrimOp = rootAbove > 0.01 ? clamp(rootAbove * 1.15, 0, 1) : 0
        underScrimRef.current.style.opacity = scrimOp > 0 ? scrimOp.toFixed(3) : '0'
        underScrimRef.current.style.pointerEvents = rootAbove > 0.1 ? 'auto' : 'none'
      }

      // Position each stacked page layer
      let allClosedFar = true
      for (let i = 0; i < list.length; i++) {
        const layer = list[i]
        const el = layerRefs.current.get(layer.id)
        const s = springsRef.current.get(layer.id)
        if (!el || !s) continue
        if (s.x < vh * 0.72) allClosedFar = false
        const above = progressByIndex[i + 1] ?? 0
        const topPx = topOffsetRef.current + i * LAYER_STEP
        const topStr = `${topPx}px`
        if (el.dataset.topPx !== topStr) {
          el.dataset.topPx = topStr
          el.style.top = topStr
        }
        const y = s.x - above * 4
        const scale = reduced ? 1 : 1 - above * 0.05
        if (Math.abs(y) < 0.05 && Math.abs(1 - scale) < 0.0005) {
          el.style.transform = ''
        } else {
          el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`
        }
        el.style.visibility = s.x >= vh - 1 ? 'hidden' : 'visible'
      }

      // Unmount promptly once closed layers slide offscreen
      if (depthRef.current === 0 && list.length > 0 && (!moving || allClosedFar)) {
        springsRef.current.clear()
        clearUnderStyles()
        setRenderedLayers([])
        return false
      }

      return moving
    })

    loopRef.current = loop
    loop.wake()
    return () => {
      loop.destroy()
      loopRef.current = null
      clearUnderStyles()
    }
  }, [clearUnderStyles])

  const beginDrag = useCallback(
    (
      layerId: string,
      layerIdx: number,
      isTop: boolean,
      clientX: number,
      clientY: number,
      target: EventTarget | null,
      pointerId: number | null,
      touchId: number | null
    ): void => {
      if (!isTop) return
      const targetEl = target as Element | null
      if (targetEl?.closest('button, a, input, textarea, select, [data-no-stack-drag]')) return

      const onHeader = Boolean(targetEl?.closest('.dawn-page-stack-header'))
      const scrollEl = scrollRefs.current.get(layerId)
      const atTop = !scrollEl || scrollEl.scrollTop <= 1
      const nearLeftEdge = clientX <= 28

      if (!onHeader && !atTop && !nearLeftEdge) return

      dragRef.current = {
        id: layerId,
        layerIdx,
        pointerId,
        touchId,
        mode: onHeader ? 'pull-down' : 'none',
        onHeader,
        startX: clientX,
        startY: clientY,
        lastDy: 0,
        lastDx: 0,
        track: new Track()
      }
      dragRef.current.track.reset(clientX, clientY)
    },
    []
  )

  const updateDrag = useCallback((clientX: number, clientY: number): void => {
    const dr = dragRef.current
    if (!dr.id) return
    const dx = clientX - dr.startX
    const dy = clientY - dr.startY

    if (dr.mode === 'none') {
      if (dr.startX <= 28 && dx > 10 && dx > Math.abs(dy) * 1.2) {
        dr.mode = 'edge-right'
      } else if (dy > 8 && dy >= Math.abs(dx)) {
        const scrollEl = scrollRefs.current.get(dr.id)
        if (!dr.onHeader && scrollEl && scrollEl.scrollTop > 1) {
          dr.id = null
          dr.pointerId = null
          dr.touchId = null
          return
        }
        dr.mode = 'pull-down'
      } else if (Math.abs(dy) > 12 || Math.abs(dx) > 12) {
        dr.id = null
        dr.pointerId = null
        dr.touchId = null
        return
      } else {
        return
      }
    }

    dr.lastDy = dy
    dr.lastDx = dx
    dr.track.add(clientX, clientY)
    const s = springsRef.current.get(dr.id)
    if (!s) return

    if (dr.mode === 'pull-down') {
      const y = dy >= 0 ? dy : dy * 0.15
      s.snap(y)
    } else if (dr.mode === 'edge-right') {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 390
      const vh = getViewportHeight()
      const progress = clamp(dx / Math.max(180, vw * 0.7), 0, 1)
      s.snap(progress * vh)
    }
    loopRef.current?.wake()
  }, [])

  const finishDrag = useCallback(
    (cancelled: boolean): void => {
      const dr = dragRef.current
      if (!dr.id) return
      const layerId = dr.id
      const mode = dr.mode
      const lastDy = dr.lastDy
      const lastDx = dr.lastDx
      const vel = dr.track.vel()
      dr.id = null
      dr.pointerId = null
      dr.touchId = null
      dr.mode = 'none'
      dr.lastDy = 0
      dr.lastDx = 0

      if (mode === 'none') return
      const s = springsRef.current.get(layerId)
      if (!s) return
      const vh = getViewportHeight()
      const releaseVel = mode === 'edge-right' ? vel.x * 1.3 : vel.y
      const dragDist = mode === 'edge-right' ? lastDx : Math.max(s.x, lastDy)

      if (!cancelled && (dragDist >= 90 || evaluateDismissGesture(dragDist, releaseVel, 90, 300))) {
        s.v = Math.max(0, releaseVel)
        s.tune(360, 34).set(vh)
        loopRef.current?.wake()
        handlePop()
      } else {
        s.v = releaseVel * 0.3
        s.set(0)
        loopRef.current?.wake()
      }
    },
    [handlePop]
  )

  // Window-level pointer + touch listeners so multi-step drags never drop
  useEffect(() => {
    if (renderedLayers.length === 0) return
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
      if (t) updateDrag(t.clientX, t.clientY)
    }
    const onWinTouchEnd = (e: TouchEvent): void => {
      const tid = dragRef.current.touchId
      if (tid === null || dragRef.current.pointerId !== null) return
      if (Array.from(e.changedTouches).some((item) => item.identifier === tid)) finishDrag(false)
    }
    const onWinTouchCancel = (e: TouchEvent): void => {
      const tid = dragRef.current.touchId
      if (tid === null || dragRef.current.pointerId !== null) return
      if (Array.from(e.changedTouches).some((item) => item.identifier === tid)) finishDrag(true)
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
  }, [renderedLayers.length, updateDrag, finishDrag])

  const overlayTree =
    renderedLayers.length > 0 ? (
      <div className="dawn-page-stack-portal" role="presentation">
        <div
          className="dawn-page-stack-backdrop"
          onClick={handlePop}
          aria-hidden="true"
        />
        {renderedLayers.map((layer, idx) => {
          const isTop = idx === renderedLayers.length - 1
          return (
            <div
              key={layer.id}
              ref={(node) => {
                if (node) layerRefs.current.set(layer.id, node)
                else layerRefs.current.delete(layer.id)
              }}
              role="dialog"
              aria-modal="true"
              aria-label={layer.title ?? '二级页面'}
              className="dawn-page-stack-sheet"
              style={{ zIndex: 115 + idx }}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return
                beginDrag(layer.id, idx, isTop, e.clientX, e.clientY, e.target, e.pointerId, null)
              }}
              onTouchStart={(e) => {
                if (dragRef.current.pointerId !== null) return
                const t = e.touches[0]
                if (t) beginDrag(layer.id, idx, isTop, t.clientX, t.clientY, e.target, null, t.identifier)
              }}
            >
              <div className="dawn-page-stack-header">
                <span className="dawn-page-stack-grab" aria-hidden="true" />
                {layer.title && <span className="dawn-page-stack-title">{layer.title}</span>}
                <button
                  type="button"
                  className="dawn-page-stack-close"
                  aria-label="返回"
                  data-no-stack-drag=""
                  onClick={handlePop}
                >
                  完成
                </button>
              </div>
              <div
                ref={(node) => {
                  if (node) scrollRefs.current.set(layer.id, node)
                  else scrollRefs.current.delete(layer.id)
                }}
                className="dawn-page-stack-body"
              >
                {layer.content}
              </div>
            </div>
          )
        })}
      </div>
    ) : null

  return (
    <div className={`dawn-page-stack${depth > 0 ? ' has-stack' : ''}${className ? ` ${className}` : ''}`}>
      <div
        ref={underRef}
        className={`dawn-page-stack-under${depth > 0 ? ' is-receded' : ''}`}
      >
        {children}
        <div
          ref={underScrimRef}
          className="dawn-page-stack-under-scrim"
          aria-hidden="true"
          onClick={handlePop}
        />
      </div>
      {overlayTree &&
        (portal && typeof document !== 'undefined'
          ? createPortal(overlayTree, document.body)
          : overlayTree)}
    </div>
  )
}

export default PageStack
