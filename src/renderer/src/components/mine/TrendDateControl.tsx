import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { TrendPeriod } from '../../lib/moneyTrend'
import { ElasticTabs } from '../dawn/ElasticTabs'

const PERIOD_ITEMS = [
  { value: 'week' as const, label: '周' },
  { value: 'month' as const, label: '月' }
]

interface Props {
  period: TrendPeriod
  rangeLabel: string
  canGoBack: boolean
  canGoForward: boolean
  onStep: (direction: -1 | 1) => void
  onPeriodChange: (period: TrendPeriod) => void
}

export default function TrendDateControl({
  period,
  rangeLabel,
  canGoBack,
  canGoForward,
  onStep,
  onPeriodChange
}: Props): JSX.Element {
  const isWeek = period === 'week'
  return (
    <div className="money-trend-controls">
      <div className="money-trend-navigation" role="group" aria-label="账目日期范围">
        <button type="button" aria-label={isWeek ? '上一周' : '上个月'} disabled={!canGoBack} onClick={() => onStep(-1)}>
          <ChevronLeft size={16} />
        </button>
        <span className="money-trend-range">{rangeLabel}</span>
        <button type="button" aria-label={isWeek ? '下一周' : '下个月'} disabled={!canGoForward} onClick={() => onStep(1)}>
          <ChevronRight size={16} />
        </button>
      </div>
      <ElasticTabs
        className="money-period-tabs"
        size="sm"
        semantics="pressed"
        ariaLabel="趋势周期"
        value={period}
        onChange={onPeriodChange}
        items={PERIOD_ITEMS}
      />
    </div>
  )
}
