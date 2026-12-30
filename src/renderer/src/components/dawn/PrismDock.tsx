/**
 * Adapted from DawnUI (prism-dock: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/prism-dock.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { computePrismLensState, isReducedMotion } from './gesturePhysics'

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
  const pointerStateRef = useRef<{
    pointerId: number | null
    startX: number
    startY: number
    dragging: boolean
    lastSnap: number
  }>({ pointerId: null, startX: 0, startY: 0, dragging: false, lastSnap: activeIndex })

  const applyOpticalIndex = useCallback(
    (continuousIndex: number, width: number, instant = false) => {
      const lensEl = lensRef.current
      const magEl = magRef.current
      if (!lensEl || !magEl || width <= 0) return

      const tx = continuousIndex * width
      if (instant) {
        lensEl.style.transition = 'none'
        magEl.style.transition = 'none'
      } else {
        lensEl.style.transition = ''
        magEl.style.transition = ''
      }
      lensEl.style.translate = `${tx.toFixed(2)}px 0`
      magEl.style.transform = `translateX(${(-tx).toFixed(2)}px)`

      const reduced = isReducedMotion()
      for (let i = 0; i < items.length; i++) {
        const btn = btnRefs.current[i]
        if (!btn) continue
        const iconWrap = btn.querySelector<HTMLElement>('.dawn-prism-icon')
        if (iconWrap) {
          const scale = reduced ? 1 : 1 + 0.2 * Math.max(0, Math.min(1, 1 - Math.abs(continuousIndex - i)))
          iconWrap.style.transform = held && !reduced ? `scale(${scale.toFixed(3)})` : ''
        }
      }
    },
    [held, items.length]
  )

  // Measure slot width reactively via ResizeObserver
  useLayoutEffect(() => {
    const el = navRef.current
    if (!el || items.length === 0) return
    const measure = (): void => {
      const rect = el.getBoundingClientRect()
      const inner = Math.max(0, rect.width - PAD_X * 2)
      if (inner > 0) {
        setSlotWidth(inner / items.length)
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
  }, [items.length])

  // Sync lens to activeIndex whenever not actively scrubbing
  useEffect(() => {
    if (!held) {
      applyOpticalIndex(activeIndex, slotWidth, isReducedMotion())
    }
  }, [activeIndex, slotWidth, held, applyOpticalIndex])

  const updateFromClientX = useCallback(
    (clientX: number): number => {
      const el = navRef.current
      if (!el || items.length === 0) return activeIndex
      const rect = el.getBoundingClientRect()
      const localX = clientX - rect.left
      const inner = Math.max(1, rect.width - PAD_X * 2)
      const sw = inner / items.length
      const state = computePrismLensState(localX, PAD_X, sw, items.length)
      applyOpticalIndex(state.continuousIndex, sw, false)
      return state.snapIndex
    },
    [activeIndex, items.length, applyOpticalIndex]
  )

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const el = navRef.current
    if (!el) return
    pointerStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dragging: false,
      lastSnap: activeIndex
    }
    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events without active pointer
    }
    setHeld(true)
    const snap = updateFromClientX(e.clientX)
    pointerStateRef.current.lastSnap = snap
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>): void => {
    const ps = pointerStateRef.current
    if (ps.pointerId !== e.pointerId) return
    if (Math.abs(e.clientX - ps.startX) > 4) {
      ps.dragging = true
    }
    ps.lastSnap = updateFromClientX(e.clientX)
  }

  const finishPointer = (e: React.PointerEvent<HTMLElement>, commit: boolean): void => {
    const ps = pointerStateRef.current
    if (ps.pointerId !== e.pointerId) return
    ps.pointerId = null
    const el = navRef.current
    if (el) {
      try {
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      } catch {
        // Ignore
      }
    }
    const targetIdx = commit ? updateFromClientX(e.clientX) : activeIndex
    setHeld(false)
    applyOpticalIndex(targetIdx, slotWidth, isReducedMotion())
    if (commit && items[targetIdx] && items[targetIdx].id !== activeId) {
      onSelect(items[targetIdx].id)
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
