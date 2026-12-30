import { useMemo, useState } from 'react'
import { ArrowRight, CalendarDays } from 'lucide-react'
import { dateKey } from '../../../../shared/dateKey'
import { courseOccurrences } from '../../../../shared/timetable'
import { FlipDate } from '../dawn/FlipDate'
import { GlassMetrics } from '../dawn/GlassMetrics'
import { ShootDays, formatShortZhDate } from '../dawn/ShootDays'
import { useAppStore } from '../../state/appStore'

const WEEKDAYS_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'] as const

export interface NowDateCalendarCardProps {
  now: Date
  /** Compact mode used inside mobile ZoomInto grid tile */
  compact?: boolean
  onJumpDay?: (date: string) => void
}

/** Collect all date keys carrying scheduled events, active commitments, or countdown targets. */
export function collectCalendarMarkerDates(
  weekEvents: readonly { date: string }[],
  commitments: readonly { startDate: string; endDate: string; canceledAt?: string; completion?: unknown }[] | undefined,
  countdowns: readonly { targetDate: string }[] | undefined,
  courseDates: readonly string[]
): Set<string> {
  const set = new Set<string>()
  for (const e of weekEvents) set.add(e.date)
  for (const d of courseDates) set.add(d)
  for (const c of countdowns ?? []) set.add(c.targetDate)
  for (const cm of commitments ?? []) {
    if (cm.canceledAt || cm.completion) continue
    set.add(cm.startDate)
    set.add(cm.endDate)
  }
  return set
}

export function NowDateCalendarCard({
  now,
  compact = false,
  onJumpDay
}: NowDateCalendarCardProps): JSX.Element {
  const today = dateKey(now)
  const [selectedDate, setSelectedDate] = useState(today)
  const weekEvents = useAppStore((s) => s.data.weekEvents)
  const timetable = useAppStore((s) => s.data.timetable)
  const commitments = useAppStore((s) => s.data.commitments)
  const countdowns = useAppStore((s) => s.data.nowDashboard?.countdowns)
  const openPlannerTarget = useAppStore((s) => s.openPlannerTarget)

  const monthLabel = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`
  const weekdayLabel = WEEKDAYS_ZH[now.getDay()]

  const markerDates = useMemo(() => {
    const year = now.getFullYear()
    const month = now.getMonth()
    const from = `${year}-${String(month + 1).padStart(2, '0')}-01`
    const nextMonthEnd = new Date(year, month + 2, 0)
    const to = dateKey(nextMonthEnd)
    const courses = courseOccurrences(timetable, from, to).map((c) => c.date)
    return collectCalendarMarkerDates(weekEvents, commitments, countdowns, courses)
  }, [now, weekEvents, timetable, commitments, countdowns])

  const selectedDayCount = useMemo(() => {
    const eventsCount = weekEvents.filter((e) => e.date === selectedDate).length
    const coursesCount = courseOccurrences(timetable, selectedDate, selectedDate).length
    return eventsCount + coursesCount
  }, [weekEvents, timetable, selectedDate])

  const jumpToDate = (targetDate: string): void => {
    if (onJumpDay) {
      onJumpDay(targetDate)
      return
    }
    openPlannerTarget({ kind: 'day', date: targetDate })
  }

  if (compact) {
    return (
      <GlassMetrics tone="accent" className="now-card now-card--compact now-date-compact">
        <div className="now-card-head">
          <span className="now-card-eyebrow">
            <CalendarDays size={13} aria-hidden="true" />
            日历
          </span>
          <span className="now-card-chip">{weekdayLabel}</span>
        </div>
        <div className="now-date-compact-body">
          <FlipDate day={now.getDate()} monthLabel={`${now.getMonth() + 1}月`} size="sm" />
          <div className="now-date-compact-meta">
            <strong>今天</strong>
            <span>{selectedDayCount > 0 ? `今日 ${selectedDayCount} 项` : '暂无排程'}</span>
          </div>
        </div>
      </GlassMetrics>
    )
  }

  return (
    <GlassMetrics tone="accent" className="now-card now-date-card">
      <div className="now-date-top">
        <FlipDate
          day={now.getDate()}
          monthLabel={monthLabel}
          weekdayLabel={weekdayLabel}
          size="lg"
          onClick={() => setSelectedDate(today)}
        />
        <div className="now-date-actions">
          <span className="now-card-eyebrow">
            <CalendarDays size={13} aria-hidden="true" />
            今日档期
          </span>
          <strong className="now-date-selected-label">
            {selectedDate === today ? '今天' : formatShortZhDate(selectedDate)}
          </strong>
          <span className="now-date-selected-sub">
            {selectedDayCount > 0 ? `${selectedDayCount} 项日程 / 课程` : '暂无排程'}
          </span>
          <button
            type="button"
            className="now-inline-link"
            onClick={() => jumpToDate(selectedDate)}
          >
            <span>查看时间轴</span>
            <ArrowRight size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="now-date-calendar">
        <ShootDays
          compact
          showFooter={false}
          mode="single"
          value={selectedDate}
          markers={markerDates}
          onChange={(d) => setSelectedDate(d)}
          ariaLabel="此刻日历"
        />
      </div>
    </GlassMetrics>
  )
}

export default NowDateCalendarCard
