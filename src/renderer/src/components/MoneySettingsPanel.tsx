import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, Clock, Coffee, Moon, RotateCcw, TrendingDown, X } from 'lucide-react'
import { addDays, dateKey, mondayOf, parseDateKey } from '../../../shared/dateKey'
import { DEFAULT_MONEY_CONFIG, type MoneyQuotaPatch } from '../../../shared/money'
import { useAppStore } from '../state/appStore'
import { formatMoney } from './mine/formatMoney'
import MoneyIcon from './money/MoneyIcon'

const QUOTA_LIMITS = {
  weeklyTC: { label: '时币周额度', min: 50, max: 5000, step: 10, unit: '时币 / 周' },
  dailyCapTC: { label: '时币日额度', min: 10, max: 1000, step: 5, unit: '时币 / 日' },
  weeklyLT: { label: '娱币周额度', min: 0, max: 200, step: 1, unit: '娱币 / 周' }
} as const

type QuotaKey = keyof typeof QUOTA_LIMITS

function formatMonthDay(key: string): string {
  const date = parseDateKey(key)
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

function formatNightWindow(startMin: number, endMin: number): string {
  const fmt = (m: number): string => {
    const h = Math.floor((m % 1440) / 60)
    const min = m % 60
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
  }
  return `${fmt(startMin)}–${fmt(endMin)}`
}

export default function MoneySettingsPanel(): JSX.Element {
  const money = useAppStore((s) => s.data.money)
  const setMoneyEnabled = useAppStore((s) => s.setMoneyEnabled)
  const updateMoneyQuotas = useAppStore((s) => s.updateMoneyQuotas)
  const clearPendingMoneyConfig = useAppStore((s) => s.clearPendingMoneyConfig)
  const applyPendingMoney = useAppStore((s) => s.applyPendingMoney)

  const todayKey = dateKey(new Date())
  const enabled = money?.enabled === true
  const config = money?.config ?? DEFAULT_MONEY_CONFIG
  const pending = money?.pendingConfig && todayKey < money.pendingConfig.effectiveWeekStart
    ? money.pendingConfig
    : undefined

  useEffect(() => {
    if (enabled && money?.pendingConfig && todayKey >= money.pendingConfig.effectiveWeekStart) {
      applyPendingMoney()
    }
  }, [applyPendingMoney, enabled, money?.pendingConfig, todayKey])

  const [draft, setDraft] = useState<{ weeklyTC: string; dailyCapTC: string; weeklyLT: string }>(() => ({
    weeklyTC: String(config.weeklyTC),
    dailyCapTC: String(config.dailyCapTC),
    weeklyLT: String(config.weeklyLT)
  }))
  const [confirmPatch, setConfirmPatch] = useState<MoneyQuotaPatch | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  useEffect(() => {
    setDraft({
      weeklyTC: String(config.weeklyTC),
      dailyCapTC: String(config.dailyCapTC),
      weeklyLT: String(config.weeklyLT)
    })
  }, [config.weeklyTC, config.dailyCapTC, config.weeklyLT])

  useEffect(() => {
    if (!confirmPatch) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setConfirmPatch(null)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [confirmPatch])

  const parsed = useMemo(() => {
    const values: Partial<MoneyQuotaPatch> = {}
    let error = ''
    for (const key of ['weeklyTC', 'dailyCapTC', 'weeklyLT'] as const) {
      const rule = QUOTA_LIMITS[key]
      const raw = draft[key].trim()
      const num = Number(raw)
      if (!raw || !Number.isFinite(num) || (key !== 'weeklyLT' && !Number.isInteger(num))) {
        error = `${rule.label}需填写有效数字`
        break
      }
      if (num < rule.min || num > rule.max) {
        error = `${rule.label}范围需在 ${rule.min}–${rule.max} 之间`
        break
      }
      values[key] = key === 'weeklyLT' ? Math.round(num * 10) / 10 : Math.round(num)
    }
    return {
      error,
      patch: error ? null : (values as MoneyQuotaPatch)
    }
  }, [draft])

  const hasChanges = Boolean(
    parsed.patch &&
      (parsed.patch.weeklyTC !== config.weeklyTC ||
        parsed.patch.dailyCapTC !== config.dailyCapTC ||
        parsed.patch.weeklyLT !== config.weeklyLT)
  )

  const isDefault =
    Number(draft.weeklyTC) === DEFAULT_MONEY_CONFIG.weeklyTC &&
    Number(draft.dailyCapTC) === DEFAULT_MONEY_CONFIG.dailyCapTC &&
    Number(draft.weeklyLT) === DEFAULT_MONEY_CONFIG.weeklyLT

  const nextMondayKey = dateKey(addDays(mondayOf(parseDateKey(todayKey)), 7))

  const showFeedback = (msg: string): void => {
    setFeedback(msg)
    window.setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 2400)
  }

  const commitQuota = (mode: 'immediate' | 'next-week'): void => {
    if (!enabled || !confirmPatch) return
    updateMoneyQuotas(confirmPatch, mode)
    setConfirmPatch(null)
    showFeedback(mode === 'immediate' ? '新额度已立即生效' : `已预约于 ${formatMonthDay(nextMondayKey)}（下周一）生效`)
  }

  const quadrantCards = [
    { key: 'q1', label: '重要且紧急', mult: config.quadrantMultiplier.q1, note: '攻坚高价值', color: '#E07A3D' },
    { key: 'q2', label: '重要不紧急', mult: config.quadrantMultiplier.q2, note: '标准基准', color: '#E5B454' },
    { key: 'q3', label: '紧急不重要', mult: config.quadrantMultiplier.q3, note: '救火溢价', color: '#58B6B4' },
    { key: 'q4', label: '不重要不紧急', mult: config.quadrantMultiplier.q4, note: '轻耗·主罚娱币', color: '#8A7FD1' }
  ] as const

  const changeLines = useMemo(() => {
    if (!confirmPatch) return []
    const rows: { label: string; before: number; after: number }[] = []
    if (confirmPatch.weeklyTC !== config.weeklyTC) {
      rows.push({ label: '时币周额度', before: config.weeklyTC, after: confirmPatch.weeklyTC })
    }
    if (confirmPatch.dailyCapTC !== config.dailyCapTC) {
      rows.push({ label: '时币日额度', before: config.dailyCapTC, after: confirmPatch.dailyCapTC })
    }
    if (confirmPatch.weeklyLT !== config.weeklyLT) {
      rows.push({ label: '娱币周额度', before: config.weeklyLT, after: confirmPatch.weeklyLT })
    }
    return rows
  }, [confirmPatch, config.dailyCapTC, config.weeklyLT, config.weeklyTC])

  return (
    <div className="money-settings">
      {/* 1. 开关 */}
      <div className="settings-list">
        <div className="money-settings-toggle-row">
          <div className="money-settings-toggle-copy">
            <strong>启用金钱系统</strong>
            <small>即时生效，关闭后隐藏入口并保留全部账本</small>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="金钱系统"
            className={`mine-switch${enabled ? ' on' : ''}`}
            onClick={() => setMoneyEnabled(!enabled)}
          >
            <span className="mine-switch-knob" />
          </button>
        </div>
      </div>

      {/* 2. 系统简介与双币速览 */}
      <section className="money-intro-card" aria-label="双币体系简介">
        <p className="money-intro-tagline">把时间当作预算花，用克制换取无负担的自由。</p>
        <div className="money-coin-grid">
          <div className="money-coin-tile money-coin-tile--tc">
            <span className="money-coin-icon"><MoneyIcon kind="tc" size={18} /></span>
            <div>
              <strong>时币 · 时间预算</strong>
              <p>按日、按周定额发放。排程与行动都会消耗时币，帮你把精力投在刀刃上。</p>
            </div>
          </div>
          <div className="money-coin-tile money-coin-tile--lt">
            <span className="money-coin-icon"><MoneyIcon kind="lt" size={18} /></span>
            <div>
              <strong>娱币 · 娱乐通行证</strong>
              <p>高效完成任务赚取；拖延超时、未完成或刷视频打游戏将消耗娱币。</p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. 事件扣除规则可视化面板 */}
      <h4>事件扣除规则</h4>
      <section className="money-rules-panel" aria-label="事件扣除规则">
        <div className="money-formula-bar">
          <span className="money-formula-base">
            <MoneyIcon kind="tc" size={15} />
            <strong>1 小时 = {formatMoney(config.tcPerHour)} 时币</strong>
          </span>
          <span className="money-formula-eq">时长 × 象限倍率 × 深夜倍率</span>
        </div>

        <div className="money-quad-grid">
          {quadrantCards.map((item) => (
            <div
              key={item.key}
              className="money-quad-card"
              style={{ '--mq-color': item.color } as React.CSSProperties}
            >
              <div className="money-quad-top">
                <span className="money-quad-dot" aria-hidden="true" />
                <span className="money-quad-name">{item.label}</span>
              </div>
              <div className="money-quad-bottom">
                <strong className="money-mult-badge">×{item.mult.toFixed(1)}</strong>
                <small>{item.note}</small>
              </div>
            </div>
          ))}
        </div>

        <div className="money-extra-grid">
          <div className="money-extra-card">
            <Moon size={16} className="money-extra-icon money-extra-icon--night" aria-hidden="true" />
            <div className="money-extra-copy">
              <span>深夜 {formatNightWindow(config.nightStartMin, config.nightEndMin)}</span>
              <small>仅落入时段叠乘</small>
            </div>
            <strong className="money-extra-val">×{config.nightMultiplier}</strong>
          </div>

          <div className="money-extra-card">
            <Coffee size={16} className="money-extra-icon money-extra-icon--rest" aria-hidden="true" />
            <div className="money-extra-copy">
              <span>申报休息日</span>
              <small>按日上限固定扣</small>
            </div>
            <strong className="money-extra-val">×{config.restDayFactor}</strong>
          </div>

          <div className="money-extra-card">
            <Clock size={16} className="money-extra-icon money-extra-icon--expire" aria-hidden="true" />
            <div className="money-extra-copy">
              <span>超 7 天未日结</span>
              <small>逾期视为放弃</small>
            </div>
            <strong className="money-extra-val">满额扣</strong>
          </div>

          <div className="money-extra-card">
            <TrendingDown size={16} className="money-extra-icon money-extra-icon--tier" aria-hidden="true" />
            <div className="money-extra-copy">
              <span>周超支降档</span>
              <small>超 0 / 10 / 30%</small>
            </div>
            <strong className="money-extra-val">85/70/50%</strong>
          </div>
        </div>
      </section>

      {/* 4. 额度设置 */}
      <h4>周期与日额度</h4>
      {!enabled && <p className="money-quota-disabled-tip">开启金钱系统后可调整以下额度。</p>}
      {enabled && pending && (
        <div className="money-pending-banner" role="status">
          <CalendarClock size={15} aria-hidden="true" />
          <span>
            将于 {formatMonthDay(pending.effectiveWeekStart)}（下周一）生效：周时币 {formatMoney(pending.weeklyTC)} · 日时币 {formatMoney(pending.dailyCapTC)} · 周娱币 {formatMoney(pending.weeklyLT)}
          </span>
          <button
            type="button"
            className="money-pending-cancel"
            onClick={() => {
              clearPendingMoneyConfig()
              showFeedback('已撤销下周一额度预约')
            }}
          >
            撤销
          </button>
        </div>
      )}

      <div className={`settings-list money-quota-list${enabled ? '' : ' is-disabled'}`}>
        {(['weeklyTC', 'dailyCapTC', 'weeklyLT'] as QuotaKey[]).map((key) => {
          const rule = QUOTA_LIMITS[key]
          return (
            <div key={key} className="money-quota-row">
              <div className="money-quota-label">
                <MoneyIcon kind={key === 'weeklyLT' ? 'lt' : 'tc'} size={15} />
                <div>
                  <strong>{rule.label}</strong>
                  <small>{rule.unit}</small>
                </div>
              </div>
              <input
                type="number"
                className="money-quota-input"
                aria-label={rule.label}
                min={rule.min}
                max={rule.max}
                step={rule.step}
                disabled={!enabled}
                value={draft[key]}
                onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
              />
            </div>
          )
        })}
      </div>

      {enabled && parsed.error && <p role="alert" className="money-quota-error">{parsed.error}</p>}
      {feedback && <p role="status" className="money-quota-feedback">{feedback}</p>}

      <div className="money-quota-actions">
        <button
          type="button"
          className="settings-reset money-quota-reset"
          disabled={!enabled || isDefault}
          onClick={() =>
            setDraft({
              weeklyTC: String(DEFAULT_MONEY_CONFIG.weeklyTC),
              dailyCapTC: String(DEFAULT_MONEY_CONFIG.dailyCapTC),
              weeklyLT: String(DEFAULT_MONEY_CONFIG.weeklyLT)
            })
          }
        >
          <RotateCcw size={14} aria-hidden="true" />
          恢复默认
        </button>
        <button
          type="button"
          className="money-quota-save"
          disabled={!enabled || !hasChanges || !parsed.patch}
          onClick={() => {
            if (parsed.patch) setConfirmPatch(parsed.patch)
          }}
        >
          保存额度
        </button>
      </div>

      {/* 内嵌生效时机确认层（不嵌套 GlassModal） */}
      {confirmPatch && (
        <div
          className="money-confirm-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="money-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmPatch(null)
          }}
        >
          <div className="money-confirm-card">
            <div className="money-confirm-head">
              <h4 id="money-confirm-title">选择新额度的生效时间</h4>
              <button type="button" className="money-confirm-close" aria-label="取消" onClick={() => setConfirmPatch(null)}>
                <X size={16} />
              </button>
            </div>
            <ul className="money-confirm-changes">
              {changeLines.map((row) => (
                <li key={row.label}>
                  <span>{row.label}</span>
                  <strong>{formatMoney(row.before)} → {formatMoney(row.after)}</strong>
                </li>
              ))}
            </ul>
            <div className="money-confirm-options">
              <button
                type="button"
                className="money-confirm-choice money-confirm-choice--primary"
                onClick={() => commitQuota('immediate')}
              >
                <strong>立即生效</strong>
                <small>本周与今日立刻按新额度计算</small>
              </button>
              <button
                type="button"
                className="money-confirm-choice"
                onClick={() => commitQuota('next-week')}
              >
                <strong>下周一（{formatMonthDay(nextMondayKey)}）生效</strong>
                <small>本周维持原额度，下周一自动切换</small>
              </button>
            </div>
            <button type="button" className="money-confirm-cancel" onClick={() => setConfirmPatch(null)}>
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
