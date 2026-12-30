/**
 * Adapted from DawnUI (repeat-rule: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/repeat-rule.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { formatDateKey, parseDateKey } from './plainWordsDateParser'
import {
  expandRepeatDates,
  nextRepeatDates,
  parseRepeatRule,
  type ParsedRepeatRule
} from './repeatRuleParser'

export interface RepeatRuleProps {
  /** Controlled natural-language text (optional; if omitted component manages its own input state) */
  value?: string
  defaultValue?: string
  onValueChange?: (text: string) => void
  /** Called whenever the parsed repeat rule or preview highlighted dates change */
  onRuleChange?: (rule: ParsedRepeatRule | null, highlightedDates: string[]) => void
  /** Anchor start date key 'YYYY-MM-DD' (defaults to today) */
  startDate?: string
  /** Show 5-week (35-day) rolling calendar preview grid (default true) */
  showPreview?: boolean
  /** Quick preset chips for one-tap filling */
  presets?: readonly string[]
  placeholder?: string
  ariaLabel?: string
  className?: string
}

const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日'] as const
const WEEKDAY_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const
const DEFAULT_PRESETS = ['每天', '工作日', '每周一三五', '隔周二', '每月15号'] as const

function buildRolling35Days(today: Date): Date[] {
  const iso = today.getDay() === 0 ? 7 : today.getDay()
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (iso - 1))
  const list: Date[] = []
  for (let i = 0; i < 35; i++) {
    list.push(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i))
  }
  return list
}

function formatShortZhDate(key: string): string {
  const d = parseDateKey(key)
  if (!d) return key
  return `${d.getMonth() + 1}月${d.getDate()}日${WEEKDAY_SHORT[d.getDay()]}`
}

export function RepeatRule({
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  onRuleChange,
  startDate,
  showPreview = true,
  presets = DEFAULT_PRESETS,
  placeholder = '直接说：每周一三五 / 隔周二上午9点 / 每月15号',
  ariaLabel = '自然语言重复规则',
  className
}: RepeatRuleProps): JSX.Element {
  const [uncontrolledText, setUncontrolledText] = useState(defaultValue)
  const text = controlledValue !== undefined ? controlledValue : uncontrolledText

  const setText = (next: string): void => {
    if (controlledValue === undefined) setUncontrolledText(next)
    onValueChange?.(next)
  }

  const anchorDate = useMemo(() => {
    if (startDate) {
      const parsed = parseDateKey(startDate)
      if (parsed) return parsed
    }
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), now.getDate())
  }, [startDate])

  const anchorKey = useMemo(() => formatDateKey(anchorDate), [anchorDate])
  const rollingDays = useMemo(() => buildRolling35Days(anchorDate), [anchorDate])
  const rangeStart = formatDateKey(rollingDays[0])
  const rangeEnd = formatDateKey(rollingDays[rollingDays.length - 1])

  const parsedRule = useMemo(() => parseRepeatRule(text, anchorDate), [text, anchorDate])

  const highlightedDates = useMemo(() => {
    if (!parsedRule) return []
    return expandRepeatDates(parsedRule, anchorKey, rangeStart, rangeEnd)
  }, [parsedRule, anchorKey, rangeStart, rangeEnd])

  const highlightedSet = useMemo(() => new Set(highlightedDates), [highlightedDates])

  const nextTwo = useMemo(() => {
    if (!parsedRule) return []
    return nextRepeatDates(parsedRule, anchorKey, 2)
  }, [parsedRule, anchorKey])

  const lastSigRef = useRef<string>('')
  useEffect(() => {
    const sig = parsedRule
      ? `${parsedRule.freq}|${parsedRule.interval}|${(parsedRule.weekdays ?? []).join(',')}|${parsedRule.monthDay ?? ''}|${parsedRule.until ?? ''}|${parsedRule.timeMin ?? ''}|${highlightedDates.join(',')}`
      : 'null'
    if (sig !== lastSigRef.current) {
      lastSigRef.current = sig
      onRuleChange?.(parsedRule, highlightedDates)
    }
  }, [parsedRule, highlightedDates, onRuleChange])

  const ruleAnimKey = parsedRule ? `${parsedRule.label}|${parsedRule.until ?? ''}` : 'empty'
  let matchOrder = 0

  return (
    <div className={`dawn-rr${className ? ` ${className}` : ''}`}>
      <div className="dawn-rr-input-wrap">
        <input
          type="text"
          className="dawn-rr-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel}
          autoComplete="off"
          spellCheck={false}
        />
        {text && (
          <button
            type="button"
            className="dawn-rr-clear"
            aria-label="清除重复规则"
            onClick={() => setText('')}
          >
            ×
          </button>
        )}
      </div>

      {presets.length > 0 && (
        <div className="dawn-rr-presets" role="group" aria-label="常用重复规则">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`dawn-rr-chip${text.trim() === preset ? ' is-active' : ''}`}
              onClick={() => setText(text.trim() === preset ? '' : preset)}
            >
              {preset}
            </button>
          ))}
        </div>
      )}

      {text.trim() !== '' && (
        <div
          key={ruleAnimKey}
          className={`dawn-rr-pill${parsedRule ? ' is-valid' : ' is-unparsed'}`}
          role="status"
          aria-live="polite"
        >
          {parsedRule ? (
            <>
              <span className="dawn-rr-pill-badge">{parsedRule.label}</span>
              <span className="dawn-rr-pill-desc">{parsedRule.explanation}</span>
            </>
          ) : (
            <span className="dawn-rr-pill-desc">还没读出规则，试试“每天”“每周一三五”或“每月15号”</span>
          )}
        </div>
      )}

      {showPreview && parsedRule && (
        <div className="dawn-rr-cal">
          <div className="dawn-rr-dow" aria-hidden="true">
            {WEEKDAY_HEADERS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div key={ruleAnimKey} className="dawn-rr-grid">
            {rollingDays.map((d) => {
              const key = formatDateKey(d)
              const isToday = key === anchorKey
              const isOn = highlightedSet.has(key)
              const delayMs = isOn ? Math.min(matchOrder++, 8) * 45 : 0
              const isFirstOfMonth = d.getDate() === 1
              return (
                <span
                  key={key}
                  className={[
                    'dawn-rr-cell',
                    isOn ? 'is-on' : '',
                    isToday ? 'is-today' : '',
                    d.getTime() < anchorDate.getTime() ? 'is-past' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={isOn ? ({ animationDelay: `${delayMs}ms` } as React.CSSProperties) : undefined}
                  title={key}
                >
                  {isFirstOfMonth ? `${d.getMonth() + 1}月` : d.getDate()}
                </span>
              )
            })}
          </div>
          {nextTwo.length > 0 && (
            <div className="dawn-rr-next">
              下次 {formatShortZhDate(nextTwo[0])}
              {nextTwo[1] ? `，然后 ${formatShortZhDate(nextTwo[1])}` : ''}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default RepeatRule
