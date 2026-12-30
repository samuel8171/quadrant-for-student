/**
 * Adapted from DawnUI (shoot-days: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/shoot-days.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { GLASS_MODAL_SPRING } from '../../lib/motion'
import { useEffectiveMotionMode } from '../../lib/motionSettings'
import { isReducedMotion } from './springPhysics'

const DAY_MS = 86_400_000
const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'] as const

export interface DateRangeValue {
  start: string
  end: string
}

/** Parse 'YYYY-MM-DD' into UTC midnight timestamp (DST-safe). */
export function parseDateKeyUtc(key: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2]) - 1
  const d = Number(m[3])
  const ts = Date.UTC(y, mo, d)
  const check = new Date(ts)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo || check.getUTCDate() !== d) return null
  return ts
}

/** Format UTC midnight timestamp into 'YYYY-MM-DD'. */
export function formatDateKeyUtc(ts: number): string {
  const d = new Date(ts)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayDateKeyLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function formatShortZhDate(key: string): string {
  const ts = parseDateKeyUtc(key)
  if (ts === null) return key
  const d = new Date(ts)
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`
}

export interface CalendarCell {
  key: string | null
  ts: number | null
  dayNum: number | null
}

/** Build Monday-first grid cells for a given year and 0-based month. */
export function buildMonthGrid(year: number, month0: number): CalendarCell[] {
  const firstTs = Date.UTC(year, month0, 1)
  const firstDay = new Date(firstTs)
  const leadBlanks = (firstDay.getUTCDay() + 6) % 7
  const nextMonthTs = Date.UTC(year, month0 + 1, 1)
  const cells: CalendarCell[] = []
  for (let i = 0; i < leadBlanks; i++) {
    cells.push({ key: null, ts: null, dayNum: null })
  }
  for (let ts = firstTs; ts < nextMonthTs; ts += DAY_MS) {
    cells.push({
      key: formatDateKeyUtc(ts),
      ts,
      dayNum: new Date(ts).getUTCDate()
    })
  }
  return cells
}

/** Compute ordered inclusive range bounds and day count. */
export function normalizeDateRange(aTs: number, bTs: number): { startTs: number; endTs: number; days: number } {
  const startTs = Math.min(aTs, bTs)
  const endTs = Math.max(aTs, bTs)
  return { startTs, endTs, days: Math.round((endTs - startTs) / DAY_MS) + 1 }
}

export interface ShootDaysProps {
  /** 'single' picks one date; 'range' supports click-click or continuous drag range (cross-month) */
  mode?: 'single' | 'range'
  /** Controlled single date ('YYYY-MM-DD') */
  value?: string | null
  /** Controlled range ('YYYY-MM-DD') */
  rangeValue?: DateRangeValue | null
  onChange?: (dateKey: string) => void
  onRangeChange?: (range: DateRangeValue) => void
  minDate?: string
  maxDate?: string
  /** Optional set or map of date keys to show subtle indicator dots (e.g. events/deadlines/countdowns) */
  markers?: ReadonlySet<string> | Readonly<Record<string, boolean | number | string>>
  /** Optional extra highlighted dates (e.g. repeat rule preview) */
  highlights?: ReadonlySet<string>
  clearable?: boolean
  onClear?: () => void
  compact?: boolean
  /** Show bottom date summary / clear bar (default true; set false when parent card already shows date) */
  showFooter?: boolean
  className?: string
  ariaLabel?: string
}

export function ShootDays({
  mode = 'single',
  value,
  rangeValue,
  onChange,
  onRangeChange,
  minDate,
  maxDate,
  markers,
  highlights,
  clearable = false,
  onClear,
  compact = false,
  showFooter = true,
  className = '',
  ariaLabel = '日期选择日历'
}: ShootDaysProps): JSX.Element {
  const todayKey = todayDateKeyLocal()
  const initialAnchorKey = (mode === 'range' ? rangeValue?.start : value) || todayKey
  const initialTs = parseDateKeyUtc(initialAnchorKey) ?? parseDateKeyUtc(todayKey)!

  const [viewYear, setViewYear] = useState(() => new Date(initialTs).getUTCFullYear())
  const [viewMonth, setViewMonth] = useState(() => new Date(initialTs).getUTCMonth())

  // For range click-click state: when pendingStartTs !== null, user is picking the end date
  const [pendingStartTs, setPendingStartTs] = useState<number | null>(null)
  const [hoverTs, setHoverTs] = useState<number | null>(null)
  const [dragRange, setDragRange] = useState<[number, number] | null>(null)

  const daysGridRef = useRef<HTMLDivElement>(null)
  const dragStateRef = useRef<{
    pointerId: number
    anchorTs: number
    x0: number
    y0: number
    moved: boolean
  } | null>(null)

  const minTs = minDate ? parseDateKeyUtc(minDate) : null
  const maxTs = maxDate ? parseDateKeyUtc(maxDate) : null

  const isDisabledTs = useCallback(
    (ts: number): boolean => {
      if (minTs !== null && ts < minTs) return true
      if (maxTs !== null && ts > maxTs) return true
      return false
    },
    [minTs, maxTs]
  )

  // Keep visible month synced if external controlled value changes to another month
  const externalKey = mode === 'range' ? rangeValue?.start : value
  useEffect(() => {
    if (!externalKey) return
    const ts = parseDateKeyUtc(externalKey)
    if (ts === null) return
    const d = new Date(ts)
    setViewYear(d.getUTCFullYear())
    setViewMonth(d.getUTCMonth())
  }, [externalKey])

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])

  const stepMonth = useCallback((delta: number) => {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1))
    setViewYear(d.getUTCFullYear())
    setViewMonth(d.getUTCMonth())
    setHoverTs(null)
    if (!isReducedMotion() && daysGridRef.current?.animate) {
      daysGridRef.current.animate(
        [
          { opacity: 0.45, transform: `translateY(${delta > 0 ? 4 : -4}px)` },
          { opacity: 1, transform: 'translateY(0)' }
        ],
        { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
      )
    }
  }, [viewYear, viewMonth])

  const hasMarker = useCallback(
    (key: string): boolean => {
      if (!markers) return false
      if (markers instanceof Set) return markers.has(key)
      const val = (markers as Record<string, boolean | number | string>)[key]
      return Boolean(val)
    },
    [markers]
  )

  const commitSingle = useCallback(
    (ts: number) => {
      if (isDisabledTs(ts)) return
      onChange?.(formatDateKeyUtc(ts))
    },
    [isDisabledTs, onChange]
  )

  const handleRangeClick = useCallback(
    (ts: number) => {
      if (isDisabledTs(ts)) return
      if (pendingStartTs === null) {
        setPendingStartTs(ts)
      } else {
        const { startTs, endTs } = normalizeDateRange(pendingStartTs, ts)
        setPendingStartTs(null)
        setHoverTs(null)
        onRangeChange?.({ start: formatDateKeyUtc(startTs), end: formatDateKeyUtc(endTs) })
      }
    },
    [isDisabledTs, pendingStartTs, onRangeChange]
  )

  // Compute active visual range [rangeStartTs, rangeEndTs]
  const activeVisual = useMemo(() => {
    if (mode === 'single') {
      const ts = value ? parseDateKeyUtc(value) : null
      return ts !== null ? { a: ts, b: ts, single: true, pending: false } : null
    }
    if (dragRange) {
      const { startTs, endTs } = normalizeDateRange(dragRange[0], dragRange[1])
      return { a: startTs, b: endTs, single: startTs === endTs, pending: false }
    }
    if (pendingStartTs !== null) {
      const endCandidate = hoverTs ?? pendingStartTs
      const { startTs, endTs } = normalizeDateRange(pendingStartTs, endCandidate)
      return { a: startTs, b: endTs, single: startTs === endTs, pending: hoverTs === null }
    }
    if (rangeValue?.start && rangeValue?.end) {
      const s = parseDateKeyUtc(rangeValue.start)
      const e = parseDateKeyUtc(rangeValue.end)
      if (s !== null && e !== null) {
        const { startTs, endTs } = normalizeDateRange(s, e)
        return { a: startTs, b: endTs, single: startTs === endTs, pending: false }
      }
    }
    return null
  }, [mode, value, dragRange, pendingStartTs, hoverTs, rangeValue])

  const handleGridPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || !e.isPrimary) return
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-date-ts]')
    if (!target || target.disabled) return
    const ts = Number(target.dataset.dateTs)
    if (!Number.isFinite(ts)) return
    dragStateRef.current = {
      pointerId: e.pointerId,
      anchorTs: ts,
      x0: e.clientX,
      y0: e.clientY,
      moved: false
    }
    if (mode === 'range') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Synthetic events in tests
      }
    }
  }

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const st = dragStateRef.current
    if (!st || st.pointerId !== e.pointerId) {
      // Hover preview during click-click range selection
      if (mode === 'range' && pendingStartTs !== null && !e.buttons) {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-date-ts]')
        if (btn && !btn.disabled) {
          setHoverTs(Number(btn.dataset.dateTs))
        }
      }
      return
    }
    if (mode !== 'range') return
    if (!st.moved && Math.hypot(e.clientX - st.x0, e.clientY - st.y0) > 5) {
      st.moved = true
    }
    if (!st.moved) return
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLButtonElement>('button[data-date-ts]')
    if (hit && daysGridRef.current?.contains(hit) && !hit.disabled) {
      const ts = Number(hit.dataset.dateTs)
      if (Number.isFinite(ts)) {
        setPendingStartTs(null)
        setDragRange([st.anchorTs, ts])
      }
    }
  }

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const st = dragStateRef.current
    if (!st || st.pointerId !== e.pointerId) return
    dragStateRef.current = null
    if (cancelled) {
      setDragRange(null)
      return
    }
    if (mode === 'range' && st.moved && dragRange) {
      const { startTs, endTs } = normalizeDateRange(dragRange[0], dragRange[1])
      setDragRange(null)
      setPendingStartTs(null)
      onRangeChange?.({ start: formatDateKeyUtc(startTs), end: formatDateKeyUtc(endTs) })
    } else if (!st.moved) {
      if (mode === 'single') commitSingle(st.anchorTs)
      else handleRangeClick(st.anchorTs)
    }
  }

  const handleDayKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, ts: number): void => {
    let deltaDays = 0
    if (e.key === 'ArrowLeft') deltaDays = -1
    else if (e.key === 'ArrowRight') deltaDays = 1
    else if (e.key === 'ArrowUp') deltaDays = -7
    else if (e.key === 'ArrowDown') deltaDays = 7
    else if (e.key === 'PageUp') {
      e.preventDefault()
      stepMonth(-1)
      return
    } else if (e.key === 'PageDown') {
      e.preventDefault()
      stepMonth(1)
      return
    } else return

    e.preventDefault()
    const targetTs = ts + deltaDays * DAY_MS
    const targetDate = new Date(targetTs)
    const targetKey = formatDateKeyUtc(targetTs)
    if (targetDate.getUTCFullYear() !== viewYear || targetDate.getUTCMonth() !== viewMonth) {
      setViewYear(targetDate.getUTCFullYear())
      setViewMonth(targetDate.getUTCMonth())
    }
    requestAnimationFrame(() => {
      daysGridRef.current?.querySelector<HTMLButtonElement>(`button[data-date-key="${targetKey}"]`)?.focus()
    })
  }

  const footerText = useMemo(() => {
    if (!activeVisual) return '请选择日期'
    const aKey = formatDateKeyUtc(activeVisual.a)
    const bKey = formatDateKeyUtc(activeVisual.b)
    if (mode === 'single') return `${viewYear}年${formatShortZhDate(aKey)}`
    if (activeVisual.pending) return `${formatShortZhDate(aKey)} 起 · 请选择结束日`
    return `${formatShortZhDate(aKey)} – ${formatShortZhDate(bKey)}`
  }, [activeVisual, mode, viewYear])

  const footerCount = useMemo(() => {
    if (mode !== 'range' || !activeVisual || activeVisual.pending) return ''
    const days = Math.round((activeVisual.b - activeVisual.a) / DAY_MS) + 1
    return `${days} 天`
  }, [mode, activeVisual])

  return (
    <div
      className={`dawn-sd${compact ? ' dawn-sd--compact' : ''}${className ? ` ${className}` : ''}`}
      role="application"
      aria-label={ariaLabel}
    >
      <div className="dawn-sd-head">
        <strong className="dawn-sd-title">
          {viewYear} 年 {viewMonth + 1} 月
        </strong>
        <div className="dawn-sd-nav">
          <button
            type="button"
            className="dawn-sd-today-btn"
            onClick={() => {
              const t = parseDateKeyUtc(todayKey)!
              const d = new Date(t)
              setViewYear(d.getUTCFullYear())
              setViewMonth(d.getUTCMonth())
              if (mode === 'single' && !isDisabledTs(t)) commitSingle(t)
            }}
          >
            今天
          </button>
          <button type="button" className="dawn-sd-round" aria-label="上个月" onClick={() => stepMonth(-1)}>
            <ChevronLeft size={14} />
          </button>
          <button type="button" className="dawn-sd-round" aria-label="下个月" onClick={() => stepMonth(1)}>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div
        ref={daysGridRef}
        className={`dawn-sd-days${mode === 'range' ? ' is-range-mode' : ''}`}
        onPointerDown={handleGridPointerDown}
        onPointerMove={handleGridPointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        onPointerLeave={() => {
          if (pendingStartTs !== null) setHoverTs(null)
        }}
      >
        {WEEKDAY_LABELS.map((w) => (
          <span key={w} className="dawn-sd-wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {cells.map((cell, idx) => {
          if (!cell.key || cell.ts === null) {
            return <span key={`blank-${idx}`} className="dawn-sd-blank" aria-hidden="true" />
          }
          const disabled = isDisabledTs(cell.ts)
          const isToday = cell.key === todayKey
          const isFirst = Boolean(activeVisual && cell.ts === activeVisual.a)
          const isLast = Boolean(activeVisual && cell.ts === activeVisual.b)
          const isEdge = isFirst || isLast
          const isBetween = Boolean(
            activeVisual && !activeVisual.single && cell.ts >= activeVisual.a && cell.ts <= activeVisual.b
          )
          const marked = hasMarker(cell.key)
          const highlighted = Boolean(highlights?.has(cell.key))
          return (
            <button
              key={cell.key}
              type="button"
              disabled={disabled}
              data-date-key={cell.key}
              data-date-ts={cell.ts}
              aria-pressed={isEdge || isBetween}
              aria-current={isToday ? 'date' : undefined}
              className={
                'dawn-sd-day' +
                (isToday ? ' is-today' : '') +
                (isBetween ? ' is-between' : '') +
                (isFirst ? ' is-first' : '') +
                (isLast ? ' is-last' : '') +
                (isEdge ? ' is-edge' : '') +
                (highlighted && !isEdge ? ' is-highlight' : '')
              }
              onClick={(e) => {
                // Pointer flow already handled mouse/touch; detail === 0 handles keyboard Enter/Space
                if (e.detail === 0) {
                  if (mode === 'single') commitSingle(cell.ts!)
                  else handleRangeClick(cell.ts!)
                }
              }}
              onKeyDown={(e) => handleDayKeyDown(e, cell.ts!)}
            >
              <span>{cell.dayNum}</span>
              {marked && <i className="dawn-sd-dot" aria-hidden="true" />}
            </button>
          )
        })}
      </div>

      {showFooter && (
        <div className="dawn-sd-foot">
          <span className="dawn-sd-summary">{footerText}</span>
          <div className="dawn-sd-foot-right">
            {footerCount && <small className="dawn-sd-count">{footerCount}</small>}
            {clearable && (value || rangeValue) && (
              <button
                type="button"
                className="dawn-sd-clear"
                onClick={() => {
                  setPendingStartTs(null)
                  setHoverTs(null)
                  onClear?.()
                }}
              >
                清除
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export interface ShootDaysPickerProps extends Omit<ShootDaysProps, 'className'> {
  placeholder?: string
  disabled?: boolean
  name?: string
  required?: boolean
  triggerClassName?: string
  popoverClassName?: string
  id?: string
}

/**
 * Popover-wrapped `ShootDays` date trigger suitable for replacing `<input type="date">` across forms.
 * Portals to `document.body` so it never creates fixed/z-index ancestors around `.gs-plate`.
 */
export function ShootDaysPicker({
  mode = 'single',
  value,
  rangeValue,
  onChange,
  onRangeChange,
  minDate,
  maxDate,
  markers,
  highlights,
  clearable = false,
  onClear,
  placeholder = '选择日期',
  disabled = false,
  name,
  required,
  triggerClassName = '',
  popoverClassName = '',
  id,
  ariaLabel
}: ShootDaysPickerProps): JSX.Element {
  const [open, setOpen] = useState(false)
  const motionMode = useEffectiveMotionMode()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; width: number; openAbove: boolean }>({
    top: 0,
    left: 0,
    width: 280,
    openAbove: false
  })
  const popoverId = useId()

  const computePos = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const popW = Math.min(296, window.innerWidth - 16)
    const popH = 312
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8))
    const spaceBelow = window.innerHeight - rect.bottom - 10
    const openAbove = !(spaceBelow >= popH || spaceBelow >= rect.top)
    const top = openAbove
      ? Math.max(8, rect.top - popH - 6)
      : Math.min(rect.bottom + 6, window.innerHeight - popH - 8)
    setPos({ top, left, width: popW, openAbove })
  }, [])

  useEffect(() => {
    if (!open) return
    computePos()
    const onOutside = (e: PointerEvent): void => {
      const t = e.target as Node | null
      if (!t) return
      if (triggerRef.current?.contains(t) || popRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    window.addEventListener('pointerdown', onOutside, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', computePos)
    window.addEventListener('scroll', computePos, true)
    return () => {
      window.removeEventListener('pointerdown', onOutside, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', computePos)
      window.removeEventListener('scroll', computePos, true)
    }
  }, [open, computePos])

  const displayLabel = useMemo(() => {
    if (mode === 'range' && rangeValue?.start && rangeValue?.end) {
      return `${formatShortZhDate(rangeValue.start)} – ${formatShortZhDate(rangeValue.end)}`
    }
    if (value) return value
    return ''
  }, [mode, value, rangeValue])

  return (
    <span className="dawn-sd-picker-wrap">
      {name && <input type="hidden" name={name} value={value ?? ''} required={required} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        className={`dawn-sd-trigger${!displayLabel ? ' is-placeholder' : ''}${open ? ' is-open' : ''}${triggerClassName ? ` ${triggerClassName}` : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={ariaLabel ?? (displayLabel ? `已选日期 ${displayLabel}` : placeholder)}
        onClick={() => setOpen((o) => !o)}
      >
        <Calendar size={14} className="dawn-sd-trigger-icon" aria-hidden="true" />
        <span className="dawn-sd-trigger-text">{displayLabel || placeholder}</span>
        {clearable && displayLabel && !disabled && (
          <span
            role="button"
            tabIndex={-1}
            className="dawn-sd-trigger-clear"
            aria-label="清除日期"
            onClick={(e) => {
              e.stopPropagation()
              onClear?.()
            }}
          >
            <X size={12} />
          </span>
        )}
      </button>
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                key="dawn-sd-pop"
                ref={popRef}
                id={popoverId}
                className={`dawn-sd-popover${popoverClassName ? ` ${popoverClassName}` : ''}`}
                style={{
                  top: pos.top,
                  left: pos.left,
                  width: pos.width,
                  transformOrigin: pos.openAbove ? 'bottom left' : 'top left'
                }}
                initial={
                  motionMode === 'os-reduced'
                    ? false
                    : motionMode === 'reduced'
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.9, y: pos.openAbove ? 6 : -6 }
                }
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={
                  motionMode === 'os-reduced'
                    ? { opacity: 0, transition: { duration: 0 } }
                    : motionMode === 'reduced'
                      ? { opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } }
                      : { opacity: 0, scale: 0.92, y: pos.openAbove ? 4 : -4, transition: { duration: 0.13, ease: 'easeIn' } }
                }
                transition={
                  motionMode === 'os-reduced'
                    ? { duration: 0 }
                    : motionMode === 'reduced'
                      ? { duration: 0.15, ease: 'easeOut' }
                      : GLASS_MODAL_SPRING
                }
                onPointerDown={(e) => e.stopPropagation()}
              >
                <ShootDays
                  mode={mode}
                  value={value}
                  rangeValue={rangeValue}
                  minDate={minDate}
                  maxDate={maxDate}
                  markers={markers}
                  highlights={highlights}
                  clearable={clearable}
                  onClear={() => {
                    onClear?.()
                    setOpen(false)
                  }}
                  onChange={(d) => {
                    onChange?.(d)
                    setOpen(false)
                  }}
                  onRangeChange={(r) => {
                    onRangeChange?.(r)
                    setOpen(false)
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </span>
  )
}

export default ShootDays
