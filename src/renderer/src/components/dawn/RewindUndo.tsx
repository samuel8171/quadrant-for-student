/**
 * Adapted from DawnUI (rewind-undo: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/rewind-undo.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RotateCcw, X } from 'lucide-react'
import { EASE, SettlingLoop, W7Spring, clamp, isReducedMotion } from './springPhysics'

export type RewindOutcome = 'restore' | 'commit'

/**
 * Pure 50% threshold decision from DawnUI `rewind-undo`:
 * releasing the scrubber past halfway back (`progress < 0.5`) restores the deleted item;
 * otherwise (`progress >= 0.5`) deletion remains pending / confirms.
 */
export function decideRewindRelease(progress: number): RewindOutcome {
  return progress < 0.5 ? 'restore' : 'commit'
}

/**
 * Pure 3-phase deletion film kinematics (`u` in [0, 1]) from DawnUI `rewind-undo`:
 * 0..0.45 slides out & tilts, 0.25..0.60 fades, 0.45..1.0 collapses space.
 */
export function rewindFilmFrame(uRaw: number): {
  tx: number
  rotDeg: number
  opacity: number
  heightRatio: number
} {
  const u = clamp(uRaw, 0, 1)
  const a = EASE.in(clamp(u / 0.45, 0, 1))
  const b = clamp((u - 0.25) / 0.35, 0, 1)
  const cl = EASE.mj(clamp((u - 0.45) / 0.55, 0, 1))
  return {
    tx: a * 70,
    rotDeg: a * 6,
    opacity: 1 - b,
    heightRatio: 1 - cl
  }
}

export interface RewindUndoProps {
  /** Unique entry id — changing id restarts the 5s countdown & scrub playback */
  entryId: string | null
  /** Human-readable deletion summary (e.g. "已删除「周报」") */
  label: string
  /** Optional secondary detail */
  detail?: string
  /** Expiry duration in ms (default 5500) */
  durationMs?: number
  /** Called when user drags past 50% back or clicks Restore / presses Enter */
  onRestore: () => void
  /** Called when timer expires or user dismisses / presses Escape */
  onDismiss: () => void
  /** Portal to document.body (default true) */
  portal?: boolean
  className?: string
}

