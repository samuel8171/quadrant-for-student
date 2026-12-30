/**
 * Adapted from DawnUI (pin-to-top: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/pin-to-top.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isReducedMotion } from './gesturePhysics'

export interface PinToTopProps {
  pinned: boolean
  onToggle: (nextPinned: boolean) => void
  size?: number
  label?: string
  disabled?: boolean
  className?: string
  /** Optional delay in ms before calling onToggle when pinning so the strike impact lands first (default 0) */
  strikeDelayMs?: number
}

export function PinToTop({
  pinned,
  onToggle,
  size = 18,
  label,
  disabled = false,
  className,
  strikeDelayMs = 0
}: PinToTopProps): JSX.Element {
  const [striking, setStriking] = useState(false)
  const timerRef = useRef<number | null>(null)
  const delayRef = useRef<number | null>(null)
  const prevPinnedRef = useRef(pinned)

  useEffect(() => {
    if (pinned && !prevPinnedRef.current && !isReducedMotion()) {
      setStriking(true)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        setStriking(false)
        timerRef.current = null
      }, 480)
    }
    prevPinnedRef.current = pinned
  }, [pinned])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      if (delayRef.current !== null) window.clearTimeout(delayRef.current)
    }
  }, [])

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation()
    if (disabled) return
    const next = !pinned
    if (next && strikeDelayMs > 0 && !isReducedMotion()) {
      setStriking(true)
      if (delayRef.current !== null) window.clearTimeout(delayRef.current)
      delayRef.current = window.setTimeout(() => {
        delayRef.current = null
        onToggle(true)
      }, strikeDelayMs)
    } else {
      onToggle(next)
    }
  }

  return (
    <button
      type="button"
      className={`dawn-pin-btn${pinned ? ' is-pinned' : ''}${striking ? ' is-striking' : ''}${className ? ` ${className}` : ''}`}
      aria-pressed={pinned}
      aria-label={label ?? (pinned ? '取消置顶' : '置顶')}
      title={label ?? (pinned ? '取消置顶' : '置顶')}
      disabled={disabled}
      onClick={handleClick}
    >
      <svg
        className="dawn-pin-svg"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path className="dawn-pin-head" d="M9 3h6l-1 6 3 3v2H7v-2l3-3z" />
        <path className="dawn-pin-needle" d="M12 14v7" />
      </svg>
    </button>
  )
}

/**
 * FLIP reorder hook for variable-height lists so pinned cards glide smoothly to top
 * while displaced items make way. Automatically cleans up transforms after settling.
 */
export function useFlipList(orderedIds: readonly string[]): {
  registerItem: (id: string) => (node: HTMLElement | null) => void
} {
  const nodesRef = useRef<Map<string, HTMLElement>>(new Map())
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map())
  const prevOrderKeyRef = useRef<string>('')

  const orderKey = orderedIds.join('\u0001')

  const registerItem = useCallback(
    (id: string) => (node: HTMLElement | null) => {
      if (node) {
        nodesRef.current.set(id, node)
      } else {
        nodesRef.current.delete(id)
        prevRectsRef.current.delete(id)
      }
    },
    []
  )

  useLayoutEffect(() => {
    const reduced = isReducedMotion()
    const nextRects = new Map<string, DOMRect>()
    for (const id of orderedIds) {
      const el = nodesRef.current.get(id)
      if (el) nextRects.set(id, el.getBoundingClientRect())
    }

    if (!reduced && prevOrderKeyRef.current && prevOrderKeyRef.current !== orderKey) {
      for (const id of orderedIds) {
        const el = nodesRef.current.get(id)
        const prev = prevRectsRef.current.get(id)
        const next = nextRects.get(id)
        if (!el || !prev || !next) continue

        const dy = prev.top - next.top
        const dx = prev.left - next.left
        if (Math.abs(dy) < 0.5 && Math.abs(dx) < 0.5) continue

        const movedUp = dy > 0
        el.style.transition = 'none'
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`
        if (movedUp) el.style.zIndex = '2'

        // Force layout read then glide to 0
        void el.getBoundingClientRect()
        el.style.transition = 'transform 520ms cubic-bezier(0.3, 1.3, 0.5, 1)'
        el.style.transform = 'translate3d(0, 0, 0)'

        const cleanup = (): void => {
          el.style.transition = ''
          el.style.transform = ''
          el.style.zIndex = ''
          el.removeEventListener('transitionend', cleanup)
        }
        el.addEventListener('transitionend', cleanup)
        window.setTimeout(cleanup, 580)
      }
    }

    prevRectsRef.current = nextRects
    prevOrderKeyRef.current = orderKey
  }, [orderKey, orderedIds])

  return { registerItem }
}

export interface PinToTopListProps<T extends { id: string; pinned?: boolean }> {
  items: readonly T[]
  renderItem: (item: T, index: number) => React.ReactNode
  className?: string
  itemClassName?: string
}

export function PinToTopList<T extends { id: string; pinned?: boolean }>({
  items,
  renderItem,
  className,
  itemClassName
}: PinToTopListProps<T>): JSX.Element {
  const orderedIds = items.map((it) => it.id)
  const { registerItem } = useFlipList(orderedIds)

  return (
    <div className={`dawn-pin-list${className ? ` ${className}` : ''}`}>
      {items.map((item, idx) => (
        <div
          key={item.id}
          ref={registerItem(item.id)}
          className={`dawn-pin-row${item.pinned ? ' is-pinned' : ''}${itemClassName ? ` ${itemClassName}` : ''}`}
        >
          {renderItem(item, idx)}
        </div>
      ))}
    </div>
  )
}

export default PinToTop
