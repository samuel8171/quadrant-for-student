import type { MoneyStats } from '../../../../shared/money'
import { BudgetGauge } from '../dawn/BudgetGauge'
import MoneyIcon from '../money/MoneyIcon'
import DashboardGlass from './DashboardGlass'
import { formatMoney, formatSignedMoney } from './formatMoney'

/**
 * Format gauge utilization percentage with honest small-value precision:
 * - 0% -> "0"
 * - 0 < pct < 10 -> up to 1 decimal place (e.g. 0.25/10 = 2.5% -> "2.5", 0.2/10 = 2% -> "2")
 * - >= 10 -> nearest integer (e.g. 25.4% -> "25")
 * Avoids the misleading jump where -0.25 LT (displayed as -0.2) out of 10 LT rounded 2.5% up to 3%.
 */
export function formatBalanceGaugePercent(percent: number): string {
  if (!Number.isFinite(percent) || percent <= 0) return '0'
  if (percent < 10) {
    const rounded = Math.round(percent * 10) / 10
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
  }
  return String(Math.round(percent))
}

export default function BalanceWidget({ stats }: { stats: MoneyStats }): JSX.Element {
  const overBudget = stats.spentTC > stats.weekTC
  const timeDetail = overBudget
    ? `超出 ${formatMoney(stats.spentTC - stats.weekTC)}`
    : `已用 ${formatMoney(stats.spentTC)} / ${formatMoney(stats.weekTC)}`

  const tcPercent =
    stats.weekTC > 0
      ? Math.max(0, (stats.spentTC / stats.weekTC) * 100)
      : stats.spentTC > 0
        ? 105
        : 0

  const ltUsed = Math.max(0, stats.weekLT - stats.remainingLT)
  const ltPercent =
    stats.weekLT > 0
      ? Math.max(0, (ltUsed / stats.weekLT) * 100)
      : stats.remainingLT < 0
        ? 105
        : 0

  const tcDisplayPct = formatBalanceGaugePercent(tcPercent)
  const ltDisplayPct = formatBalanceGaugePercent(ltPercent)
  const tcCaption = overBudget ? '已超支' : '已消耗'
  const ltCaption =
    stats.remainingLT < 0 ? '已透支' : stats.spentLT > 0 ? '未消耗' : '已消耗'

  return (
    <>
      <section className="money-widget money-metric money-metric--gauge">
        <DashboardGlass />
        <div className="money-metric-top">
          <h3 className="money-metric-heading">
            <span className="money-metric-badge" aria-hidden="true">
              <MoneyIcon kind="tc" size={15} />
            </span>
            时币余额
          </h3>
        </div>
        <div className="money-metric-body">
          <div className="money-metric-copy">
            <div className={`money-metric-value${overBudget ? ' is-negative' : ''}`}>
              <strong>{formatMoney(stats.remainingTC)}</strong>
            </div>
            <p title={timeDetail}>{timeDetail}</p>
          </div>
          <div className="money-metric-gauge">
            <BudgetGauge
              size="compact"
              percent={tcPercent}
              valueLabel={tcDisplayPct}
              caption={tcCaption}
              warningThreshold={85}
              showEndLabels={false}
              ariaLabel={`时币预算${tcCaption} ${tcDisplayPct}%（${timeDetail}）`}
            />
          </div>
        </div>
      </section>

      <section className="money-widget money-metric money-metric--gauge">
        <DashboardGlass />
        <div className="money-metric-top">
          <h3 className="money-metric-heading">
            <span className="money-metric-badge" aria-hidden="true">
              <MoneyIcon kind="lt" size={15} />
            </span>
            娱币余额
          </h3>
        </div>
        <div className="money-metric-body">
          <div className="money-metric-copy">
            <div className={`money-metric-value${stats.remainingLT < 0 ? ' is-negative' : ''}`}>
              <strong>{formatMoney(stats.remainingLT)}</strong>
            </div>
            <p title={`本周额度 ${formatMoney(stats.weekLT)}，净变化 ${formatSignedMoney(stats.spentLT)}`}>
              {`净变化 ${formatSignedMoney(stats.spentLT)}`}
            </p>
          </div>
          <div className="money-metric-gauge">
            <BudgetGauge
              size="compact"
              percent={ltPercent}
              valueLabel={ltDisplayPct}
              caption={ltCaption}
              warningThreshold={85}
              showEndLabels={false}
              ariaLabel={`娱币周额度 ${formatMoney(stats.weekLT)}，${ltCaption} ${ltDisplayPct}%`}
            />
          </div>
        </div>
      </section>
    </>
  )
}
