import type { CSSProperties } from 'react'
import type { CourseOccurrence } from '../../../../shared/timetable'
import { withAlpha } from '../../lib/color'
import { eventHeightPx, eventTopPx, minutesToLabel } from '../../lib/weekRules'

export default function CourseTimeBlock({ course, hourPx, padding = 0, onOpen }: {
  course: CourseOccurrence; hourPx: number; padding?: number; onOpen: () => void
}): JSX.Element | null {
  const start = Math.max(420, course.startMin)
  if (start >= course.endMin) return null
  const height = eventHeightPx(start, course.endMin, hourPx)
  const overview = padding === 0
  const timeRange = `${minutesToLabel(course.startMin)}–${minutesToLabel(course.endMin)}`
  const fullTitle = `${course.title} · ${timeRange}${course.location ? ` · ${course.location}` : ''}`
  const overviewMultiline = overview && height >= 30
  const showOverviewSub = overview && height >= 48
  const compact = !overview && height < 22
  const inlineMeta = !overview && height >= 22 && height < 40
  const showDayMeta = !overview && height >= 40
  const showDayLocation = !overview && height >= 54 && Boolean(course.location)

  return <button type="button"
    className={`day-event read-only planner-time-block${overview ? ' overview' : ''}${overviewMultiline ? ' overview-multiline' : ''}${compact ? ' compact' : ''}${inlineMeta ? ' inline-meta' : ''}`}
    aria-label={fullTitle} title={fullTitle} data-course-id={course.id} data-item-color={course.color} onClick={onOpen}
    style={{ top: eventTopPx(start, hourPx) + padding, height,
      backgroundColor: withAlpha(course.color, 0.27), borderColor: withAlpha(course.color, 0.55), boxShadow: `inset 3px 0 0 ${course.color}`,
      '--item-color': course.color } as CSSProperties}>
    <div className="day-event-head">
      <span className="day-event-title">{course.title}</span>
      {inlineMeta && <span className="day-event-inline-time">{timeRange}</span>}
    </div>
    {showOverviewSub && <span className="day-event-overview-time">{course.location || timeRange}</span>}
    {showDayMeta && <span className="day-event-meta">
      <span className="day-event-time">{timeRange}</span>
      {showDayLocation && <span className="day-event-quadrant">· {course.location}</span>}
    </span>}
  </button>
}
