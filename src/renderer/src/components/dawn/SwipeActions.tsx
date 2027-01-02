/**
 * Adapted from DawnUI (swipe-actions: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/swipe-actions.html)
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
  evaluateSwipeOutcome,
  isReducedMotion,
  lerp,
  Track,
  type SpringLoopHandle
} from './gesturePhysics'

export interface SwipeActionItem {
  id: string
  label: string
  icon?: React.ReactNode
  tone?: 'default' | 'accent' | 'warning' | 'danger'
  onAction: () => void
  /** Marks the primary trailing action that triggers on full left-swipe pull */
  fullSwipe?: boolean
}

export interface SwipeActionsProps {
  children: React.ReactNode
  /** Trailing actions revealed when swiping LEFT (rightmost action can be fullSwipe destructive) */
  rightActions?: readonly SwipeActionItem[]
  /** Optional leading actions revealed when swiping RIGHT */
  leftActions?: readonly SwipeActionItem[]
  /** Disable swipe gesture (e.g. during SwipeCheck multi-select mode) */
  disabled?: boolean
  /** Ratio of row width required for full left-swipe trigger (default 0.62) */
  fullSwipeRatio?: number
  className?: string
  /** Optional callback when open side changes */
  onOpenChange?: (side: 'none' | 'left' | 'right') => void
}

const ACTION_BTN_WIDTH = 64
const ACTION_GAP = 6
const ACTION_PAD = 8

