import type { DayPlanBudget } from '../../../../shared/money'
import { formatMoney } from '../mine/formatMoney'
import MoneyIcon from './MoneyIcon'
import './day-money-hud.css'

interface Props {
  budget: DayPlanBudget
}

/**
 * 日视图右上角游戏风金钱数额状态条（方案 A：整周统筹视角）。
 *
 * 展示三项核心资源：
 * - 时币周额度：`weekBaseTC - weekPlannedTC`（红字强调本周全部未结算计划事件叠加扣除）
 * - 时币日额度：`dayBaseTC - dayPlannedTC`（已日结时展示真实结算消耗与「已结」徽标）
 * - 娱币额度：`remainingLT`
 */
export default function DayMoneyHud({ budget }: Props): JSX.Element {
  const weekAfter = budget.weekBaseTC - budget.weekPlannedTC
  const dayDeduct = budget.daySettled ? budget.daySettledSpentTC : budget.dayPlannedTC
  const dayAfter = budget.dayBaseTC - dayDeduct
  const ltNegative = budget.remainingLT < 0

  const weekTitle =
    budget.weekPlannedTC > 0
      ? `本周时币基数 ${formatMoney(budget.weekBaseTC)}，本周计划叠加预计扣除 ${formatMoney(budget.weekPlannedTC)}，预计结余 ${formatMoney(weekAfter)}`
      : `本周剩余时币 ${formatMoney(budget.weekBaseTC)}`

  const dayTitle = budget.daySettled
    ? `当日额度 ${formatMoney(budget.dayBaseTC)}，已结算消耗 ${formatMoney(budget.daySettledSpentTC)}`
    : budget.dayPlannedTC > 0
      ? `当日额度 ${formatMoney(budget.dayBaseTC)}，当日计划叠加预计扣除 ${formatMoney(budget.dayPlannedTC)}，预计结余 ${formatMoney(dayAfter)}`
      : `当日可用时币额度 ${formatMoney(budget.dayBaseTC)}`

  const ltTitle = `本周剩余娱币 ${formatMoney(budget.remainingLT)}`

  return (
    <div className="day-money-hud" data-tutorial-id="day-money-hud" role="region" aria-label="金钱额度状态">
      <div
        className={`day-hud-slot day-hud-slot--tc${budget.weekOver ? ' is-over' : ''}`}
        title={weekTitle}
        aria-label={weekTitle}
      >
        <span className="day-hud-badge day-hud-badge--tc" aria-hidden="true">
          <MoneyIcon kind="tc" size={13} />
        </span>
        <span className="day-hud-label">周</span>
        <span className="day-hud-val">
          <span className="day-hud-base">{formatMoney(budget.weekBaseTC)}</span>
          {budget.weekPlannedTC > 0 && (
            <span className="day-hud-deduct">{` - ${formatMoney(budget.weekPlannedTC)}`}</span>
          )}
        </span>
      </div>

      <span className="day-hud-sep" aria-hidden="true" />

      <div
        className={`day-hud-slot day-hud-slot--tc${budget.dayOver ? ' is-over' : ''}`}
        title={dayTitle}
        aria-label={dayTitle}
      >
        <span className="day-hud-badge day-hud-badge--tc" aria-hidden="true">
          <MoneyIcon kind="tc" size={13} />
        </span>
        <span className="day-hud-label">日</span>
        <span className="day-hud-val">
          <span className="day-hud-base">{formatMoney(budget.dayBaseTC)}</span>
          {dayDeduct > 0 && (
            <span className={`day-hud-deduct${budget.daySettled ? ' is-settled' : ''}`}>
              {` - ${formatMoney(dayDeduct)}`}
            </span>
          )}
        </span>
        {budget.daySettled && <span className="day-hud-tag">已结</span>}
      </div>

      <span className="day-hud-sep" aria-hidden="true" />

      <div
        className={`day-hud-slot day-hud-slot--lt${ltNegative ? ' is-over' : ''}`}
        title={ltTitle}
        aria-label={ltTitle}
      >
        <span className="day-hud-badge day-hud-badge--lt" aria-hidden="true">
          <MoneyIcon kind="lt" size={13} />
        </span>
        <span className="day-hud-label">娱</span>
        <span className="day-hud-val">
          <span className={`day-hud-base${ltNegative ? ' is-negative' : ''}`}>
            {formatMoney(budget.remainingLT)}
          </span>
        </span>
      </div>
    </div>
  )
}
