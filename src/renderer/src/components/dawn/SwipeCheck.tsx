/**
 * Adapted from DawnUI (swipe-check: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/swipe-check.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { applySwipeCheckRange, clamp } from './gesturePhysics'

export interface SwipeCheckItem {
  id: string
  label?: string
}

export interface SwipeCheckProps<T extends SwipeCheckItem> {
  items: readonly T[]
  selectedIds: ReadonlySet<string>
  onSelectedChange: (next: Set<string>) => void
  /** Render the row body (keeps `touch-action: pan-y` for native scrolling) */
  renderRow: (item: T, state: { selected: boolean; index: number; painting: boolean }) => React.ReactNode
  /** Optional floating batch action bar rendered when selection count > 0 */
  renderBatchBar?: (ctx: { selectedIds: ReadonlySet<string>; count: number; clear: () => void }) => React.ReactNode
  /** Disable gesture rail (e.g. when list is empty or read-only) */
  disabled?: boolean
  className?: string
  ariaLabel?: string
}

interface PaintState {
  pointerId: number
  anchor: number
  current: number
  targetValue: boolean
  orig: boolean[]
}

export function SwipeCheck<T extends SwipeCheckItem>({
  items,
  selectedIds,
  onSelectedChange,
  renderRow,
  renderBatchBar,
  disabled = false,
  className,
  ariaLabel = '可划选列表'
}: SwipeCheckProps<T>): JSX.Element {
  const listRef = useRef<HTMLDivElement | null>(null)
  const rowRefs = useRef<(HTMLDivElement | null)[]>([])
  const paintRef = useRef<PaintState | null>(null)
  const anchorIndexRef = useRef<number | null>(null)
  const [focusedIdx, setFocusedIdx] = useState<number>(0)
  const [brushBox, setBrushBox] = useState<{
    top: number
    height: number
    selecting: boolean
  } | null>(null)

  const computeRowIndexAtY = useCallback(
    (clientY: number): number => {
      if (items.length === 0) return 0
      for (let i = 0; i < items.length; i++) {
        const el = rowRefs.current[i]
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (clientY >= r.top && clientY <= r.bottom) return i
        if (clientY < r.top) return Math.max(0, i)
      }
      return items.length - 1
    },
    [items.length]
  )

  const updateBrushVisual = useCallback((anchor: number, current: number, selecting: boolean) => {
    const listEl = listRef.current
    if (!listEl) return
    const lo = Math.min(anchor, current)
    const hi = Math.max(anchor, current)
    const firstEl = rowRefs.current[lo]
    const lastEl = rowRefs.current[hi]
    if (!firstEl || !lastEl) return
    const listRect = listEl.getBoundingClientRect()
    const firstRect = firstEl.getBoundingClientRect()
    const lastRect = lastEl.getBoundingClientRect()
    setBrushBox({
      top: firstRect.top - listRect.top,
      height: Math.max(36, lastRect.bottom - firstRect.top),
      selecting
    })
  }, [])

  const applyRange = useCallback(
    (orig: readonly boolean[], anchor: number, current: number, targetValue: boolean) => {
      const nextFlags = applySwipeCheckRange(orig, anchor, current, targetValue)
      const nextSet = new Set<string>()
      for (let i = 0; i < items.length; i++) {
        if (nextFlags[i]) nextSet.add(items[i].id)
      }
      onSelectedChange(nextSet)
    },
    [items, onSelectedChange]
  )

  const handleRailPointerDown = (idx: number, e: React.PointerEvent<HTMLDivElement>): void => {
    if (disabled || items.length === 0) return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.stopPropagation()

    const orig = items.map((it) => selectedIds.has(it.id))
    const targetValue = !orig[idx]

    paintRef.current = {
      pointerId: e.pointerId,
      anchor: idx,
      current: idx,
      targetValue,
      orig
    }
    anchorIndexRef.current = idx
    setFocusedIdx(idx)

    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events
    }

    applyRange(orig, idx, idx, targetValue)
    updateBrushVisual(idx, idx, targetValue)
  }

  const handleRailPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const p = paintRef.current
    if (!p || p.pointerId !== e.pointerId) return
    const nextIdx = clamp(computeRowIndexAtY(e.clientY), 0, items.length - 1)
    if (nextIdx !== p.current) {
      p.current = nextIdx
      applyRange(p.orig, p.anchor, p.current, p.targetValue)
      updateBrushVisual(p.anchor, p.current, p.targetValue)
    }
  }

  const endPaint = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const p = paintRef.current
    if (!p || p.pointerId !== e.pointerId) return
    paintRef.current = null
    setBrushBox(null)
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // Ignore
    }
    if (cancelled) {
      const restored = new Set<string>()
      for (let i = 0; i < items.length; i++) {
        if (p.orig[i]) restored.add(items[i].id)
      }
      onSelectedChange(restored)
    }
  }

  const clearSelection = useCallback(() => {
    onSelectedChange(new Set())
  }, [onSelectedChange])

  // Escape clears selection when focus is inside the list
  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (disabled || items.length === 0) return
    if (e.key === 'Escape' && selectedIds.size > 0) {
      e.preventDefault()
      clearSelection()
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if ((e.target as Element | null)?.closest('input, textarea')) return
      e.preventDefault()
      const delta = e.key === 'ArrowDown' ? 1 : -1
      const next = clamp(focusedIdx + delta, 0, items.length - 1)
      setFocusedIdx(next)
      if (e.shiftKey) {
        const anchor = anchorIndexRef.current ?? focusedIdx
        anchorIndexRef.current = anchor
        const orig = items.map((it) => selectedIds.has(it.id))
        const targetVal = selectedIds.has(items[anchor].id) || true
        applyRange(orig, anchor, next, targetVal)
      }
    }
  }

  // Keep focusedIdx in bounds when list shrinks
  useEffect(() => {
    if (focusedIdx >= items.length && items.length > 0) {
      setFocusedIdx(items.length - 1)
    }
  }, [items.length, focusedIdx])

  const isPainting = brushBox !== null

  return (
    <div
      className={`dawn-sc${selectedIds.size > 0 ? ' has-selection' : ''}${isPainting ? ' is-painting' : ''}${className ? ` ${className}` : ''}`}
      onKeyDown={handleListKeyDown}
    >
      <div ref={listRef} className="dawn-sc-list" role="listbox" aria-multiselectable="true" aria-label={ariaLabel}>
        {/* Soft vertical range brush along the dedicated 44px left rail */}
        {brushBox && (
          <div
            className={`dawn-sc-brush${brushBox.selecting ? ' is-selecting' : ' is-deselecting'}`}
            aria-hidden="true"
            style={{
              top: 0,
              translate: `0 ${brushBox.top}px`,
              height: `${brushBox.height}px`
            }}
          />
        )}

        {items.map((item, idx) => {
          const selected = selectedIds.has(item.id)
          return (
            <div
              key={item.id}
              ref={(node) => {
                rowRefs.current[idx] = node
              }}
              role="option"
              aria-selected={selected}
              className={`dawn-sc-row${selected ? ' is-selected' : ''}`}
            >
              {/* Dedicated 44px touch-action: none gesture rail */}
              <div
                className="dawn-sc-rail"
                data-no-swipe=""
                role="checkbox"
                tabIndex={0}
                aria-checked={selected}
                aria-label={item.label ? `选择 ${item.label}` : `选择第 ${idx + 1} 项`}
                onPointerDown={(e) => handleRailPointerDown(idx, e)}
                onPointerMove={handleRailPointerMove}
                onPointerUp={(e) => endPaint(e, false)}
                onPointerCancel={(e) => endPaint(e, true)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault()
                    const next = new Set(selectedIds)
                    if (next.has(item.id)) next.delete(item.id)
                    else next.add(item.id)
                    anchorIndexRef.current = idx
                    onSelectedChange(next)
                  }
                }}
              >
                <span className={`dawn-sc-box${selected ? ' is-on' : ''}`} aria-hidden="true">
                  <svg viewBox="0 0 12 12" width="12" height="12" fill="none">
                    <path
                      className="dawn-sc-check"
                      d="M2.4 6.3L4.9 8.8L9.6 3.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </div>

              {/* Body text area preserves touch-action: pan-y for native vertical scrolling */}
              <div className="dawn-sc-body">{renderRow(item, { selected, index: idx, painting: isPainting })}</div>
            </div>
          )
        })}
      </div>

      {renderBatchBar && selectedIds.size > 0 && (
        <div className="dawn-sc-batch-wrap">
          {renderBatchBar({ selectedIds, count: selectedIds.size, clear: clearSelection })}
        </div>
      )}
    </div>
  )
}

export default SwipeCheck
