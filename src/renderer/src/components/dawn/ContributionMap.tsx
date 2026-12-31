/**
 * Adapted from DawnUI (contribution-map: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/contribution-map.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useMemo, useRef, useState } from 'react'
import { clamp } from './springPhysics'

export interface ContributionDay {
  date: string // 'YYYY-MM-DD'
  count: number
  level: 0 | 1 | 2 | 3 | 4
  breakdown?: {
    events?: number
    completed?: number
    notes?: number
    focus?: number
  }
}

export interface ContributionMapProps {
  /** Chronologically ordered daily cells (Monday-aligned or arbitrary; component aligns to Mon-Sun columns) */
  days: readonly ContributionDay[]
  /** Header title override */
  title?: string
  /** Subtitle below header (e.g. "最近 20 周") */
  subtitle?: string
  /** Unit suffix for count tooltip (default "项活动") */
  unitLabel?: string
  /** Optional cell click callback */
  onSelectDay?: (day: ContributionDay) => void
  className?: string
  ariaLabel?: string
}

const DOW_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const

function parseLocalDate(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

function formatDayZh(key: string): string {
  const d = parseLocalDate(key)
  if (!d) return key
  const dow = DOW_LABELS[(d.getDay() + 6) % 7]
  return `${d.getMonth() + 1}月${d.getDate()}日 ${dow}`
}

export function ContributionMap({
  days,
  title,
  subtitle,
  unitLabel = '项活动',
  onSelectDay,
  className = '',
  ariaLabel = '活动热力图'
}: ContributionMapProps): JSX.Element {
  const stageWrapRef = useRef<HTMLDivElement>(null)
  const [activePos, setActivePos] = useState<{
    weekIdx: number
    dayIdx: number
    day: ContributionDay
    x: number
    y: number
    flipBelow: boolean
  } | null>(null)

  // Group cells into Monday-Sunday week columns
  const { weeks, monthLabels, totalCount } = useMemo(() => {
    if (days.length === 0) {
      return { weeks: [] as Array<Array<ContributionDay | null>>, monthLabels: [] as Array<{ weekIdx: number; label: string }>, totalCount: 0 }
    }
    const firstDate = parseLocalDate(days[0].date)
    const leadBlanks = firstDate ? (firstDate.getDay() + 6) % 7 : 0
    const padded: Array<ContributionDay | null> = [...Array(leadBlanks).fill(null), ...days]
    const wkList: Array<Array<ContributionDay | null>> = []
    for (let i = 0; i < padded.length; i += 7) {
      const slice = padded.slice(i, i + 7)
      while (slice.length < 7) slice.push(null)
      wkList.push(slice)
    }
    const months: Array<{ weekIdx: number; label: string }> = []
    let prevMonth = -1
    wkList.forEach((col, wIdx) => {
      const firstReal = col.find((c): c is ContributionDay => c !== null)
      if (!firstReal) return
      const dt = parseLocalDate(firstReal.date)
      if (!dt) return
      const m = dt.getMonth()
      if (m !== prevMonth) {
        months.push({ weekIdx: wIdx, label: `${m + 1}月` })
        prevMonth = m
      }
    })
    const sum = days.reduce((acc, d) => acc + d.count, 0)
    return { weeks: wkList, monthLabels: months, totalCount: sum }
  }, [days])

  const activateCell = (weekIdx: number, dayIdx: number, day: ContributionDay, target: HTMLElement): void => {
    const wrap = stageWrapRef.current
    if (!wrap) return
    const wr = wrap.getBoundingClientRect()
    const cr = target.getBoundingClientRect()
    const cx = cr.left - wr.left + cr.width / 2
    const cy = cr.top - wr.top
    const flipBelow = cy < 56
    setActivePos({
      weekIdx,
      dayIdx,
      day,
      x: clamp(cx, 62, Math.max(62, wr.width - 62)),
      y: flipBelow ? cy + cr.height + 8 : cy - 8,
      flipBelow
    })
  }

  const breakdownParts = useMemo(() => {
    const b = activePos?.day.breakdown
    if (!b) return []
    const out: string[] = []
    if (b.events) out.push(`排程 ${b.events}`)
    if (b.completed) out.push(`完成 ${b.completed}`)
    if (b.notes) out.push(`随记 ${b.notes}`)
    if (b.focus) out.push(`专注 ${b.focus}`)
    return out
  }, [activePos])

  return (
    <div
      className={`dawn-cm${className ? ` ${className}` : ''}`}
      role="region"
      aria-label={ariaLabel}
      onPointerLeave={() => setActivePos(null)}
    >
      <div className="dawn-cm-head">
        <div className="dawn-cm-head-left">
          <strong className="dawn-cm-total">
            {title ?? `${totalCount.toLocaleString('zh-CN')} ${unitLabel}`}
          </strong>
          {subtitle && <span className="dawn-cm-sub">{subtitle}</span>}
        </div>
        <div className="dawn-cm-legend" aria-hidden="true">
          <span>少</span>
          {[0, 1, 2, 3, 4].map((lv) => (
            <i key={lv} className={`dawn-cm-lg-dot lv-${lv}`} />
          ))}
          <span>多</span>
        </div>
      </div>

      <div ref={stageWrapRef} className="dawn-cm-stage">
        <div className="dawn-cm-scroll">
          <div className="dawn-cm-body">
            <div className="dawn-cm-dow-col" aria-hidden="true">
              <span className="dawn-cm-month-spacer" />
              {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                <span key={d} className="dawn-cm-dow">
                  {d === 0 || d === 2 || d === 4 ? DOW_LABELS[d] : ''}
                </span>
              ))}
            </div>

            <div className="dawn-cm-weeks">
              {weeks.map((col, wIdx) => {
                const mLabel = monthLabels.find((m) => m.weekIdx === wIdx)?.label ?? ''
                const isWeekActive = activePos?.weekIdx === wIdx
                return (
                  <div
                    key={wIdx}
                    className={`dawn-cm-week${isWeekActive ? ' is-week-active' : ''}`}
                  >
                    <span className="dawn-cm-month" aria-hidden="true">
                      {mLabel}
                    </span>
                    {col.map((cell, dIdx) => {
                      if (!cell) {
                        return <span key={`empty-${wIdx}-${dIdx}`} className="dawn-cm-cell is-empty" aria-hidden="true" />
                      }
                      const isActive = activePos?.weekIdx === wIdx && activePos?.dayIdx === dIdx
                      return (
                        <button
                          key={cell.date}
                          type="button"
                          className={`dawn-cm-cell lv-${cell.level}${isActive ? ' is-active' : ''}`}
                          aria-label={`${formatDayZh(cell.date)}：${cell.count} ${unitLabel}`}
                          onMouseEnter={(e) => activateCell(wIdx, dIdx, cell, e.currentTarget)}
                          onFocus={(e) => activateCell(wIdx, dIdx, cell, e.currentTarget)}
                          onClick={(e) => {
                            activateCell(wIdx, dIdx, cell, e.currentTarget)
                            onSelectDay?.(cell)
                          }}
                        />
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {activePos && (
          <div
            className={`dawn-cm-tooltip${activePos.flipBelow ? ' is-below' : ' is-above'}`}
            style={{ left: activePos.x, top: activePos.y }}
            role="status"
          >
            <strong>
              {activePos.day.count} {unitLabel}
            </strong>
            <span>{formatDayZh(activePos.day.date)}</span>
            {breakdownParts.length > 0 && (
              <small className="dawn-cm-breakdown">{breakdownParts.join(' · ')}</small>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default ContributionMap
