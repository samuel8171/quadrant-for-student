import type { LedgerDay, MoneyConfig } from '../../../../../shared/types'
import MoneyIcon from '../MoneyIcon'
import {
  DEFAULT_NIGHT_ANSWER,
  NIGHT_END_OPTIONS,
  nightQuestion,
  signed,
  type NightAnswer
} from './settleModel'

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
          <div className="settle-segmented" role="radiogroup" aria-label="昨天 24:00 后有没有刷手机">
            <button
              type="button"
              role="radio"
              aria-checked={!latePhone}
              className={`settle-seg-btn${!latePhone ? ' is-active' : ''}`}
              onClick={() => onChangeLatePhone(false)}
            >
              没有
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={latePhone}
              className={`settle-seg-btn${latePhone ? ' is-active is-warn' : ''}`}
              onClick={() => onChangeLatePhone(true)}
            >
              有
            </button>
          </div>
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
              <div className="settle-segmented" role="radiogroup" aria-label={nightQuestion(date, night.date)}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!answer.worked}
                  className={`settle-seg-btn${!answer.worked ? ' is-active' : ''}`}
                  onClick={() => onPatchNightAnswer(night.date, { worked: false })}
                >
                  没有
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={answer.worked}
                  className={`settle-seg-btn${answer.worked ? ' is-active' : ''}`}
                  onClick={() => onPatchNightAnswer(night.date, { worked: true })}
                >
                  有
                </button>
              </div>
            </div>
            {answer.worked && (
              <div className="settle-night-time">
                <span className="settle-unit">持续到</span>
                <select
                  value={answer.endMin}
                  aria-label={`${night.date} 深夜做事结束时间`}
                  onChange={(e) =>
                    onPatchNightAnswer(night.date, { endMin: Number(e.target.value) })
                  }
                >
                  {NIGHT_END_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {String(Math.floor(m / 60)).padStart(2, '0')}:
                      {String(m % 60).padStart(2, '0')}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
