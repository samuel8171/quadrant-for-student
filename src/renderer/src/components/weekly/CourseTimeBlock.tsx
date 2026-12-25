import type { CSSProperties } from 'react'
import type { CourseOccurrence } from '../../../../shared/timetable'
import { withAlpha } from '../../lib/color'
import {
  DAY_MIN_BLOCK_H,
  OVERVIEW_MIN_BLOCK_H,
  blockColumnStyle,
  eventHeightPx,
  eventTopPx,
  minutesToLabel
} from '../../lib/weekRules'

interface Props {
  course: CourseOccurrence
  hourPx: number
  padding?: number
  col?: number
  cols?: number
  maxBottom?: number
  onOpen: () => void
}

export default function CourseTimeBlock({
  course,
  hourPx,
  padding = 0,
  col = 0,
  cols = 1,
  maxBottom,
  onOpen
}: Props): JSX.Element | null {
  const start = Math.max(420, course.startMin)
  if (start >= course.endMin) return null
  const overview = padding === 0
  const minH = overview ? OVERVIEW_MIN_BLOCK_H : DAY_MIN_BLOCK_H
  const rawHeight = eventHeightPx(start, course.endMin, hourPx)
  const rawTop = eventTopPx(start, hourPx) + padding
  const height = Math.max(minH, rawHeight)
  const top = maxBottom !== undefined ? Math.min(rawTop, Math.max(padding, maxBottom - height)) : rawTop
  const timeRange = `${minutesToLabel(course.startMin)}–${minutesToLabel(course.endMin)}`
  const fullTitle = `课程：${course.title} · ${timeRange}${course.location ? ` · ${course.location}` : ''}`
  const overviewTight = overview && height < 22
  const overviewMultiline = overview && height >= 38
  const showOverviewSub = overview && height >= 56
  const compact = !overview && height < 24
  const inlineMeta = !overview && height >= 24 && height < 46
  const showDayMeta = !overview && height >= 46
  const showDayLocation = !overview && height >= 56 && Boolean(course.location)
  const showInlineTime = inlineMeta && cols < 3
  const columnPos = blockColumnStyle(col, cols, 2, overview ? 2 : 12, 2)

  return (
    <button
      type="button"
      className={`day-event read-only planner-time-block is-course-block${overview ? ' overview' : ''}${
        overviewTight ? ' overview-tight' : ''
      }${overviewMultiline ? ' overview-multiline' : ''}${compact ? ' compact' : ''}${
        inlineMeta ? ' inline-meta' : ''
      }${cols > 1 ? ' is-split-col' : ''}`}
      aria-label={fullTitle}
      title={fullTitle}
      data-course-id={course.id}
      data-item-color={course.color}
      onClick={onOpen}
      style={{
        top,
        height,
        ...columnPos,
        backgroundColor: withAlpha(course.color, overview ? 0.24 : 0.20),
        borderColor: withAlpha(course.color, 0.72),
        '--item-color': course.color
      } as CSSProperties}
    >
      <div className="day-event-head">
        <span className="course-kind-badge" aria-hidden="true">课</span>
        <span className="day-event-title">{course.title}</span>
        {showInlineTime && <span className="day-event-inline-time">{timeRange}</span>}
      </div>
      {showOverviewSub && (
        <span className="day-event-overview-time">{course.location || timeRange}</span>
      )}
      {showDayMeta && (
        <span className="day-event-meta">
          <span className="day-event-time">{timeRange}</span>
          {showDayLocation && <span className="day-event-quadrant">· {course.location}</span>}
        </span>
      )}
    </button>
  )
}