export function SwipeActions({
  children,
  rightActions = [],
  leftActions = [],
  disabled = false,
  fullSwipeRatio = 0.62,
  className,
  onOpenChange
}: SwipeActionsProps): JSX.Element {
  const rowRef = useRef<HTMLDivElement | null>(null)
  const foreRef = useRef<HTMLDivElement | null>(null)
  const rightBtnRefs = useRef<(HTMLButtonElement | null)[]>([])
  const leftBtnRefs = useRef<(HTMLButtonElement | null)[]>([])
  const fullBgRef = useRef<HTMLSpanElement | null>(null)
  const loopRef = useRef<SpringLoopHandle | null>(null)

  const [openSide, setOpenSide] = useState<'none' | 'left' | 'right'>('none')
  const openSideRef = useRef(openSide)
  openSideRef.current = openSide

  const xSpringRef = useRef(new DimSpring(0, [260, 24]))
  const fullSpringRef = useRef(new DimSpring(0, [380, 22]))

  const propsRef = useRef({ rightActions, leftActions, disabled, fullSwipeRatio, onOpenChange })
  propsRef.current = { rightActions, leftActions, disabled, fullSwipeRatio, onOpenChange }

  const dragRef = useRef<{
    pointerId: number | null
    startX: number
    startY: number
    startOffset: number
    locked: 'none' | 'horizontal' | 'vertical'
    track: Track
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    startOffset: 0,
    locked: 'none',
    track: new Track()
  })

  const getOpenWidth = (count: number): number =>
    count > 0 ? count * ACTION_BTN_WIDTH + (count - 1) * ACTION_GAP + ACTION_PAD * 2 : 0

  const setSide = useCallback((next: 'none' | 'left' | 'right') => {
    if (openSideRef.current !== next) {
      openSideRef.current = next
      setOpenSide(next)
      propsRef.current.onOpenChange?.(next)
    }
  }, [])

  const close = useCallback(() => {
    xSpringRef.current.set(0)
    fullSpringRef.current.set(0)
    setSide('none')
    loopRef.current?.wake()
  }, [setSide])

  // Close immediately if disabled turns true
  useEffect(() => {
    if (disabled && (openSideRef.current !== 'none' || Math.abs(xSpringRef.current.x) > 0.5)) {
      close()
    }
  }, [disabled, close])

  // Close on outside pointerdown when open
  useEffect(() => {
    if (openSide === 'none') return
    const handleOutside = (e: PointerEvent): void => {
      const target = e.target as Node | null
      if (rowRef.current && target && !rowRef.current.contains(target)) {
        close()
      }
    }
    window.addEventListener('pointerdown', handleOutside, true)
    return () => window.removeEventListener('pointerdown', handleOutside, true)
  }, [openSide, close])

  // Self-stopping spring rAF loop
  useEffect(() => {
    const loop = createSpringLoop((dt) => {
      const reduced = isReducedMotion()
      const xS = xSpringRef.current
      const fS = fullSpringRef.current
      const isDragging = dragRef.current.locked === 'horizontal'

      let moving = false
      if (!isDragging && xS.step(dt, reduced)) moving = true
      if (fS.step(dt, reduced)) moving = true

      const x = xS.x
      const fu = clamp(fS.x, 0, 1)
      const foreEl = foreRef.current
      if (foreEl) {
        if (Math.abs(x) > 0.1) {
          foreEl.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`
        } else {
          foreEl.style.transform = ''
        }
      }

      // Sequential growth + GPU full-swipe stretch for right-side trailing actions (left-swipe)
      const rActions = propsRef.current.rightActions
      const revealLeft = Math.max(0, -x)
      const primaryIdx = rActions.length - 1
      const fullBg = fullBgRef.current
      let stretchedFull = false
      for (let i = 0; i < rActions.length; i++) {
        const btn = rightBtnRefs.current[i]
        if (!btn) continue
        const fromRightOrder = primaryIdx - i // 0 = rightmost (appears first), 1 = second, ...
        const startAt = 8 + fromRightOrder * 34
        const k = clamp((revealLeft - startAt) / 36, 0, 1)
        const isPrimaryFull = i === primaryIdx && Boolean(rActions[i].fullSwipe)

        if (isPrimaryFull) {
          const stretchedW = lerp(ACTION_BTN_WIDTH, Math.max(ACTION_BTN_WIDTH, revealLeft - ACTION_PAD * 2), fu)
          const extraW = Math.max(0, stretchedW - ACTION_BTN_WIDTH)
          const scale = 0.75 + 0.25 * k
          btn.style.transform = `translate3d(${(-extraW / 2).toFixed(2)}px, 0, 0) scale(${scale.toFixed(3)})`
          btn.style.opacity = k.toFixed(3)
          btn.classList.toggle('is-full-armed', fu > 0.45)
          if (fullBg) {
            stretchedFull = fu > 0.01 && extraW > 0.5
            if (stretchedFull) {
              const trayW = fullBg.clientWidth || rowRef.current?.clientWidth || 320
              const leftInset = Math.max(0, trayW - stretchedW)
              fullBg.style.opacity = k.toFixed(3)
              fullBg.style.clipPath = `inset(0 0 0 ${leftInset.toFixed(2)}px round 12px)`
              fullBg.classList.toggle('is-full-armed', fu > 0.45)
            } else {
              fullBg.style.opacity = '0'
              fullBg.classList.remove('is-full-armed')
            }
          }
        } else {
          const vis = k * (1 - fu)
          btn.style.transform = `scale(${(0.7 + 0.3 * vis).toFixed(3)})`
          btn.style.opacity = vis.toFixed(3)
        }
        btn.style.pointerEvents = revealLeft > 20 ? 'auto' : 'none'
      }
      if (fullBg && !stretchedFull) {
        fullBg.style.opacity = '0'
      }

      // Sequential growth for left-side leading actions (right-swipe)
      const lActions = propsRef.current.leftActions
      const revealRight = Math.max(0, x)
      for (let i = 0; i < lActions.length; i++) {
        const btn = leftBtnRefs.current[i]
        if (!btn) continue
        const startAt = 8 + i * 34
        const k = clamp((revealRight - startAt) / 36, 0, 1)
        btn.style.transform = `scale(${(0.75 + 0.25 * k).toFixed(3)})`
        btn.style.opacity = k.toFixed(3)
        btn.style.pointerEvents = revealRight > 20 ? 'auto' : 'none'
      }

      return moving
    })

    loopRef.current = loop
    return () => {
      loop.destroy()
      loopRef.current = null
    }
  }, [])

  const fullAction = rightActions.length > 0 && rightActions[rightActions.length - 1].fullSwipe
    ? rightActions[rightActions.length - 1]
    : undefined

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (disabled) return
    if (rightActions.length === 0 && leftActions.length === 0) return
    if (e.button !== 0 && e.pointerType === 'mouse') return

    // HARD CONSTRAINT: ignore pointer events starting on [data-no-swipe] or .quadrant-list-drag
    const targetEl = e.target as Element | null
    if (targetEl?.closest('[data-no-swipe], .quadrant-list-drag')) return

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffset: xSpringRef.current.x,
      locked: 'none',
      track: new Track()
    }
    dragRef.current.track.reset(e.clientX, e.clientY)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const dr = dragRef.current
    if (dr.pointerId !== e.pointerId) return
    const dx = e.clientX - dr.startX
    const dy = e.clientY - dr.startY

    if (dr.locked === 'none') {
      if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        dr.locked = 'horizontal'
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // Ignore
        }
      } else if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
        dr.locked = 'vertical'
        return
      } else {
        return
      }
    }
    if (dr.locked !== 'horizontal') return

    dr.track.add(e.clientX, e.clientY)
    const rowWidth = rowRef.current?.clientWidth || 320
    const openLeftW = getOpenWidth(rightActions.length)
    const openRightW = getOpenWidth(leftActions.length)
    const fullThreshold = Math.max(openLeftW + 32, rowWidth * fullSwipeRatio)

    const raw = dr.startOffset + dx
    let nextX = raw
    if (raw > 0) {
      if (leftActions.length === 0) {
        nextX = raw * 0.2
      } else if (raw > openRightW) {
        nextX = openRightW + (raw - openRightW) * 0.25
      }
    } else if (raw < 0) {
      if (rightActions.length === 0) {
        nextX = raw * 0.2
      } else {
        const limit = fullAction ? rowWidth * 0.86 : openLeftW
        if (-raw > limit) {
          nextX = -limit + (raw + limit) * 0.25
        }
      }
    }

    xSpringRef.current.snap(nextX)
    const armedFull = Boolean(fullAction && -nextX >= fullThreshold)
    fullSpringRef.current.set(armedFull ? 1 : 0)
    loopRef.current?.wake()
  }

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const dr = dragRef.current
    if (dr.pointerId !== e.pointerId) return
    const wasHorizontal = dr.locked === 'horizontal'
    const vx = dr.track.vel().x
    dr.pointerId = null
    dr.locked = 'none'

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // Ignore
    }

    if (!wasHorizontal) {
      // Tap on open foreground closes it
      if (!cancelled && openSideRef.current !== 'none') {
        close()
      }
      return
    }

    if (cancelled) {
      close()
      return
    }

    const rowWidth = rowRef.current?.clientWidth || 320
    const openLeftW = getOpenWidth(rightActions.length)
    const openRightW = getOpenWidth(leftActions.length)
    const fullThreshold = Math.max(openLeftW + 32, rowWidth * fullSwipeRatio)

    const outcome = evaluateSwipeOutcome({
      offsetX: xSpringRef.current.x,
      velocityX: vx,
      openLeftWidth: openLeftW,
      fullLeftThreshold: fullThreshold,
      canFullLeft: Boolean(fullAction),
      openRightWidth: openRightW,
      hasRightActions: leftActions.length > 0
    })

    if (outcome === 'full-left' && fullAction) {
      xSpringRef.current.v = vx
      xSpringRef.current.set(0)
      fullSpringRef.current.set(0)
      setSide('none')
      loopRef.current?.wake()
      fullAction.onAction()
      return
    }

    if (outcome === 'open-left') {
      xSpringRef.current.v = vx * 0.35
      xSpringRef.current.set(-openLeftW)
      fullSpringRef.current.set(0)
      setSide('right')
      loopRef.current?.wake()
      return
    }

    if (outcome === 'open-right') {
      xSpringRef.current.v = vx * 0.35
      xSpringRef.current.set(openRightW)
      fullSpringRef.current.set(0)
      setSide('left')
      loopRef.current?.wake()
      return
    }

    xSpringRef.current.v = vx * 0.35
    close()
  }

  return (
    <div
      ref={rowRef}
      className={`dawn-sa${disabled ? ' is-disabled' : ''}${openSide !== 'none' ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
    >
      {/* Leading actions (revealed on right swipe) */}
      {leftActions.length > 0 && (
        <div className="dawn-sa-tray dawn-sa-tray--left" aria-hidden={openSide !== 'left'}>
          {leftActions.map((act, i) => (
            <button
              key={act.id}
              ref={(node) => {
                leftBtnRefs.current[i] = node
              }}
              type="button"
              className={`dawn-sa-btn dawn-sa-btn--${act.tone ?? 'default'}`}
              tabIndex={openSide === 'left' ? 0 : -1}
              onClick={(e) => {
                e.stopPropagation()
                close()
                act.onAction()
              }}
            >
              {act.icon && <span className="dawn-sa-icon" aria-hidden="true">{act.icon}</span>}
              <span className="dawn-sa-label">{act.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Trailing actions (revealed on left swipe) */}
      {rightActions.length > 0 && (
        <div className="dawn-sa-tray dawn-sa-tray--right" aria-hidden={openSide !== 'right'}>
          {rightActions[rightActions.length - 1]?.fullSwipe && (
            <span
              ref={fullBgRef}
              aria-hidden="true"
              className={`dawn-sa-full-bg dawn-sa-btn--${rightActions[rightActions.length - 1].tone ?? 'default'}`}
            />
          )}
          {rightActions.map((act, i) => (
            <button
              key={act.id}
              ref={(node) => {
                rightBtnRefs.current[i] = node
              }}
              type="button"
              className={`dawn-sa-btn dawn-sa-btn--${act.tone ?? 'default'}${act.fullSwipe ? ' is-primary' : ''}`}
              tabIndex={openSide === 'right' ? 0 : -1}
              onClick={(e) => {
                e.stopPropagation()
                close()
                act.onAction()
              }}
            >
              {act.icon && <span className="dawn-sa-icon" aria-hidden="true">{act.icon}</span>}
              <span className="dawn-sa-label">{act.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Foreground row content */}
      <div
        ref={foreRef}
        className="dawn-sa-fore"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => handlePointerEnd(e, false)}
        onPointerCancel={(e) => handlePointerEnd(e, true)}
      >
        {children}
      </div>
    </div>
  )
}

export default SwipeActions
