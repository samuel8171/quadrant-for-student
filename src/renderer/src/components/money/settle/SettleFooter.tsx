import type { MoneyConfig } from '../../../../../shared/types'
import { BudgetGauge } from '../../dawn/BudgetGauge'
import MoneyIcon from '../MoneyIcon'
import { signed } from './settleModel'

interface SettleFooterProps {
  config: MoneyConfig
  dayCost: number
  dayLimit: number
  dayDelta: number
  quotaPct: number
  overdraft: number
  carriedLatePhone: boolean
  freeUnplanned: boolean
  extraCount: number
  neededCount: number
  billedCount: number
  hasPlan: boolean
  total: number
  confirmNothing: boolean
  onRequestNothing: () => void
  onCancelNothing: () => void
  onConfirmNothing: () => void
  onCommit: () => void
}

export default function SettleFooter({
  config,
  dayCost,
  dayLimit,
  dayDelta,
  quotaPct,
  overdraft,
  carriedLatePhone,
  freeUnplanned,
  extraCount,
  neededCount,
  billedCount,
  hasPlan,
  total,
  confirmNothing,
  onRequestNothing,
  onCancelNothing,
  onConfirmNothing,
  onCommit
}: SettleFooterProps): JSX.Element {
  const gaugePercent =
    dayLimit > 0
      ? (dayCost / dayLimit) * 100
      : overdraft > 0 || dayCost > 0
        ? 105
        : quotaPct

  return (
    <footer className="settle-foot">
      <div className="settle-quota">
        <div className="settle-quota-gauge-row">
          <div className="settle-quota-gauge-copy">
            <div className="settle-quota-top">
              <span className="settle-quota-label">
                本日消耗 <MoneyIcon kind="tc" size={12} /> <b>{dayCost}</b> / 日上限 {dayLimit} 币
              </span>
              <span className="settle-quota-lt">
                娱币净变化 <MoneyIcon kind="lt" size={12} />{' '}
                <b className={dayDelta > 0 ? 'is-pos' : dayDelta < 0 ? 'is-neg' : ''}>
                  {signed(dayDelta)}
                </b>{' '}
                LT
              </span>
            </div>
            {(overdraft > 0 || carriedLatePhone) && (
              <div className="settle-quota-tags">
                {overdraft > 0 && (
                  <span className="settle-quota-warn">
                    将带入次日透支 {overdraft} 币
                  </span>
                )}
                {carriedLatePhone && (
                  <span className="settle-carry-tag">
                    含昨夜刷手机 +{config.latePhoneTC} 币 / {signed(-config.latePhoneLT)} LT
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="settle-quota-gauge-dial">
            <BudgetGauge
              size="compact"
              percent={gaugePercent}
              caption={overdraft > 0 ? '超上限' : '已消耗'}
              warningThreshold={85}
              showEndLabels={false}
              ariaLabel={`本日消耗 ${dayCost}，日上限 ${dayLimit} 币`}
            />
          </div>
        </div>
      </div>

      {freeUnplanned && extraCount > 0 && (
        <p className="settle-guard">
          请填写实际用时，或选择上方「申报休息日」完成本日结算。
        </p>
      )}

      {confirmNothing ? (
        <div className="settle-confirm-bar" role="alertdialog" aria-label="确认全未完成">
          <p className="settle-confirm-text">
            计划内 {neededCount} 条全记未完成，娱币 −{neededCount * config.missPenaltyLT}，深夜记为空。
          </p>
          <div className="settle-confirm-actions">
            <button
              type="button"
              className="settle-btn-ghost"
              onClick={onCancelNothing}
            >
              取消
            </button>
            <button
              type="button"
              className="settle-btn-danger"
              onClick={onConfirmNothing}
            >
              确认全未完成
            </button>
          </div>
        </div>
      ) : (
        <div className="settle-foot-actions">
          {neededCount > 0 && billedCount === 0 && (
            <button
              type="button"
              className="settle-nothing"
              onClick={onRequestNothing}
            >
              全未完成
            </button>
          )}
          {(hasPlan || extraCount > 0) && !freeUnplanned && (
            <button type="button" className="settle-commit" onClick={onCommit}>
              {total > 1 ? '结算并进入下一天 →' : '完成本日结算'}
            </button>
          )}
        </div>
      )}
    </footer>
  )
}
