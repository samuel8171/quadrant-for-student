/**
 * Adapted from DawnUI (plain-words-date: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/plain-words-date.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  formatDateKey,
  parseDateKey,
  parsePlainWordsDate,
  type PlainWordsDateResult
} from './plainWordsDateParser'

export interface PlainWordsDateProps {
  value: string
  onChange: (value: string) => void
  /** Fired whenever the parsed date/time changes */
  onParsedChange?: (result: PlainWordsDateResult) => void
  /** Optional callback when user clicks the recognized date badge or a day in the mini calendar */
  onCalendarAnchorClick?: (dateKey: string, timeMin: number | null) => void
  /** Show compact synced mini-calendar below the input (default false for compact inline composer, true for full view) */
  showMiniCalendar?: boolean
  /** Optional external dateKey highlight (e.g. synced back from ShootDays) */
  selectedDateKey?: string | null
  placeholder?: string
  ariaLabel?: string
  referenceDate?: Date
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>
  autoFocus?: boolean
  className?: string
}

const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日'] as const

function buildMonthGrid(year: number, month0: number): (Date | null)[] {
  const first = new Date(year, month0, 1)
  const leading = (first.getDay() + 6) % 7
  const daysCount = new Date(year, month0 + 1, 0).getDate()
  const cells: (Date | null)[] = []
  for (let i = 0; i < leading; i++) cells.push(null)
  for (let d = 1; d <= daysCount; d++) cells.push(new Date(year, month0, d))
  return cells
}

export function PlainWordsDate({
  value,
  onChange,
  onParsedChange,
  onCalendarAnchorClick,
  showMiniCalendar = false,
  selectedDateKey,
  placeholder = '试试输入：明天下午3点 开会 / 下周五交报告',
  ariaLabel = '自然语言日期输入',
  referenceDate,
  onKeyDown,
  autoFocus,
  className
}: PlainWordsDateProps): JSX.Element {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const mirrorRef = useRef<HTMLDivElement | null>(null)
  const prevMonthKeyRef = useRef<string>('')
  const [slideDir, setSlideDir] = useState<number>(0)

  const today = useMemo(() => {
    const d = referenceDate ? new Date(referenceDate.getTime()) : new Date()
    return new Date(d.getFullYear(), d.getMonth(), d.getDate())
  }, [referenceDate])

  const todayKey = useMemo(() => formatDateKey(today), [today])

  const parsed = useMemo(() => parsePlainWordsDate(value, today), [value, today])

  const lastEmittedRef = useRef<string>('')
  useEffect(() => {
    const sig = `${parsed.dateKey ?? ''}|${parsed.timeMin ?? ''}|${parsed.label}`
    if (sig !== lastEmittedRef.current) {
      lastEmittedRef.current = sig
      onParsedChange?.(parsed)
    }
  }, [parsed, onParsedChange])

  // Synchronize horizontal scroll between native input and mirror overlay
  const syncScroll = (): void => {
    if (inputRef.current && mirrorRef.current) {
      mirrorRef.current.scrollLeft = inputRef.current.scrollLeft
    }
  }

  // Render segmented text with `<u>` underlines over matched spans
  const mirrorNodes = useMemo(() => {
    if (!value) return null
    if (parsed.spans.length === 0) return value
    const nodes: React.ReactNode[] = []
    let cursor = 0
    for (const sp of parsed.spans) {
      if (sp.start > cursor) {
        nodes.push(<React.Fragment key={`t-${cursor}`}>{value.slice(cursor, sp.start)}</React.Fragment>)
      }
      nodes.push(
        <u key={`u-${sp.start}`} className={`dawn-pwd-u dawn-pwd-u--${sp.kind}`}>
          {value.slice(sp.start, sp.end)}
        </u>
      )
      cursor = sp.end
    }
    if (cursor < value.length) {
      nodes.push(<React.Fragment key={`t-${cursor}`}>{value.slice(cursor)}</React.Fragment>)
    }
    return nodes
  }, [value, parsed.spans])

  const activeDateKey = parsed.dateKey ?? selectedDateKey ?? null
  const activeDateObj = useMemo(() => (activeDateKey ? parseDateKey(activeDateKey) : null) ?? today, [activeDateKey, today])
  const monthKey = `${activeDateObj.getFullYear()}-${activeDateObj.getMonth()}`

  useEffect(() => {
    if (prevMonthKeyRef.current && prevMonthKeyRef.current !== monthKey) {
      const [py, pm] = prevMonthKeyRef.current.split('-').map(Number)
      const prevIdx = py * 12 + pm
      const nextIdx = activeDateObj.getFullYear() * 12 + activeDateObj.getMonth()
      setSlideDir(nextIdx >= prevIdx ? 1 : -1)
    }
    prevMonthKeyRef.current = monthKey
  }, [monthKey, activeDateObj])

  const monthCells = useMemo(
    () => buildMonthGrid(activeDateObj.getFullYear(), activeDateObj.getMonth()),
    [activeDateObj]
  )

  return (
    <div className={`dawn-pwd${className ? ` ${className}` : ''}`}>
      <div className="dawn-pwd-field">
        <div ref={mirrorRef} className="dawn-pwd-mirror" aria-hidden="true">
          {value ? mirrorNodes : <span className="dawn-pwd-placeholder">{placeholder}</span>}
        </div>
        <input
          ref={inputRef}
          type="text"
          className="dawn-pwd-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={syncScroll}
          onKeyUp={syncScroll}
          onKeyDown={onKeyDown}
          autoFocus={autoFocus}
          aria-label={ariaLabel}
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      {parsed.dateKey && (
        <div className="dawn-pwd-status">
          <button
            type="button"
            className="dawn-pwd-badge"
            onClick={() => onCalendarAnchorClick?.(parsed.dateKey!, parsed.timeMin)}
            title="点击同步到日历"
          >
            <span className="dawn-pwd-badge-dot" aria-hidden="true" />
            <span className="dawn-pwd-badge-text">{parsed.label}</span>
          </button>
        </div>
      )}

      {showMiniCalendar && (
        <div className="dawn-pwd-cal">
          <div className="dawn-pwd-cal-head">
            <span className="dawn-pwd-cal-month">
              {activeDateObj.getFullYear()}年{activeDateObj.getMonth() + 1}月
            </span>
            {parsed.label && <span className="dawn-pwd-cal-summary">{parsed.label}</span>}
          </div>
          <div className="dawn-pwd-cal-dow" aria-hidden="true">
            {WEEKDAY_HEADERS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div
            key={monthKey}
            className={`dawn-pwd-cal-grid${slideDir > 0 ? ' slide-next' : slideDir < 0 ? ' slide-prev' : ''}`}
          >
            {monthCells.map((cell, idx) => {
              if (!cell) return <span key={`e-${idx}`} className="dawn-pwd-cal-empty" />
              const key = formatDateKey(cell)
              const isSelected = key === activeDateKey
              const isToday = key === todayKey
              const isPast = cell.getTime() < today.getTime()
              return (
                <button
                  key={key}
                  type="button"
                  className={[
                    'dawn-pwd-cal-day',
                    isSelected ? 'is-selected' : '',
                    isToday ? 'is-today' : '',
                    isPast ? 'is-past' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-pressed={isSelected}
                  onClick={() => onCalendarAnchorClick?.(key, parsed.timeMin)}
                >
                  {cell.getDate()}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export default PlainWordsDate
