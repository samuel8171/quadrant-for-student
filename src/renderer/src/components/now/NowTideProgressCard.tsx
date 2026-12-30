import { Waves } from 'lucide-react'
import { computeDayTideProgress } from '../../../../shared/nowDashboard'
import { GlassMetrics } from '../dawn/GlassMetrics'
import { TideProgress } from '../dawn/TideProgress'

export interface NowTideProgressCardProps {
  now: Date
  active?: boolean
  compact?: boolean
}

export function formatDayTideCopy(now: Date): {
  percent: number
  phaseLabel: string
  remainingLabel: string
} {
  const tide = computeDayTideProgress(now)
  if (tide.phase === 'before') {
    return {
      percent: 0,
      phaseLabel: '07:00 前未开始',
      remainingLabel: '当日活跃窗口 07:00–24:00'
    }
  }
  if (tide.phase === 'after') {
    return {
      percent: 100,
      phaseLabel: '今日已满格',
      remainingLabel: '07:00–24:00 已全部流逝'
    }
  }
  const remainMin = Math.max(0, Math.round(tide.totalMinutes - tide.minutesElapsed))
  const h = Math.floor(remainMin / 60)
  const m = remainMin % 60
  return {
    percent: tide.percent,
    phaseLabel: `已过 ${Math.floor(tide.minutesElapsed / 60)}h ${Math.floor(tide.minutesElapsed % 60)}m`,
    remainingLabel: h > 0 ? `距 24:00 还剩 ${h} 小时 ${m} 分` : `距 24:00 还剩 ${m} 分钟`
  }
}

export function NowTideProgressCard({
  now,
  active = true,
  compact = false
}: NowTideProgressCardProps): JSX.Element {
  const info = formatDayTideCopy(now)

  if (compact) {
    return (
      <GlassMetrics tone="accent" className="now-card now-card--compact now-tide-compact">
        <div className="now-card-head">
          <span className="now-card-eyebrow">
            <Waves size={13} aria-hidden="true" />
            当日进度
          </span>
          <span className="now-card-chip">07–24</span>
        </div>
        <div className="now-tide-compact-body">
          <TideProgress
            percent={info.percent}
            size={74}
            paused={!active}
            label={`${Math.round(info.percent)}%`}
            ariaLabel={`当日进度 ${Math.round(info.percent)}%`}
          />
        </div>
      </GlassMetrics>
    )
  }

  const clampedPct = Math.max(0, Math.min(100, info.percent))

  return (
    <GlassMetrics tone="accent" className="now-card now-tide-card">
      <div className="now-card-head">
        <span className="now-card-eyebrow">
          <Waves size={13} aria-hidden="true" />
          当日流逝进度
        </span>
        <span className="now-card-chip">07:00 – 24:00</span>
      </div>
      <div className="now-tide-body">
        <TideProgress
          percent={info.percent}
          size={94}
          paused={!active}
          label={`${Math.round(info.percent)}%`}
          subtitle="今日"
          ariaLabel={`当日进度 ${info.percent.toFixed(1)}%`}
        />
        <div className="now-tide-copy">
          <strong>{info.phaseLabel}</strong>
          <span>{info.remainingLabel}</span>
          <div className="now-tide-ruler" aria-hidden="true">
            <div className="now-tide-ruler-track">
              <div className="now-tide-ruler-fill" style={{ width: `${clampedPct.toFixed(2)}%` }} />
              <i className="now-tide-ruler-tick is-start" />
              <i className="now-tide-ruler-tick is-mid" />
              <i className="now-tide-ruler-tick is-end" />
              <span className="now-tide-ruler-pip" style={{ left: `${clampedPct.toFixed(2)}%` }} />
            </div>
            <div className="now-tide-scale">
              <span>07:00</span>
              <span>15:30</span>
              <span>24:00</span>
            </div>
          </div>
        </div>
      </div>
    </GlassMetrics>
  )
}

export default NowTideProgressCard
