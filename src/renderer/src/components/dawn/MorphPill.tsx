/**
 * Adapted from DawnUI (morph-pill: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/morph-pill.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  clamp,
  createSpringLoop,
  DimSpring,
  isReducedMotion,
  Track,
  type SpringLoopHandle
} from './gesturePhysics'

export interface MorphPillProps {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  compactContent: React.ReactNode
  expandedContent: React.ReactNode
  compactWidth?: number
  compactHeight?: number
  expandedWidth?: number
  expandedHeight?: number
  /** 'bottom' floats above mobile dock at z-index 95; 'top' below safe-top; 'inline' stays in layout flow */
  placement?: 'bottom' | 'top' | 'inline'
  tone?: 'default' | 'work' | 'rest'
  ariaLabel?: string
  className?: string
}

export function MorphPill({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  compactContent,
  expandedContent,
  compactWidth = 148,
  compactHeight = 40,
  expandedWidth = 332,
  expandedHeight = 184,
  placement = 'bottom',
  tone = 'default',
  ariaLabel = '状态胶囊',
  className
}: MorphPillProps): JSX.Element {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen)
  const isOpen = controlledOpen !== undefined ? controlledOpen : uncontrolledOpen

  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setUncontrolledOpen(next)
      onOpenChange?.(next)
    },
    [controlledOpen, onOpenChange]
  )

  const pillRef = useRef<HTMLDivElement | null>(null)
  const miniRef = useRef<HTMLDivElement | null>(null)
  const fullRef = useRef<HTMLDivElement | null>(null)
  const loopRef = useRef<SpringLoopHandle | null>(null)

  // Signature DawnUI morph-pill dual-axis springs:
  // width leads fast [260, 20], height trails softly with gentle swell [150, 15].
  const wSpringRef = useRef(new DimSpring(isOpen ? expandedWidth : compactWidth, [260, 20]))
  const hSpringRef = useRef(new DimSpring(isOpen ? expandedHeight : compactHeight, [150, 15]))
  const pullSpringRef = useRef(new DimSpring(0, [300, 20]))

  const dimsRef = useRef({ compactWidth, compactHeight, expandedWidth, expandedHeight, placement })
  dimsRef.current = { compactWidth, compactHeight, expandedWidth, expandedHeight, placement }

  const dragRef = useRef<{
    pointerId: number | null
    startX: number
    startY: number
    moved: boolean
    track: Track
  }>({ pointerId: null, startX: 0, startY: 0, moved: false, track: new Track() })

  const getClampedExpandedWidth = useCallback((): number => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390
    return Math.min(dimsRef.current.expandedWidth, Math.max(dimsRef.current.compactWidth + 40, vw - 24))
  }, [])

  // Setup auto-stopping rAF loop (GPU FLIP scale during motion, exact 1:1 settled dimensions when resting)
  useEffect(() => {
    let lockedBaseW = 0
    let lockedBaseH = 0

    const loop = createSpringLoop((dt) => {
      const reduced = isReducedMotion()
      const wS = wSpringRef.current
      const hS = hSpringRef.current
      const pS = pullSpringRef.current

      let moving = false
      if (wS.step(dt, reduced)) moving = true
      if (hS.step(dt, reduced)) moving = true
      if (pS.step(dt, reduced)) moving = true

      const { compactHeight: ph, expandedHeight: oh } = dimsRef.current
      const pull = pS.x
      const ww = Math.max(80, wS.x + Math.max(0, pull) * 0.25)
      const hh = Math.max(ph * 0.85, hS.x + pull)
      const span = Math.max(1, oh - ph)
      const t = clamp((hS.x - ph) / span, 0, 1.2)
      const radius = Math.min(hh / 2, 20 + t * 4)
      const activeMotion = moving || Math.abs(pull) > 0.25

      const pillEl = pillRef.current
      const miniEl = miniRef.current
      const fullEl = fullRef.current
      let invSx = 1
      let invSy = 1

      if (pillEl) {
        if (activeMotion && !reduced) {
          const baseW = Math.max(dimsRef.current.compactWidth, getClampedExpandedWidth())
          const baseH = Math.max(ph, oh)
          if (lockedBaseW !== baseW || lockedBaseH !== baseH) {
            lockedBaseW = baseW
            lockedBaseH = baseH
            pillEl.style.width = `${baseW.toFixed(2)}px`
            pillEl.style.height = `${baseH.toFixed(2)}px`
          }
          const sx = clamp(ww / baseW, 0.2, 1.25)
          const sy = clamp(hh / baseH, 0.15, 1.35)
          invSx = 1 / sx
          invSy = 1 / sy
          pillEl.style.transformOrigin = placement === 'top' ? '50% 0%' : '50% 100%'
          pillEl.style.transform = `scale3d(${sx.toFixed(4)}, ${sy.toFixed(4)}, 1)`
          pillEl.style.borderRadius = `${(radius / sx).toFixed(2)}px / ${(radius / sy).toFixed(2)}px`
        } else {
          lockedBaseW = 0
          lockedBaseH = 0
          pillEl.style.transform = ''
          pillEl.style.width = `${ww.toFixed(2)}px`
          pillEl.style.height = `${hh.toFixed(2)}px`
          pillEl.style.borderRadius = `${radius.toFixed(2)}px`
        }
      }

      if (miniEl) {
        const miniOp = clamp(1 - t * 4, 0, 1)
        miniEl.style.opacity = miniOp.toFixed(3)
        miniEl.style.transform =
          activeMotion && !reduced
            ? `scale3d(${invSx.toFixed(4)}, ${invSy.toFixed(4)}, 1)`
            : ''
        miniEl.style.pointerEvents = miniOp < 0.08 ? 'none' : 'auto'
        miniEl.style.visibility = miniOp <= 0.01 ? 'hidden' : 'visible'
      }

      if (fullEl) {
        const on = clamp((t - 0.6) / 0.32, 0, 1)
        fullEl.style.opacity = on.toFixed(3)
        fullEl.style.transform = reduced
          ? 'none'
          : `translate3d(0, ${((1 - on) * -5).toFixed(2)}px, 0) scale3d(${(0.94 + on * 0.06).toFixed(4)}, ${(0.94 + on * 0.06).toFixed(4)}, 1)`
        fullEl.style.pointerEvents = on < 0.5 ? 'none' : 'auto'
        fullEl.style.visibility = on <= 0.01 ? 'hidden' : 'visible'
      }

      return moving
    })

    loopRef.current = loop
    loop.wake()
    return () => {
      loop.destroy()
      loopRef.current = null
    }
  }, [getClampedExpandedWidth, placement])

  // Target updates when `isOpen` or sizes change
  useEffect(() => {
    const targetW = isOpen ? getClampedExpandedWidth() : compactWidth
    const targetH = isOpen ? expandedHeight : compactHeight
    wSpringRef.current.set(targetW)
    hSpringRef.current.set(targetH)
    pullSpringRef.current.set(0)
    loopRef.current?.wake()
  }, [isOpen, compactWidth, compactHeight, expandedWidth, expandedHeight, getClampedExpandedWidth])

  // Close on Escape or outside click when expanded
  useEffect(() => {
    if (!isOpen) return
    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    const handleOutside = (e: PointerEvent): void => {
      const target = e.target as Node | null
      if (pillRef.current && target && !pillRef.current.contains(target)) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', handleKey)
    window.addEventListener('pointerdown', handleOutside, true)
    return () => {
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('pointerdown', handleOutside, true)
    }
  }, [isOpen, setOpen])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (isOpen && (e.target as Element | null)?.closest('button, a, input, [data-no-morph-drag]')) {
      return
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      track: new Track()
    }
    dragRef.current.track.reset(e.clientX, e.clientY)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const dr = dragRef.current
    if (dr.pointerId !== e.pointerId) return
    const dy = e.clientY - dr.startY
    const dx = e.clientX - dr.startX
    if (Math.hypot(dx, dy) > 5) dr.moved = true
    dr.track.add(e.clientX, e.clientY)

    // Direction toward expansion: pulling UP when bottom-anchored, DOWN when top-anchored
    const expandDelta = placement === 'bottom' ? -dy : dy
    const pullVal =
      expandDelta > 0
        ? (expandDelta * 0.5) / (1 + expandDelta / 60)
        : expandDelta * 0.8
    pullSpringRef.current.snap(clamp(pullVal, -36, 44))
    loopRef.current?.wake()
  }

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const dr = dragRef.current
    if (dr.pointerId !== e.pointerId) return
    const moved = dr.moved
    const vy = dr.track.vel().y
    dr.pointerId = null
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // Ignore
    }

    const pull = pullSpringRef.current.x
    const expandVy = placement === 'bottom' ? -vy : vy
    pullSpringRef.current.set(0)
    loopRef.current?.wake()

    if (cancelled) return
    if (!moved) {
      if (!isOpen) setOpen(true)
      return
    }
    if (!isOpen && (pull > 14 || expandVy > 220)) {
      setOpen(true)
    } else if (isOpen && (pull < -14 || expandVy < -220)) {
      setOpen(false)
    }
  }

  const wrapperClass = [
    'dawn-morph-pill-host',
    `dawn-morph-pill-host--${placement}`,
    className ?? ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={wrapperClass}>
      <div
        ref={pillRef}
        role={isOpen ? 'dialog' : 'button'}
        tabIndex={isOpen ? -1 : 0}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        className={`dawn-morph-pill dawn-morph-pill--${tone}${isOpen ? ' is-open' : ''}`}
        style={{
          width: `${isOpen ? expandedWidth : compactWidth}px`,
          height: `${isOpen ? expandedHeight : compactHeight}px`,
          borderRadius: `${isOpen ? 24 : compactHeight / 2}px`
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => handlePointerEnd(e, false)}
        onPointerCancel={(e) => handlePointerEnd(e, true)}
        onKeyDown={(e) => {
          if (!isOpen && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        <div ref={miniRef} className="dawn-morph-pill-mini">
          {compactContent}
        </div>
        <div ref={fullRef} className="dawn-morph-pill-full">
          {expandedContent}
        </div>
      </div>
    </div>
  )
}

export default MorphPill
