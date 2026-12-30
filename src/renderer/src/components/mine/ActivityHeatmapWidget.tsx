import { useMemo, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { buildContributionMapDays, type ContributionDayCell } from '../../../../shared/nowDashboard'
import { useAppStore } from '../../state/appStore'
import { ContributionMap } from '../dawn/ContributionMap'
import WidgetShell from './WidgetShell'

interface Props {
  today: string
}

export default function ActivityHeatmapWidget({ today }: Props): JSX.Element {
  const weekEvents = useAppStore((s) => s.data.weekEvents)
  const commitments = useAppStore((s) => s.data.commitments)
  const money = useAppStore((s) => s.data.money)
  const notes = useAppStore((s) => s.data.notes)
  const nowDashboard = useAppStore((s) => s.data.nowDashboard)
  const openPlannerTarget = useAppStore((s) => s.openPlannerTarget)
  const [selectedDay, setSelectedDay] = useState<ContributionDayCell | null>(null)

  const days = useMemo(
    () =>
      buildContributionMapDays(
        { weekEvents, commitments, money, notes, nowDashboard },
        today,
        140
      ),
    [weekEvents, commitments, money, notes, nowDashboard, today]
  )

  const summary = useMemo(() => {
    let activeDays = 0
    let totalCount = 0
    for (const cell of days) {
      if (cell.count > 0) activeDays += 1
      totalCount += cell.count
    }
    return { activeDays, totalCount }
  }, [days])

  return (
    <WidgetShell
      title="活动热力图"
      subtitle={`最近 20 周 · 活跃 ${summary.activeDays} 天`}
      className="money-widget--heatmap"
      action={
        selectedDay && (
          <button
            type="button"
            className="mine-heatmap-jump"
            onClick={() => openPlannerTarget({ kind: 'day', date: selectedDay.date })}
          >
            <CalendarDays size={13} aria-hidden="true" />
            <span>查看 {selectedDay.date.slice(5)} 日程</span>
          </button>
        )
      }
    >
      <ContributionMap
        days={days}
        title={`${summary.totalCount.toLocaleString('zh-CN')} 项活动`}
        subtitle="汇总排程、完成、随记与番茄专注"
        unitLabel="项活动"
        onSelectDay={(day) => {
          const matched = days.find((item) => item.date === day.date) ?? null
          setSelectedDay(matched)
        }}
      />
    </WidgetShell>
  )
}
