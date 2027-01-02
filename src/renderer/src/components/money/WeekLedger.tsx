import {
  AlertTriangle,
  ArrowRightCircle,
  CalendarRange,
  CheckCircle2,
  Clock,
  Coins,
  Flame,
  Moon,
  ShieldCheck,
  Sparkles
} from 'lucide-react'
import type { WeekSettlement } from '../../../../shared/types'
import './week-ledger.css'

interface Props {
  week: WeekSettlement
}

function clampPct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((numerator / denominator) * 100)))
}

function formatRange(start: string, end: string): string {
  // 同一年份时省略结束日期年份，使顶栏更紧凑
  return start.slice(0, 5) === end.slice(0, 5) ? `${start} ~ ${end.slice(5)}` : `${start} ~ ${end}`
}

/**
 * 复盘页「最近结算周」紧凑数据面板（spec §8）。
 *
 * 与三档滑动条并列，仅在 `money.enabled === true` 且存在周结算时渲染。
 * 所有数字直接读取已冻结的 `WeekSettlement` 快照（与 Word 导出 `weekSummaryLines` 同源），
 * 将旧版重复的 7–9 行纯文本（固定行 + 重复的 notes）收敛为单屏紧凑指标条、进度条与状态标签，
 * 控制整体高度不高于旧版。
 */
export default function WeekLedger({ week }: Props): JSX.Element {
  const totalTasks = week.doneCount + week.missCount
  const tcPct = week.weekTC > 0 ? Math.round((week.spentTC / week.weekTC) * 100) : 0
  const tcBar = clampPct(week.spentTC, week.weekTC)
  const donePct = totalTasks > 0 ? Math.round((week.doneCount / totalTasks) * 100) : 0
  const timePct = week.plannedMin > 0 ? Math.round((week.actualMin / week.plannedMin) * 100) : 0
  const timeBar = clampPct(week.actualMin, week.plannedMin)
  const isOver = week.weekOver > 0
  const isPenalized = week.penaltyTier > 0

  return (
    <section className="money-widget week-ledger" aria-label="最近结算周">
      <header className="week-ledger-head">
        <div className="week-ledger-title-group">
          <CalendarRange size={15} className="week-ledger-head-icon" aria-hidden="true" />
          <h2 className="week-ledger-title">最近结算周</h2>
          <span className="week-ledger-range">{formatRange(week.weekStart, week.weekEnd)}</span>
        </div>
        <span className={`week-ledger-status${isOver || isPenalized ? ' is-alert' : ' is-ok'}`}>
          {isOver || isPenalized ? (
            <>
              <AlertTriangle size={13} aria-hidden="true" />
              <span>
                {isOver ? `超支 ${week.weekOver} 币` : '已触发惩罚'}
                {isPenalized ? ` · ${week.penaltyTier} 档` : ''}
              </span>
            </>
          ) : (
            <>
              <ShieldCheck size={13} aria-hidden="true" />
              <span>未超支 · 下周满额</span>
            </>
          )}
        </span>
      </header>

      <div className="week-ledger-grid">
        <div className={`week-ledger-metric${isOver ? ' is-over' : ''}`}>
          <div className="week-ledger-metric-top">
            <span className="week-ledger-label">
              <Coins size={13} aria-hidden="true" />
              时币消耗
            </span>
            <span className="week-ledger-pct">{tcPct}%</span>
          </div>
          <div className="week-ledger-value">
            <strong>{week.spentTC}</strong>
            <span>/ {week.weekTC} 币</span>
          </div>
          <div className="week-ledger-track" aria-hidden="true">
            <div
              className="week-ledger-fill week-ledger-fill--tc"
              style={{ transform: `scaleX(${(tcBar / 100).toFixed(4)})` }}
            />
          </div>
        </div>

        <div className="week-ledger-metric">
          <div className="week-ledger-metric-top">
            <span className="week-ledger-label">
              <CheckCircle2 size={13} aria-hidden="true" />
              任务完成
            </span>
            <span className="week-ledger-pct">{totalTasks > 0 ? `${donePct}%` : '—'}</span>
          </div>
          <div className="week-ledger-value">
            <strong>{week.doneCount}</strong>
            <span>
              / {totalTasks} 件{week.missCount > 0 ? ` · 未做 ${week.missCount}` : ''}
            </span>
          </div>
          <div className="week-ledger-track" aria-hidden="true">
            <div
              className="week-ledger-fill week-ledger-fill--done"
              style={{ transform: `scaleX(${(donePct / 100).toFixed(4)})` }}
            />
          </div>
        </div>

        <div className="week-ledger-metric">
          <div className="week-ledger-metric-top">
            <span className="week-ledger-label">
              <Clock size={13} aria-hidden="true" />
              投入时长
            </span>
            <span className="week-ledger-pct">{week.plannedMin > 0 ? `${timePct}%` : '—'}</span>
          </div>
          <div className="week-ledger-value">
            <strong>{week.actualMin}</strong>
            <span>/ {week.plannedMin} 分</span>
          </div>
          <div className="week-ledger-track" aria-hidden="true">
            <div
              className="week-ledger-fill week-ledger-fill--time"
              style={{ transform: `scaleX(${(timeBar / 100).toFixed(4)})` }}
            />
          </div>
        </div>
      </div>

      <footer className="week-ledger-chips">
        <span className={`week-ledger-chip${week.unplannedCount > 0 ? ' is-accent' : ''}`}>
          <Sparkles size={12} aria-hidden="true" />
          {week.unplannedCount > 0
            ? `计划外 ${week.unplannedCount} 件 · ${week.unplannedMin} 分`
            : '无计划外事项'}
        </span>
        <span className={`week-ledger-chip${week.nightMin > 0 ? ' is-warn' : ''}`}>
          <Moon size={12} aria-hidden="true" />
          深夜 {week.nightMin} 分
        </span>
        <span className={`week-ledger-chip${week.overLimitDays > 0 ? ' is-warn' : ''}`}>
          <Flame size={12} aria-hidden="true" />
          超日限 {week.overLimitDays} 天
        </span>
        <span className={`week-ledger-chip week-ledger-chip--next${isPenalized ? ' is-warn' : ''}`}>
          <ArrowRightCircle size={12} aria-hidden="true" />
          下周 {week.nextWeekTC} 时币 / {week.nextWeekLT} 娱币
        </span>
      </footer>
    </section>
  )
}
