import { useMemo, useState } from 'react'
import {
  contrastInkForHex,
  findCategoryForWeekItem,
  resolveCategories,
  type CategoryIconId,
  type EventCategory
} from '../../../../shared/categories'
import type { WeekEvent } from '../../../../shared/types'
import { useAppStore } from '../../state/appStore'
import CategoryIcon from '../CategoryIcon'
import { ElasticTabs } from '../dawn/ElasticTabs'
import { SpendingDonut, type SpendingDonutSegment } from '../dawn/SpendingDonut'
import WidgetShell from './WidgetShell'

export interface CategoryTimeSlice {
  id: string
  name: string
  color: string
  icon: CategoryIconId
  minutes: number
  percent: number
}

export type CategoryDonutScope = 'week' | 'all'

const UNCATEGORIZED_ID = '__uncategorized__'
const UNCATEGORIZED_COLOR = '#8E96A4'
const UNCATEGORIZED_ICON: CategoryIconId = 'flag'

/** Format minutes into concise duration copy (e.g. "45m", "2h", "2.5h"). */
export function formatCategoryDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  if (safe < 60) return `${safe}m`
  const hours = safe / 60
  const rounded = Math.round(hours * 10) / 10
  return Number.isInteger(rounded) ? `${rounded}h` : `${rounded.toFixed(1)}h`
}

/**
 * Pure aggregation of scheduled WeekEvent durations grouped by resolved EventCategory.
 * Supports both explicit `categoryId` and legacy 8-color fallback via `findCategoryForWeekItem`.
 */
export function computeCategoryTimeDistribution(
  weekEvents: readonly WeekEvent[],
  storedCategories: readonly EventCategory[] | undefined,
  range?: { start: string; end: string }
): { slices: CategoryTimeSlice[]; totalMinutes: number } {
  const categories = resolveCategories(storedCategories)
  const totals = new Map<string, { name: string; color: string; icon: CategoryIconId; minutes: number }>()
  let totalMinutes = 0

  for (const ev of weekEvents) {
    if (range && (ev.date < range.start || ev.date > range.end)) continue
    const duration = Math.max(0, ev.endMin - ev.startMin)
    if (duration <= 0) continue

    const cat = findCategoryForWeekItem(categories, ev)
    const id = cat?.id ?? UNCATEGORIZED_ID
    const existing = totals.get(id)
    if (existing) {
      existing.minutes += duration
    } else {
      totals.set(id, {
        name: cat?.name ?? '未分类',
        color: cat?.color ?? UNCATEGORIZED_COLOR,
        icon: cat?.icon ?? UNCATEGORIZED_ICON,
        minutes: duration
      })
    }
    totalMinutes += duration
  }

  if (totalMinutes <= 0) {
    return { slices: [], totalMinutes: 0 }
  }

  const slices: CategoryTimeSlice[] = Array.from(totals.entries())
    .map(([id, entry]) => ({
      id,
      name: entry.name,
      color: entry.color,
      icon: entry.icon,
      minutes: entry.minutes,
      percent: (entry.minutes / totalMinutes) * 100
    }))
    .sort((a, b) => b.minutes - a.minutes)

  return { slices, totalMinutes }
}

interface Props {
  weekStart: string
  weekEnd: string
}

export default function CategoryTimeDonutWidget({ weekStart, weekEnd }: Props): JSX.Element {
  const weekEvents = useAppStore((s) => s.data.weekEvents)
  const storedCategories = useAppStore((s) => s.data.categories)
  const [scope, setScope] = useState<CategoryDonutScope>('week')

  const { slices, totalMinutes } = useMemo(
    () =>
      computeCategoryTimeDistribution(
        weekEvents,
        storedCategories,
        scope === 'week' ? { start: weekStart, end: weekEnd } : undefined
      ),
    [weekEvents, storedCategories, scope, weekStart, weekEnd]
  )

  const segments = useMemo<SpendingDonutSegment[]>(
    () =>
      slices.map((s) => ({
        id: s.id,
        label: s.name,
        percent: s.percent,
        valueText: formatCategoryDuration(s.minutes),
        color: s.color,
        iconInk: contrastInkForHex(s.color),
        icon: <CategoryIcon icon={s.icon} size={13} />
      })),
    [slices]
  )

  const action = (
    <div className="mine-donut-head-right">
      {totalMinutes > 0 && (
        <span className="money-widget-subtitle mine-donut-total">
          共 {formatCategoryDuration(totalMinutes)}
        </span>
      )}
      <ElasticTabs
        className="mine-donut-scope-tabs"
        size="sm"
        semantics="pressed"
        ariaLabel="统计范围"
        value={scope}
        onChange={setScope}
        items={[
          { value: 'week' as const, label: '本周' },
          { value: 'all' as const, label: '全部' }
        ]}
      />
    </div>
  )

  return (
    <WidgetShell
      title="事件分类时间占比"
      className="money-widget--category-donut"
      action={action}
    >
      <SpendingDonut
        segments={segments}
        ariaLabel="事件分类时间占比图"
        emptyText={scope === 'week' ? '本周暂无已排程事件，可切换查看全部记录' : '暂无已排程事件'}
      />
    </WidgetShell>
  )
}
