import { memo, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react'
import { getCommitmentStatus } from '../../../../shared/commitments'
import { dateKey } from '../../../../shared/dateKey'
import { courseOccurrences } from '../../../../shared/timetable'
import type { AppData } from '../../../../shared/types'
import { useNowPrefsStore } from '../../lib/nowPrefs'
import { GlassMetrics } from '../dawn/GlassMetrics'
import { MatrixDigits } from '../dawn/MatrixDigits'
import { isReducedMotion } from '../dawn/springPhysics'
import { useAppStore } from '../../state/appStore'

export interface NowMetricSlide {
  id: 'today-plan' | 'backlog' | 'quadrant'
  label: string
  shortLabel: string
  count: number
  hint: string
  tone: 'accent' | 'warm' | 'mint'
}

/** Pure aggregator for the 3 Now-dashboard MatrixDigits slides. */
export function computeNowMetricSlides(
  data: Pick<AppData, 'weekEvents' | 'timetable' | 'commitments' | 'events'>,
  today: string
): NowMetricSlide[] {
  const todayEvents = data.weekEvents.filter((e) => e.date === today).length
  const todayCourses = courseOccurrences(data.timetable, today, today).length
  const todayTotal = todayEvents + todayCourses

  const scheduledCommitmentIds = new Set(
    data.weekEvents.map((e) => e.commitmentId).filter((id): id is string => Boolean(id))
  )
  let activeBacklog = 0
  for (const c of data.commitments ?? []) {
    const status = getCommitmentStatus(c, today, scheduledCommitmentIds.has(c.id))
    if (status === 'pending' || status === 'scheduled' || status === 'grace') {
      activeBacklog += 1
    }
  }

  const quadrantCount = data.events.length

  return [
    {
      id: 'today-plan',
      label: '今日计划',
      shortLabel: '今日计划',
      count: todayTotal,
      hint: todayCourses > 0 ? `日程 ${todayEvents} · 课程 ${todayCourses}` : '点击直达今日时间轴',
      tone: 'accent'
    },
    {
      id: 'backlog',
      label: '待排事项',
      shortLabel: '待排事项',
      count: activeBacklog,
      hint: activeBacklog > 0 ? '点击前往待排列表' : '当前待排已清空',
      tone: 'warm'
    },
    {
      id: 'quadrant',
      label: '四象限计划',
      shortLabel: '四象限',
      count: quadrantCount,
      hint: '点击进入四象限视图',
      tone: 'mint'
    }
  ]
}

export interface NowMetricsCarouselProps {
  now: Date
  active?: boolean
  compact?: boolean
}

export const NowMetricsCarousel = memo(function NowMetricsCarousel({
  now,
  active = true,
  compact = false
}: NowMetricsCarouselProps): JSX.Element {
  const today = dateKey(now)
  const weekEvents = useAppStore((s) => s.data.weekEvents)
  const timetable = useAppStore((s) => s.data.timetable)
  const commitments = useAppStore((s) => s.data.commitments)
  const events = useAppStore((s) => s.data.events)
  const openPlannerTarget = useAppStore((s) => s.openPlannerTarget)
  const requestPage = useAppStore((s) => s.requestPage)

  const slideIndex = useNowPrefsStore((s) => s.matrixSlideIndex)
  const setSlideIndex = useNowPrefsStore((s) => s.setMatrixSlideIndex)
  const [hovered, setHovered] = useState(false)

  const slides = useMemo(
    () => computeNowMetricSlides({ weekEvents, timetable, commitments, events }, today),
    [weekEvents, timetable, commitments, events, today]
  )
  const current = slides[slideIndex % slides.length] ?? slides[0]

  useEffect(() => {
    if (!active || hovered || isReducedMotion()) return
    const id = window.setInterval(() => {
      if (document.hidden) return
      const cur = useNowPrefsStore.getState().matrixSlideIndex
      useNowPrefsStore.getState().setMatrixSlideIndex((cur + 1) % 3)
    }, 4500)
    return () => window.clearInterval(id)
  }, [active, hovered])

  const jumpToSlide = (slide: NowMetricSlide): void => {
    if (slide.id === 'today-plan') {
      openPlannerTarget({ kind: 'day', date: today })
    } else if (slide.id === 'backlog') {
      openPlannerTarget({ kind: 'commitments', date: today, scope: 'week' })
    } else {
      requestPage('quadrant')
    }
  }

  const step = (delta: number, e: React.MouseEvent): void => {
    e.stopPropagation()
    setSlideIndex((slideIndex + delta + slides.length) % slides.length)
  }

  const displayVal = current.count > 99 ? '99+' : current.count
  const compactHint =
    current.id === 'today-plan'
      ? '直达时间轴'
      : current.id === 'backlog'
        ? '去排程 →'
        : '去看看 →'

  return (
    <GlassMetrics
      tone={current.tone === 'warm' ? 'warm' : current.tone === 'mint' ? 'cyan' : 'accent'}
      className={`now-card now-metrics-card${compact ? ' now-card--compact' : ''}`}
      onClick={compact ? undefined : () => jumpToSlide(current)}
      ariaLabel={`${current.label} ${current.count} 项，${current.hint}`}
    >
      <div
        className="now-metrics-inner"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div className="now-card-head">
          <span className="now-card-eyebrow">
            <LayoutGrid size={13} aria-hidden="true" />
            {current.label}
          </span>
          {!compact && (
            <div className="now-metrics-nav">
              <button
                type="button"
                className="now-metrics-step"
                aria-label="上一项指标"
                onClick={(e) => step(-1, e)}
              >
                <ChevronLeft size={13} />
              </button>
              <button
                type="button"
                className="now-metrics-step"
                aria-label="下一项指标"
                onClick={(e) => step(1, e)}
              >
                <ChevronRight size={13} />
              </button>
              <ArrowUpRight size={14} className="now-metrics-jump" aria-hidden="true" />
            </div>
          )}
        </div>

        <div className="now-metrics-led-wrap">
          <MatrixDigits
            value={displayVal}
            minDigits={2}
            dotSize={compact ? 4 : 6}
            dotGap={compact ? 1.5 : 2.5}
            tone={current.tone}
            ariaLabel={`${current.label} ${current.count}`}
          />
        </div>

        <div className="now-metrics-foot">
          <span className="now-metrics-hint">{compact ? compactHint : current.hint}</span>
          <div className="now-metrics-dots" role="tablist" aria-label="指标切换">
            {slides.map((sl, idx) => (
              <button
                key={sl.id}
                type="button"
                role="tab"
                aria-selected={idx === slideIndex}
                aria-label={sl.label}
                className={`now-metrics-dot${idx === slideIndex ? ' is-active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  setSlideIndex(idx)
                }}
              />
            ))}
          </div>
        </div>

        {!compact && (
          <div className="now-metrics-quick-strip">
            {slides.map((sl, idx) => (
              <button
                key={sl.id}
                type="button"
                className={`now-metrics-chip${idx === slideIndex ? ' is-active' : ''}`}
                title={`${sl.label} ${sl.count}`}
                onClick={(e) => {
                  e.stopPropagation()
                  setSlideIndex(idx)
                  jumpToSlide(sl)
                }}
              >
                <span className="now-metrics-chip-label">{sl.shortLabel}</span>
                <b>{sl.count}</b>
              </button>
            ))}
          </div>
        )}
      </div>
    </GlassMetrics>
  )
})

export default NowMetricsCarousel
