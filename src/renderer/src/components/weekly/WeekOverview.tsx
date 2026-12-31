import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useAppStore } from '../../state/appStore'
import {
  OVERVIEW_MIN_BLOCK_H,
  dateKey,
  eventsOnDate,
  eventHeightPx,
  eventTopPx,
  formatDateRange,
  layoutDayBlocks,
  minutesToLabel,
  streakNumber,
  weekDays,
  weekIndexFromAnchor,
  weekdayName
} from '../../lib/weekRules'
import {
  MOBILE_WEEK_DAY_MIN_WIDTH,
  MOBILE_WEEK_END_MIN,
  MOBILE_WEEK_START_MIN
} from '../../lib/weeklyMobileLayout'
import EventBlock from './EventBlock'
import CourseTimeBlock from './CourseTimeBlock'
import { courseOccurrences } from '../../../../shared/timetable'
import { selectAvailableCommitments } from '../../../../shared/commitments'

const HEADER_H = 44

interface Props {
  monday: Date
  onOpenDay: (key: string, originEl?: HTMLElement | null) => void
  onOpenCommitments?: () => void
  className?: string
  slideClass?: string
}

export default function WeekOverview({
  monday,
  onOpenDay,
  onOpenCommitments,
  className,
  slideClass
}: Props): JSX.Element {
  const weekEvents = useAppStore((s) => s.data.weekEvents)
  const timetable = useAppStore((s) => s.data.timetable)
  const commitments = useAppStore((s) => s.data.commitments)
  const boardRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const [boardH, setBoardH] = useState(0)

  const hourPx = Math.min(64, Math.max(38, (boardH - HEADER_H) / 17))
  const gridHeight = 17 * hourPx
  const minVisualMinutes = (OVERVIEW_MIN_BLOCK_H / hourPx) * 60
  const days = weekDays(monday)
  const courses = courseOccurrences(timetable, dateKey(days[0]), dateKey(days[6]))
  const pendingCount = new Set(days.flatMap((day) => selectAvailableCommitments({ commitments, weekEvents }, dateKey(day)).map((item) => item.id))).size
  const hours = Array.from(
    { length: (MOBILE_WEEK_END_MIN - MOBILE_WEEK_START_MIN) / 60 },
    (_, i) => MOBILE_WEEK_START_MIN + i * 60
  )

  const daysRef = useRef(days)
  daysRef.current = days
  const centerTodayOnMobile = useCallback((): void => {
    const grid = gridRef.current
    if (!grid || !window.matchMedia('(max-width: 767px)').matches) return
    const todayKey = dateKey(new Date())
    const todayIndex = daysRef.current.findIndex((day) => dateKey(day) === todayKey)
    if (todayIndex < 0) return
    const scroller = grid.querySelector<HTMLElement>('[data-overlayscrollbars-viewport]') ?? grid
    const viewportWidth = scroller.clientWidth
    if (viewportWidth <= 0) return
    const visibleCols = Math.max(1, Math.floor((viewportWidth - 52) / MOBILE_WEEK_DAY_MIN_WIDTH))
    // Snap horizontal scroll to a whole column boundary so the leftmost visible day aligns
    // flush with the sticky time-axis gutter instead of peeking half-clipped underneath it.
    const firstVisibleCol = Math.max(0, Math.min(7 - visibleCols, todayIndex - Math.floor(visibleCols / 2)))
    const target = firstVisibleCol * MOBILE_WEEK_DAY_MIN_WIDTH
    scroller.scrollLeft = Math.max(0, Math.min(target, scroller.scrollWidth - viewportWidth))
  }, [])

  useEffect(() => {
    const el = boardRef.current
    if (!el) return
    let prevWidth = el.clientWidth
    const update = (): void => {
      const w = el.clientWidth
      if (el.clientHeight > 0) setBoardH(el.clientHeight)
      if (w > 0 && prevWidth === 0) {
        const grid = gridRef.current
        const scroller = grid?.querySelector<HTMLElement>('[data-overlayscrollbars-viewport]') ?? grid
        if (scroller && scroller.scrollLeft === 0) {
          centerTodayOnMobile()
        }
      }
      prevWidth = w
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [centerTodayOnMobile])

  useEffect(() => {
    centerTodayOnMobile()
  }, [monday.getTime(), centerTodayOnMobile])

  return (
    <div className={`weekly-page ${className ?? ''}`}>
      <div className="week-range">{formatDateRange(monday)}{pendingCount > 0 && onOpenCommitments &&
        <button type="button" className="modal-btn planner-week-pending" onClick={onOpenCommitments}>待排 {pendingCount} 件</button>}</div>
      <div className="week-board" ref={boardRef}>
        <div
          ref={gridRef}
          className={`week-grid ${slideClass ?? ''}`}
          key={weekIndexFromAnchor(monday)}
          style={{ '--mobile-week-day-min-width': `${MOBILE_WEEK_DAY_MIN_WIDTH}px` } as React.CSSProperties}
        >
          <div className="week-gutter">
            <div className="week-gutter-head" />
            <div className="week-hour-labels">
              {hours.map((h) => (
                <div key={h} className="week-hour-label" style={{ height: hourPx }}>
                  {h === 420 ? '' : minutesToLabel(h)}
                </div>
              ))}
            </div>
          </div>
          {days.map((day) => {
            const key = dateKey(day)
            const events = eventsOnDate(weekEvents, key)
            const dayCourses = courses.filter((course) => course.date === key && Math.max(420, course.startMin) < course.endMin)
            const layoutMap = layoutDayBlocks(
              [
                ...dayCourses.map((c) => ({ id: `c:${c.id}`, startMin: Math.max(420, c.startMin), endMin: c.endMin, priority: 0 })),
                ...events.map((e) => ({ id: `e:${e.id}`, startMin: e.startMin, endMin: e.endMin, priority: 1 }))
              ],
              minVisualMinutes
            )
            const isToday = key === dateKey(new Date())
            return (
              <div className="week-col" key={key}>
                <button
                  type="button"
                  data-week-day-btn={key}
                  data-tutorial-id={isToday ? 'week-today-btn' : undefined}
                  className={`week-col-head${isToday ? ' today' : ''}`}
                  aria-label={`${weekdayName(day)} ${day.getMonth() + 1}/${day.getDate()}${isToday ? '，今天' : ''}`}
                  onClick={(e) => onOpenDay(key, e.currentTarget)}
                >
                  <span className="week-col-weekday">{weekdayName(day)}</span>
                  <span className="week-col-date">
                    {day.getMonth() + 1}/{day.getDate()}
                    {isToday && <span className="week-today-dot" aria-hidden="true" />}
                  </span>
                </button>
                <div
                  className="week-col-body"
                  style={{
                    height: gridHeight,
                    backgroundImage: `repeating-linear-gradient(to bottom, var(--grid-line, rgba(255,255,255,0.06)) 0px, var(--grid-line, rgba(255,255,255,0.06)) 1px, transparent 1px, transparent ${hourPx}px)`
                  }}
                  onClick={(e) => {
                    if ((e.target as Element).closest('[data-course-id]')) return
                    const head = e.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-week-day-btn="${key}"]`)
                    onOpenDay(key, head ?? e.currentTarget)
                  }}
                >
                  {dayCourses.map((course) => {
                    const slot = layoutMap.get(`c:${course.id}`)
                    return (
                      <CourseTimeBlock
                        key={course.id}
                        course={course}
                        hourPx={hourPx}
                        col={slot?.col}
                        cols={slot?.cols}
                        maxBottom={gridHeight}
                        onOpen={() => {
                          const head = gridRef.current?.querySelector<HTMLElement>(`[data-week-day-btn="${key}"]`)
                          onOpenDay(key, head)
                        }}
                      />
                    )
                  })}
                  {events.map((e) => {
                    const slot = layoutMap.get(`e:${e.id}`)
                    const top = eventTopPx(e.startMin, hourPx)
                    const rawH = eventHeightPx(e.startMin, e.endMin, hourPx)
                    const height = Math.min(Math.max(OVERVIEW_MIN_BLOCK_H, rawH), Math.max(OVERVIEW_MIN_BLOCK_H, gridHeight - top))
                    return (
                      <EventBlock
                        key={e.id}
                        event={e}
                        interactive={false}
                        overview
                        top={Math.min(top, Math.max(0, gridHeight - height))}
                        height={height}
                        col={slot?.col}
                        cols={slot?.cols}
                      />
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function WeekOverviewControls({ monday, onShift }: { monday: Date; onShift: (weeks: number) => void }): JSX.Element {
  const offset = useAppStore((s) => s.data.weekCounterOffset)
  const setOffset = useAppStore((s) => s.setWeekCounterOffset)
  const [editingStreak, setEditingStreak] = useState<string | null>(null)
  const week = streakNumber(monday, offset)

  const commitStreak = (value: string): void => {
    const parsed = parseInt(value, 10)
    if (Number.isFinite(parsed)) setOffset(Math.max(1, parsed) - (weekIndexFromAnchor(monday) + 1))
    setEditingStreak(null)
  }

  return <>
    <div className="week-nav">
      <button type="button" className="icon-btn" title="上一周" aria-label="上一周" onClick={() => onShift(-1)}>
        <ChevronLeft size={16} />
      </button>
      <button type="button" className="icon-btn" title="下一周" aria-label="下一周" onClick={() => onShift(1)}>
        <ChevronRight size={16} />
      </button>
    </div>
    <div className="streak">
      {editingStreak === null ? <button type="button" className="streak-value" title="点击修改周数" onClick={() => setEditingStreak(String(week))}>
        <span className="planner-streak-prefix">坚持</span>第 {week} 周
      </button> : <input className="streak-input" aria-label="坚持周数" autoFocus type="number" min={1}
        value={editingStreak} onChange={(event) => setEditingStreak(event.target.value)} onBlur={() => commitStreak(editingStreak)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commitStreak(editingStreak)
          if (event.key === 'Escape') setEditingStreak(null)
        }} />}
    </div>
  </>
}
