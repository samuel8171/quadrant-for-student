import { useMemo } from 'react'
import type { LedgerDay, MoneyConfig } from '../../../../../shared/types'
import { ElasticTabs } from '../../dawn/ElasticTabs'
import { TimeWheelPicker, type WheelColumnOption } from '../../dawn/WheelPicker'
import MoneyIcon from '../MoneyIcon'
import {
  DEFAULT_NIGHT_ANSWER,
  NIGHT_END_OPTIONS,
  nightQuestion,
  signed,
  type NightAnswer
} from './settleModel'

const LATE_PHONE_ITEMS = [
  { value: 'no' as const, label: '没有' },
  { value: 'yes' as const, label: '有', className: 'is-warn' }
]

const NIGHT_WORKED_ITEMS = [
  { value: 'no' as const, label: '没有' },
  { value: 'yes' as const, label: '有' }
]

interface NightCheckSectionProps {
  date: string
  config: MoneyConfig
  latePhone: boolean
  openNights: LedgerDay[]
  nightAnswers: Record<string, NightAnswer>
  showNightHelp: boolean
  onToggleHelp: () => void
  onChangeLatePhone: (value: boolean) => void
  onPatchNightAnswer: (openDate: string, patch: Partial<NightAnswer>) => void
}

export default function NightCheckSection({
  date,
  config,
  latePhone,
  openNights,
  nightAnswers,
  showNightHelp,
  onToggleHelp,
  onChangeLatePhone,
  onPatchNightAnswer
}: NightCheckSectionProps): JSX.Element {
  const nightEndOptions = useMemo<WheelColumnOption[]>(
    () =>
      NIGHT_END_OPTIONS.map((m) => ({
        value: String(m),
        label: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
      })),
    []
  )

  return (
    <div className="settle-section settle-night-card">
      <div className="settle-section-head">
        <h3 className="settle-section-title">
          昨夜核对
          {openNights.length > 1 ? `（含 ${openNights.length} 个未收尾深夜）` : ''}
        </h3>
        <button
          type="button"
          className={`settle-help-btn${showNightHelp ? ' is-active' : ''}`}
          aria-expanded={showNightHelp}
          aria-label="查看刷手机与深夜做事的区别"
          title="刷手机与深夜做事的区别"
          onClick={onToggleHelp}
        >
          ?
        </button>
      </div>

      {showNightHelp && (
        <div className="settle-help-popover">
          <p>
            <strong>刷手机</strong>（24:00 后）：定额扣<strong>次日</strong>的时币与娱币。
          </p>
          <p>
            <strong>深夜做事</strong>（23:30 后）：按实际时长 × 深夜倍率计入<strong>当天</strong>时币，两者互不替代。
          </p>
        </div>
      )}

      <div className="settle-night-item">
        <div className="settle-night-row">
          <div className="settle-night-label">
            <span>昨天 24:00 后刷手机</span>
            <span className="settle-night-tag">定额扣次日</span>
          </div>
          <ElasticTabs
            className="settle-segmented-tabs"
            size="sm"
            semantics="radio"
            ariaLabel="昨天 24:00 后有没有刷手机"
            value={latePhone ? 'yes' : 'no'}
            onChange={(val) => onChangeLatePhone(val === 'yes')}
            items={LATE_PHONE_ITEMS}
          />
        </div>
        {latePhone && (
          <div className="settle-night-penalty">
            次日加扣 <MoneyIcon kind="tc" size={12} /> <b>{config.latePhoneTC}</b> 币 ·{' '}
            <MoneyIcon kind="lt" size={12} /> <b>{signed(-config.latePhoneLT)}</b> LT
          </div>
        )}
      </div>

      {openNights.map((night) => {
        const answer = nightAnswers[night.date] ?? DEFAULT_NIGHT_ANSWER
        return (
          <div key={night.date} className="settle-night-item settle-night-item--split">
            <div className="settle-night-row">
              <div className="settle-night-label">
                {openNights.length > 1 && (
                  <b className="settle-backfill-date">{night.date}</b>
                )}
                <span>{nightQuestion(date, night.date)}</span>
                <span className="settle-night-tag">按时长计费</span>
              </div>
              <ElasticTabs
                className="settle-segmented-tabs"
                size="sm"
                semantics="radio"
                ariaLabel={nightQuestion(date, night.date)}
                value={answer.worked ? 'yes' : 'no'}
                onChange={(val) => onPatchNightAnswer(night.date, { worked: val === 'yes' })}
                items={NIGHT_WORKED_ITEMS}
              />
            </div>
            {answer.worked && (
              <div className="settle-night-time">
                <span className="settle-unit">持续到</span>
                <TimeWheelPicker
                  value={String(answer.endMin)}
                  discreteOptions={nightEndOptions}
                  triggerClassName="settle-night-time-trigger"
                  ariaLabel={`${night.date} 深夜做事结束时间`}
                  onChange={(val) =>
                    onPatchNightAnswer(night.date, { endMin: Number(val) })
                  }
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