export function RewindUndo({
  entryId,
  label,
  detail,
  durationMs = 5500,
  onRestore,
  onDismiss,
  portal = true,
  className = ''
}: RewindUndoProps): JSX.Element | null {
  const [phaseText, setPhaseText] = useState<'pending' | 'restoring' | 'still'>('pending')
  const trackRef = useRef<HTMLDivElement>(null)
  const fillRef = useRef<HTMLSpanElement>(null)
  const knobRef = useRef<HTMLSpanElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)

  const springRef = useRef<W7Spring>(new W7Spring(0, 0.55, 1))
  const driverRef = useRef<SettlingLoop | null>(null)
  const dismissTimerRef = useRef<number | null>(null)
  const dragRef = useRef<{ pointerId: number } | null>(null)
  const expireAtRef = useRef<number>(0)
  const settlingRestoreRef = useRef(false)
  const onRestoreRef = useRef(onRestore)
  onRestoreRef.current = onRestore
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current)
      dismissTimerRef.current = null
    }
  }, [])

  const scheduleDismissTimer = useCallback(() => {
    clearDismissTimer()
    if (dragRef.current || settlingRestoreRef.current) return
    const remainMs = Math.max(0, expireAtRef.current * 1000 - performance.now())
    dismissTimerRef.current = window.setTimeout(() => {
      dismissTimerRef.current = null
      if (!dragRef.current && !settlingRestoreRef.current) {
        onDismissRef.current()
      }
    }, remainMs)
  }, [clearDismissTimer])

  const triggerRestore = useCallback(() => {
    if (settlingRestoreRef.current) return
    settlingRestoreRef.current = true
    clearDismissTimer()
    setPhaseText('restoring')
    if (isReducedMotion()) {
      onRestoreRef.current()
      return
    }
    springRef.current.tune(0.32, 0.9).to(0)
    driverRef.current?.wake()
  }, [clearDismissTimer])

  // Keyboard shortcuts (Escape dismisses, Enter / Ctrl+Z restores)
  useEffect(() => {
    if (!entryId) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onDismissRef.current()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) return
        e.preventDefault()
        triggerRestore()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [entryId, triggerRestore])

  useEffect(() => {
    if (!entryId) return
    settlingRestoreRef.current = false
    dragRef.current = null
    setPhaseText('pending')
    const nowSec = performance.now() / 1000
    expireAtRef.current = nowSec + durationMs / 1000
    springRef.current.jump(0).tune(0.55, 1).to(1)

    const driver = new SettlingLoop((dt, tSec) => {
      const sp = springRef.current
      sp.step(dt, isReducedMotion())
      const u = clamp(sp.v, 0, 1)

      if (fillRef.current) fillRef.current.style.transform = `scaleX(${u.toFixed(3)})`
      if (knobRef.current) {
        const trackW = trackRef.current?.clientWidth || 0
        knobRef.current.style.transform = `translate3d(${(u * trackW).toFixed(2)}px, 0, 0)`
      }
      if (ghostRef.current) {
        const frame = rewindFilmFrame(u)
        ghostRef.current.style.transform = `translate3d(${(frame.tx * 0.12).toFixed(1)}px, 0, 0)`
        ghostRef.current.style.opacity = (0.88 + 0.12 * (1 - u)).toFixed(3)
      }

      if (settlingRestoreRef.current && sp.rest && sp.v <= 0.01) {
        onRestoreRef.current()
        return false
      }
      if (!dragRef.current && !settlingRestoreRef.current && sp.rest) {
        if (tSec >= expireAtRef.current) {
          onDismissRef.current()
        } else {
          scheduleDismissTimer()
        }
        return false
      }
      return !sp.rest || Boolean(dragRef.current)
    })
    driverRef.current = driver
    driver.wake()
    scheduleDismissTimer()
    return () => {
      clearDismissTimer()
      driver.dispose()
      driverRef.current = null
    }
  }, [entryId, durationMs, clearDismissTimer, scheduleDismissTimer])

  if (!entryId) return null

  const updateFromClientX = (clientX: number): void => {
    const track = trackRef.current
    if (!track) return
    const rect = track.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1)
    springRef.current.to(ratio)
    const nowSec = performance.now() / 1000
    expireAtRef.current = Math.max(expireAtRef.current, nowSec + 2.2)
    driverRef.current?.wake()
  }

  const onTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || !e.isPrimary || settlingRestoreRef.current) return
    e.preventDefault()
    e.stopPropagation()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Synthetic fallback
    }
    clearDismissTimer()
    dragRef.current = { pointerId: e.pointerId }
    springRef.current.tune(0.06, 1)
    updateFromClientX(e.clientX)
  }

  const onTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return
    updateFromClientX(e.clientX)
  }

  const onTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return
    dragRef.current = null
    const outcome = decideRewindRelease(springRef.current.v)
    if (outcome === 'restore') {
      triggerRestore()
    } else {
      springRef.current.tune(0.35, 0.9).to(1)
      setPhaseText('still')
      driverRef.current?.wake()
      scheduleDismissTimer()
    }
  }

  const subtitle =
    phaseText === 'restoring'
      ? '正在恢复…'
      : phaseText === 'still'
        ? '松手未过半 · 往回拖过半即可恢复'
        : (detail ?? '向左回拖过半或点击撤销')

  const toast = (
    <div
      className={`dawn-ru${className ? ` ${className}` : ''}`}
      role="status"
      aria-live="polite"
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          triggerRestore()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          onDismiss()
        }
      }}
    >
      <div className="dawn-ru-top">
        <div ref={ghostRef} className="dawn-ru-copy">
          <strong className="dawn-ru-label">{label}</strong>
          <span className="dawn-ru-sub">{subtitle}</span>
        </div>
        <div className="dawn-ru-actions">
          <button
            type="button"
            className="dawn-ru-restore-btn"
            onClick={triggerRestore}
            aria-label="撤销删除"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>撤销</span>
          </button>
          <button
            type="button"
            className="dawn-ru-close-btn"
            onClick={onDismiss}
            aria-label="关闭撤销提示"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className="dawn-ru-scrubber"
        role="slider"
        tabIndex={0}
        aria-label="拖拽回溯撤销"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamp(springRef.current.v, 0, 1) * 100)}
        onPointerDown={onTrackPointerDown}
        onPointerMove={onTrackPointerMove}
        onPointerUp={onTrackPointerUp}
        onPointerCancel={onTrackPointerUp}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            triggerRestore()
          }
        }}
      >
        <span className="dawn-ru-track">
          <span ref={fillRef} className="dawn-ru-fill" />
          <i className="dawn-ru-mid" aria-hidden="true" />
        </span>
        <span ref={knobRef} className="dawn-ru-knob" aria-hidden="true" />
      </div>
    </div>
  )

  if (portal && typeof document !== 'undefined') {
    return createPortal(toast, document.body)
  }
  return toast
}

export default RewindUndo
