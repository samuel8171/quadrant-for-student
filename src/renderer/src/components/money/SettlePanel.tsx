import { useEffect, useMemo, useState } from 'react'
import { useModalClosing } from '../../hooks/useModalClosing'
import GlassModal from '../glass/GlassModal'
import type {
  LedgerDay,
  LedgerEntry,
  LedgerEntryKind,
  MoneyConfig,
  Quadrant,
  WeekEvent
} from '../../../../shared/types'
import { addDays, dateKey, parseDateKey } from '../../../../shared/dateKey'
import {
  commitmentToday,
  getCommitmentStatus,
  selectCommitmentsForSettlement,
  type Commitment
} from '../../../../shared/commitments'
import {
  consumptionDeltaLT,
  costOfEntry,
  dayLimitOf,
  isFreeUnplannedSettlement,
  leisureDelta,
  nightMinutesOf,
  openNightsBefore,
  pendingDays,
  previousLatePhone,
  restDayCost
} from '../../../../shared/money'
import { QUADRANT_META } from '../../lib/quadrantMath'
import { useAppStore } from '../../state/appStore'
import MoneyIcon from './MoneyIcon'
import { CommitmentCompletionDialog } from '../../pages/CommitmentsPage'

/**
 * 结算面板：按**最早优先**逐日走完所有待结算的日子（spec 7.1 / 7.2）。
 *
 * 视觉与交互（2026-12-21）：
 * - 头部语义化日期 + 多日进度条；
 * - 无计划之日隐藏空的「① 计划内的事」，以两张决策卡前置，计划外/娱乐按需展开；
 * - ① 计划内采用两行舒展卡片 + -15/+15 步进器 + 「按计划」胶囊；
 * - ② 计划外默认折叠为单行入口，删除条目同步撤销持久化账本记录；
 * - ③ 娱乐消费提供常用时长胶囊快选 + 自定义输入；
 * - ④ 刷手机 & ⑤ 深夜补记合并为「昨夜核对」分区 + `?` 帮助气泡；
 * - 底部吸底汇总栏含当日额度进度条、透支预警与精简操作按钮。
 *
 * 严守业务不变式：
 * - 计费公式、守卫逻辑与 store 签名均保持与 `src/shared/money.ts` 同源；
 * - 提交顺序始终先逐条执行 `answerOpenNights()`，再执行 `commitDaySettlement` / `markRestDay`；
 * - ④（`latePhone`）与 ⑤（`openNights`）保持独立入参；
 * - 继续沿用 `GlassModal`，不启用 `shader` 材质档位。
 */

/** 面板里的一条待确认记录：计划内/计划外统一成同一种可编辑行。 */
interface Row {
  id: string
  kind: LedgerEntryKind
  sourceId: string | null
  commitmentId?: string
  title: string
  quadrant: Quadrant | null
  plannedMin: number | null
  actualMin: number
  done: boolean
  /**
   * 来自周计划事件的开始时刻（分钟）→ 深夜分钟可随「实际多久」实时重算；
   * 账本里的旧条目没有开始时刻，只能沿用记录时定下的 `fixedNightMin`。
   */
  startMin: number | null
  fixedNightMin: number
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

const VIDEO_PRESETS = [
  { label: '没刷(0)', min: 0 },
  { label: '30分', min: 30 },
  { label: '1小时', min: 60 },
  { label: '2小时', min: 120 }
] as const

const GAME_PRESETS = [
  { label: '没玩(0)', min: 0 },
  { label: '30分', min: 30 },
  { label: '1小时', min: 60 },
  { label: '2小时', min: 120 }
] as const

const NIGHT_END_OPTIONS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360] as const

/** 把日期键格式化为语义化表述，如「昨天 · 12月17日 周四」或「3 天前 · 12月14日 周一」。 */
function formatSemanticDate(date: string, today: string): string {
  const [ty, tm, td] = today.split('-').map(Number)
  const [dy, dm, dd] = date.split('-').map(Number)
  const diff = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(dy, dm - 1, dd)) / 86400000)
  const weekday = WEEKDAYS[parseDateKey(date).getDay()]
  const dayLabel = `${dm}月${dd}日 ${weekday}`
  if (diff === 0) return `今天 · ${dayLabel}`
  if (diff === 1) return `昨天 · ${dayLabel}`
  if (diff > 1) return `${diff} 天前 · ${dayLabel}`
  return `${date} · ${weekday}`
}

/** 推算 `date` 带入的前一日透支额（与 `appStore.ts` 的 `carriedOverdraft` 同口径）。 */
function carriedOverdraftOf(days: LedgerDay[], date: string, config: MoneyConfig): number {
  const prevDate = dateKey(addDays(parseDateKey(date), -1))
  const prev = days.find((d) => d.date === prevDate)
  if (!prev) return 0
  if (prev.settledAt !== null) return prev.overdraft
  const limit = dayLimitOf(carriedOverdraftOf(days, prevDate, config), config)
  const spent = prev.entries.reduce(
    (sum, e) =>
      sum + costOfEntry({ actualMin: e.actualMin, nightMin: e.nightMin, quadrant: e.quadrant }, config),
    0
  )
  return Math.max(0, spent - limit)
}

/** 行落在深夜区间内的分钟数：有开始时刻就重算，否则沿用记录时的值（未做恒为 0）。 */
function nightMinOf(row: Row, config: MoneyConfig): number {
  if (!row.done) return 0
  if (row.startMin === null) return row.fixedNightMin
  return nightMinutesOf({ startMin: row.startMin, actualMin: row.actualMin }, config)
}

/** 行产生的 TC 消耗（未做恒为 0；象限倍率随行携带，与 `settleDay` 同口径）。 */
function rowCost(row: Row, config: MoneyConfig): number {
  if (!row.done) return 0
  return costOfEntry({ actualMin: row.actualMin, nightMin: nightMinOf(row, config), quadrant: row.quadrant }, config)
}

/** 行产生的 LT 净变化（判定顺序与 `leisureDelta` 同源）。 */
function rowDelta(row: Row, config: MoneyConfig): number {
  return leisureDelta(
    { kind: row.kind, done: row.done, actualMin: row.done ? row.actualMin : 0, plannedMin: row.plannedMin },
    config
  )
}

/** 把一条可编辑行固化成账本条目（镜像字段也一并算好，便于阅读）。 */
function toEntry(row: Row, config: MoneyConfig): LedgerEntry {
  const actualMin = row.done ? row.actualMin : 0
  const nightMin = nightMinOf(row, config)
  return {
    id: row.id,
    kind: row.kind,
    sourceId: row.sourceId,
    ...(row.commitmentId ? { commitmentId: row.commitmentId } : {}),
    title: row.title,
    quadrant: row.quadrant,
    plannedMin: row.plannedMin,
    actualMin,
    done: row.done,
    nightMin,
    costTC: rowCost(row, config),
    deltaLT: rowDelta(row, config)
  }
}

/** 组装某一天的初始行集：账本里已记录的先上，再补上当天有、账本里还没有的计划。 */
function buildRows(day: LedgerDay | undefined, events: WeekEvent[]): Row[] {
  const rows: Row[] = []
  const recorded = new Set<string>()
  if (day) {
    for (const entry of day.entries) {
      if (entry.kind === 'planned' && entry.sourceId) recorded.add(entry.sourceId)
      rows.push({
        id: entry.id,
        kind: entry.kind,
        sourceId: entry.sourceId,
        commitmentId: entry.commitmentId,
        title: entry.title,
        quadrant: entry.quadrant,
        plannedMin: entry.plannedMin,
        actualMin: entry.actualMin,
        done: entry.done,
        startMin: null,
        fixedNightMin: entry.nightMin
      })
    }
  }
  for (const event of events) {
    if (event.commitmentId || recorded.has(event.id)) continue
    const plannedMin = Math.max(0, event.endMin - event.startMin)
    rows.push({
      id: crypto.randomUUID(),
      kind: 'planned',
      sourceId: event.id,
      title: event.title,
      quadrant: event.quadrant,
      plannedMin,
      actualMin: plannedMin,
      done: true,
      startMin: event.startMin,
      fixedNightMin: 0
    })
  }
  return rows
}

/** 有符号数字的显示：奖励 / 惩罚都要能一眼看出方向（0 不带符号）。 */
const signed = (value: number): string => `${value > 0 ? '+' : ''}${value}`

/** 输入框里的文本 → 非负整数分钟：空串 / 非数字 / 负数一律取 0。 */
function toMinutes(value: string): number {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** 深夜补记的简明问句：昨天用「昨夜」，更早的日期点名日期。 */
function nightQuestion(date: string, openDate: string): string {
  const isYesterday = openDate === dateKey(addDays(parseDateKey(date), -1))
  return isYesterday ? '昨夜 23:30 之后还在做事' : `${openDate} 23:30 之后还在做事`
}

/** 某一天深夜问的默认答案：没做事、持续到 01:00（仅在用户改选「有」后生效）。 */
const DEFAULT_NIGHT_ANSWER = { worked: false, endMin: 60 }

interface DayFormProps {
  date: string
  day: LedgerDay | undefined
  events: WeekEvent[]
  commitments: Commitment[]
  config: MoneyConfig
  dayLimit: number
  openNights: LedgerDay[]
  carriedLatePhone: boolean
  total: number
  onCommitted: () => void
  onOpenDay: (date: string) => void
}

function DayForm({
  date,
  day,
  events,
  commitments,
  config,
  dayLimit,
  openNights,
  carriedLatePhone,
  total,
  onCommitted,
  onOpenDay
}: DayFormProps): JSX.Element {
  const commitDaySettlement = useAppStore((s) => s.commitDaySettlement)
  const addUnplannedEntry = useAppStore((s) => s.addUnplannedEntry)
  const removeUnplannedEntry = useAppStore((s) => s.removeUnplannedEntry)
  const confirmNight = useAppStore((s) => s.confirmNight)
  const markRestDay = useAppStore((s) => s.markRestDay)

  // 初始行只在本组件挂载时算一次 —— 外层用 `key={date}` 保证换一天就重挂载。
  const [editableRows, setRows] = useState<Row[]>(() => buildRows(day, events).filter((row) => !row.commitmentId))
  const [completionDialog, setCompletionDialog] = useState<Commitment | null>(null)
  const billedRows = buildRows(day, []).filter((row) => row.commitmentId)
  const rows = [...editableRows, ...billedRows]

  const [newTitle, setNewTitle] = useState('')
  const [newMin, setNewMin] = useState('30')
  const [newQuadrant, setNewQuadrant] = useState<Quadrant>(2)
  const [addingUnplanned, setAddingUnplanned] = useState(false)

  // 每个未收尾深夜各自一份答案（key = 那一天自己的日期），默认「没有」。
  const [nightAnswers, setNightAnswers] = useState<
    Record<string, { worked: boolean; endMin: number }>
  >(() => Object.fromEntries(openNights.map((night) => [night.date, DEFAULT_NIGHT_ANSWER])))

  const [videoMin, setVideoMin] = useState(0)
  const [gameMin, setGameMin] = useState(0)
  const [videoCustom, setVideoCustom] = useState(false)
  const [gameCustom, setGameCustom] = useState(false)
  const [latePhone, setLatePhone] = useState(false)

  const [showNightHelp, setShowNightHelp] = useState(false)
  const [confirmNothing, setConfirmNothing] = useState(false)
  const [confirmRest, setConfirmRest] = useState(false)

  const needed = rows.filter((r) => r.kind === 'planned')
  const extra = rows.filter((r) => r.kind === 'unplanned')
  const hasPlan = needed.length > 0 || commitments.length > 0
  const [unplannedSectionOpen, setUnplannedSectionOpen] = useState(() => extra.length > 0)

  const totalCost = rows.reduce((sum, r) => sum + rowCost(r, config), 0)
  const totalDelta = rows.reduce((sum, r) => sum + rowDelta(r, config), 0)
  const restCost = restDayCost(config)

  const videoDelta = consumptionDeltaLT({ videoMin, gameMin: 0 }, config)
  const gameDelta = consumptionDeltaLT({ videoMin: 0, gameMin }, config)
  const consumptionDelta = consumptionDeltaLT({ videoMin, gameMin }, config)
  const carriedTC = carriedLatePhone ? config.latePhoneTC : 0
  const carriedLT = carriedLatePhone ? config.latePhoneLT : 0

  const dayCost = totalCost + carriedTC
  const dayDelta = totalDelta + consumptionDelta - carriedLT
  const overdraft = Math.max(0, dayCost - dayLimit)
  const quotaPct = dayLimit > 0 ? Math.min(100, Math.round((dayCost / dayLimit) * 100)) : 100

  const entryList = rows.map((r) => toEntry(r, config))
  const freeUnplanned = isFreeUnplannedSettlement(entryList, config) && commitments.length === 0

  const patchRow = (id: string, patch: Partial<Row>): void => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  const patchNightAnswer = (
    openDate: string,
    patch: Partial<{ worked: boolean; endMin: number }>
  ): void => {
    setNightAnswers((answers) => ({
      ...answers,
      [openDate]: { ...(answers[openDate] ?? DEFAULT_NIGHT_ANSWER), ...patch }
    }))
  }

  const addUnplanned = (): void => {
    const title = newTitle.trim()
    const actualMin = Math.round(Number(newMin))
    if (!title || !Number.isFinite(actualMin) || actualMin <= 0) return
    const id = crypto.randomUUID()
    const row: Row = {
      id,
      kind: 'unplanned',
      sourceId: null,
      title,
      quadrant: newQuadrant,
      plannedMin: null,
      actualMin,
      done: true,
      startMin: null,
      fixedNightMin: 0
    }
    // 立刻落盘：计划外事项不该因为中途关掉面板就丢。
    addUnplannedEntry(date, toEntry(row, config))
    setRows((rs) => [...rs, row])
    setNewTitle('')
    setAddingUnplanned(false)
  }

  const removeUnplanned = (id: string): void => {
    removeUnplannedEntry(date, id)
    setRows((rs) => rs.filter((r) => r.id !== id))
  }

  const answerOpenNights = (): void => {
    for (const night of openNights) {
      const answer = nightAnswers[night.date] ?? DEFAULT_NIGHT_ANSWER
      confirmNight(night.date, {
        worked: answer.worked,
        endMin: answer.worked ? answer.endMin : undefined
      })
    }
  }

  const commitEntries = (entries: LedgerEntry[]): void => {
    answerOpenNights()
    commitDaySettlement(date, entries, { videoMin, gameMin, latePhone })
    onCommitted()
  }

  const commit = (): void => commitEntries(entryList)

  const commitNothingDone = (): void => {
    const entries = needed.map((r) => toEntry({ ...r, done: false, actualMin: 0 }, config))
    answerOpenNights()
    commitDaySettlement(date, entries, { videoMin, gameMin, latePhone })
    confirmNight(date, { worked: false })
    onCommitted()
  }

  const commitRestDay = (): void => {
    answerOpenNights()
    markRestDay(date, { videoMin, gameMin, latePhone })
    onCommitted()
  }

  const restDiscards: string[] = []
  if (extra.length > 0) restDiscards.push(`${extra.length} 条计划外事项`)
  if (videoMin > 0 || gameMin > 0) restDiscards.push('已填的娱乐时长')

  const handleRestCardClick = (): void => {
    if (restDiscards.length > 0) {
      setConfirmRest(true)
      return
    }
    commitRestDay()
  }

  const showDetailSections = hasPlan || unplannedSectionOpen
  const showNightSection = showDetailSections || openNights.length > 0
  const showFooter = showDetailSections || extra.length > 0
  const doneCount = needed.filter((r) => r.done).length

  return (
    <div className="settle-day">
      <div className="settle-body">
        {!hasPlan && (
          <div className="settle-section settle-branch">
            <h3 className="settle-section-title">这一天没有安排计划</h3>
            <div className="settle-decision-grid">
              <button
                type="button"
                className="settle-decision-card settle-decision-card--rest"
                onClick={handleRestCardClick}
              >
                <span className="settle-decision-title">申报休息日</span>
                <span className="settle-decision-sub">
                  固定扣 {restCost} 时币 · 娱币不变
                </span>
              </button>
              <button
                type="button"
                className="settle-decision-card settle-decision-card--backfill"
                onClick={() => onOpenDay(date)}
              >
                <span className="settle-decision-title">去这一天的时间轴补计划</span>
                <span className="settle-decision-sub">
                  补完后点击右上角「完成」自动回到这里
                </span>
              </button>
            </div>

            {confirmRest && (
              <div className="settle-confirm-bar" role="alertdialog" aria-label="确认申报休息日">
                <p className="settle-confirm-text">
                  申报休息日将固定扣 {restCost} 时币，并清空已填的{restDiscards.join('、')}。
                </p>
                <div className="settle-confirm-actions">
                  <button
                    type="button"
                    className="settle-btn-ghost"
                    onClick={() => setConfirmRest(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="settle-btn-danger"
                    onClick={commitRestDay}
                  >
                    确认申报休息日
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              className="settle-expand-toggle"
              aria-expanded={unplannedSectionOpen}
              onClick={() => setUnplannedSectionOpen((open) => !open)}
            >
              <span>或者直接补记计划外的事</span>
              <span className={`settle-chevron${unplannedSectionOpen ? ' is-open' : ''}`} aria-hidden="true">
                ▾
              </span>
            </button>
          </div>
        )}

        {commitments.length > 0 && (
          <div className="settle-section">
            <h3 className="settle-section-title">限期事项</h3>
            <ul className="settle-rows">
              {commitments.map((item) => {
                const status = getCommitmentStatus(item, commitmentToday(new Date(), item.timeZone))
                return (
                  <li className="settle-row settle-commitment-row" key={item.id}>
                    <span className="settle-row-title">{item.title}</span>
                    {item.completion ? (
                      <span className="settle-plan">
                        {status === 'completed' ? '按期完成' : '逾期补做'} · {item.completion.actualDate}
                      </span>
                    ) : (
                      <button type="button" className="modal-btn" onClick={() => setCompletionDialog(item)}>
                        {status === 'expired' ? '记录补做' : '补录完成'}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
            {completionDialog && (
              <CommitmentCompletionDialog
                commitment={completionDialog}
                source="settlement"
                defaultDate={date}
                onClose={() => setCompletionDialog(null)}
              />
            )}
          </div>
        )}

        {hasPlan && needed.length > 0 && (
          <div className="settle-section">
            <div className="settle-section-head">
              <h3 className="settle-section-title">① 计划内的事</h3>
              <span className="settle-section-meta">
                {doneCount} / {needed.length} 已完成
              </span>
            </div>
            <ul className="settle-rows">
              {needed.map((row) => {
                const cost = rowCost(row, config)
                const delta = rowDelta(row, config)
                const locked = Boolean(row.commitmentId)
                const isAsPlanned = row.plannedMin !== null && row.actualMin === row.plannedMin
                return (
                  <li key={row.id} className={`settle-task-card${row.done ? '' : ' missed'}`}>
                    <div className="settle-task-top">
                      <label className="settle-row-done">
                        <input
                          type="checkbox"
                          className="settle-checkbox"
                          checked={row.done}
                          disabled={locked}
                          onChange={(e) => patchRow(row.id, { done: e.target.checked })}
                        />
                        <span className="settle-task-title">{row.title}</span>
                      </label>
                      <span className="settle-row-cost">
                        {row.done ? (
                          <>
                            <span className="settle-cost-tc">
                              <MoneyIcon kind="tc" size={12} />
                              <b>{cost}</b> 币
                            </span>
                            <em className={delta > 0 ? 'is-pos' : delta < 0 ? 'is-neg' : ''}>
                              {signed(delta)} LT
                            </em>
                          </>
                        ) : (
                          <>
                            <span className="settle-miss">没做</span>
                            <em className="is-neg">{signed(delta)} LT</em>
                          </>
                        )}
                      </span>
                    </div>

                    {row.done && (
                      <div className="settle-task-controls">
                        {row.plannedMin !== null && (
                          <span className="settle-plan">计划 {row.plannedMin} 分</span>
                        )}
                        <div className="settle-stepper-group">
                          <div className="settle-stepper">
                            <button
                              type="button"
                              className="settle-step-btn"
                              disabled={locked || row.actualMin <= 0}
                              aria-label={`${row.title} 减少 15 分钟`}
                              onClick={() => patchRow(row.id, { actualMin: Math.max(0, row.actualMin - 15) })}
                            >
                              -15
                            </button>
                            <input
                              type="number"
                              className="settle-step-input"
                              min={0}
                              value={row.actualMin}
                              disabled={locked}
                              aria-label={`${row.title} 实际分钟`}
                              onChange={(e) => patchRow(row.id, { actualMin: toMinutes(e.target.value) })}
                            />
                            <span className="settle-unit">分</span>
                            <button
                              type="button"
                              className="settle-step-btn"
                              disabled={locked}
                              aria-label={`${row.title} 增加 15 分钟`}
                              onClick={() => patchRow(row.id, { actualMin: row.actualMin + 15 })}
                            >
                              +15
                            </button>
                          </div>
                          {row.plannedMin !== null && !locked && (
                            <button
                              type="button"
                              className={`settle-pill settle-pill--sm${isAsPlanned ? ' is-active' : ''}`}
                              onClick={() => patchRow(row.id, { actualMin: row.plannedMin! })}
                            >
                              按计划
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {showDetailSections && (
          <div className="settle-section">
            {extra.length === 0 && !addingUnplanned ? (
              <button
                type="button"
                className="settle-add-trigger"
                onClick={() => setAddingUnplanned(true)}
              >
                <span className="settle-add-plus" aria-hidden="true">＋</span>
                <span>添加计划外事项</span>
              </button>
            ) : (
              <>
                <div className="settle-section-head">
                  <h3 className="settle-section-title">② 计划外的事</h3>
                  {!addingUnplanned && (
                    <button
                      type="button"
                      className="settle-inline-add"
                      onClick={() => setAddingUnplanned(true)}
                    >
                      ＋ 添加
                    </button>
                  )}
                </div>

                {extra.length > 0 && (
                  <ul className="settle-rows">
                    {extra.map((row) => {
                      const cost = rowCost(row, config)
                      const delta = rowDelta(row, config)
                      return (
                        <li key={row.id} className="settle-task-card">
                          <div className="settle-task-top">
                            <span className="settle-task-title">
                              {row.title}
                              <span className="settle-quad">
                                {row.quadrant ? QUADRANT_META[row.quadrant].label : '无象限'}
                              </span>
                            </span>
                            <div className="settle-task-right">
                              <span className="settle-row-cost">
                                <span className="settle-cost-tc">
                                  <MoneyIcon kind="tc" size={12} />
                                  <b>{cost}</b> 币
                                </span>
                                <em className={delta > 0 ? 'is-pos' : delta < 0 ? 'is-neg' : ''}>
                                  {signed(delta)} LT
                                </em>
                              </span>
                              <button
                                type="button"
                                className="settle-row-remove"
                                aria-label={`移除 ${row.title}`}
                                onClick={() => removeUnplanned(row.id)}
                              >
                                ×
                              </button>
                            </div>
                          </div>
                          <div className="settle-task-controls">
                            <span className="settle-plan">计划外</span>
                            <div className="settle-stepper">
                              <button
                                type="button"
                                className="settle-step-btn"
                                disabled={row.actualMin <= 0}
                                aria-label={`${row.title} 减少 15 分钟`}
                                onClick={() => patchRow(row.id, { actualMin: Math.max(0, row.actualMin - 15) })}
                              >
                                -15
                              </button>
                              <input
                                type="number"
                                className="settle-step-input"
                                min={0}
                                value={row.actualMin}
                                aria-label={`${row.title} 实际分钟`}
                                onChange={(e) => patchRow(row.id, { actualMin: toMinutes(e.target.value) })}
                              />
                              <span className="settle-unit">分</span>
                              <button
                                type="button"
                                className="settle-step-btn"
                                aria-label={`${row.title} 增加 15 分钟`}
                                onClick={() => patchRow(row.id, { actualMin: row.actualMin + 15 })}
                              >
                                +15
                              </button>
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}

                {addingUnplanned && (
                  <div className="settle-add">
                    <input
                      type="text"
                      className="settle-add-title"
                      placeholder="做了什么"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault()
                          addUnplanned()
                        }
                      }}
                    />
                    <div className="settle-add-meta">
                      <input
                        type="number"
                        className="settle-add-min"
                        min={0}
                        value={newMin}
                        aria-label="计划外时长（分钟）"
                        onChange={(e) => setNewMin(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            addUnplanned()
                          }
                        }}
                      />
                      <span className="settle-unit">分</span>
                      <select
                        value={newQuadrant}
                        aria-label="所属象限"
                        onChange={(e) => setNewQuadrant(Number(e.target.value) as Quadrant)}
                      >
                        {[1, 2, 3, 4].map((q) => (
                          <option key={q} value={q}>
                            {QUADRANT_META[q as Quadrant].label}
                          </option>
                        ))}
                      </select>
                      <button type="button" className="settle-add-button" onClick={addUnplanned}>
                        添加
                      </button>
                      <button
                        type="button"
                        className="settle-btn-ghost settle-btn-ghost--sm"
                        onClick={() => setAddingUnplanned(false)}
                      >
                        收起
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {showDetailSections && (
          <div className="settle-section">
            <div className="settle-section-head">
              <h3 className="settle-section-title">③ 今天的娱乐消费</h3>
              <span className="settle-section-meta">仅扣娱币，不扣时币</span>
            </div>
            <div className="settle-leisure-list">
              <div className="settle-leisure-item">
                <div className="settle-leisure-top">
                  <span className="settle-leisure-label">刷视频</span>
                  <span className="settle-row-cost">
                    <MoneyIcon kind="lt" size={12} />
                    <b className={videoDelta < 0 ? 'is-neg' : ''}>{signed(videoDelta)}</b> LT
                  </span>
                </div>
                <div className="settle-pill-row">
                  {VIDEO_PRESETS.map((preset) => {
                    const active = !videoCustom && videoMin === preset.min
                    return (
                      <button
                        key={preset.min}
                        type="button"
                        className={`settle-pill${active ? ' is-active' : ''}`}
                        onClick={() => {
                          setVideoCustom(false)
                          setVideoMin(preset.min)
                        }}
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    className={`settle-pill${videoCustom ? ' is-active' : ''}`}
                    onClick={() => setVideoCustom(true)}
                  >
                    自定义
                  </button>
                </div>
                {videoCustom && (
                  <div className="settle-custom-input">
                    <input
                      type="number"
                      min={0}
                      value={videoMin}
                      aria-label="刷视频自定义分钟数"
                      onChange={(e) => setVideoMin(toMinutes(e.target.value))}
                    />
                    <span className="settle-unit">分钟</span>
                  </div>
                )}
              </div>

              <div className="settle-leisure-item">
                <div className="settle-leisure-top">
                  <span className="settle-leisure-label">打游戏</span>
                  <span className="settle-row-cost">
                    <MoneyIcon kind="lt" size={12} />
                    <b className={gameDelta < 0 ? 'is-neg' : ''}>{signed(gameDelta)}</b> LT
                  </span>
                </div>
                <div className="settle-pill-row">
                  {GAME_PRESETS.map((preset) => {
                    const active = !gameCustom && gameMin === preset.min
                    return (
                      <button
                        key={preset.min}
                        type="button"
                        className={`settle-pill${active ? ' is-active' : ''}`}
                        onClick={() => {
                          setGameCustom(false)
                          setGameMin(preset.min)
                        }}
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    className={`settle-pill${gameCustom ? ' is-active' : ''}`}
                    onClick={() => setGameCustom(true)}
                  >
                    自定义
                  </button>
                </div>
                {gameCustom && (
                  <div className="settle-custom-input">
                    <input
                      type="number"
                      min={0}
                      value={gameMin}
                      aria-label="打游戏自定义分钟数"
                      onChange={(e) => setGameMin(toMinutes(e.target.value))}
                    />
                    <span className="settle-unit">分钟</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {showNightSection && (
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
                onClick={() => setShowNightHelp((v) => !v)}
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
                    onClick={() => setLatePhone(false)}
                  >
                    没有
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={latePhone}
                    className={`settle-seg-btn${latePhone ? ' is-active is-warn' : ''}`}
                    onClick={() => setLatePhone(true)}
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
                        onClick={() => patchNightAnswer(night.date, { worked: false })}
                      >
                        没有
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={answer.worked}
                        className={`settle-seg-btn${answer.worked ? ' is-active' : ''}`}
                        onClick={() => patchNightAnswer(night.date, { worked: true })}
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
                          patchNightAnswer(night.date, { endMin: Number(e.target.value) })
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
        )}
      </div>

      {showFooter && (
        <footer className="settle-foot">
          <div className="settle-quota">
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
            <div className="settle-quota-track" aria-hidden="true">
              <div
                className={`settle-quota-fill${overdraft > 0 ? ' is-over' : ''}`}
                style={{ width: `${quotaPct}%` }}
              />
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

          {freeUnplanned && extra.length > 0 && (
            <p className="settle-guard">
              请填写实际用时，或选择上方「申报休息日」完成本日结算。
            </p>
          )}

          {confirmNothing ? (
            <div className="settle-confirm-bar" role="alertdialog" aria-label="确认全未完成">
              <p className="settle-confirm-text">
                计划内 {needed.length} 条全记未完成，娱币 −{needed.length * config.missPenaltyLT}，深夜记为空。
              </p>
              <div className="settle-confirm-actions">
                <button
                  type="button"
                  className="settle-btn-ghost"
                  onClick={() => setConfirmNothing(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="settle-btn-danger"
                  onClick={commitNothingDone}
                >
                  确认全未完成
                </button>
              </div>
            </div>
          ) : (
            <div className="settle-foot-actions">
              {needed.length > 0 && billedRows.length === 0 && (
                <button
                  type="button"
                  className="settle-nothing"
                  onClick={() => setConfirmNothing(true)}
                >
                  全未完成
                </button>
              )}
              {(hasPlan || extra.length > 0) && !freeUnplanned && (
                <button type="button" className="settle-commit" onClick={commit}>
                  {total > 1 ? '结算并进入下一天 →' : '完成本日结算'}
                </button>
              )}
            </div>
          )}
        </footer>
      )}
    </div>
  )
}

interface Props {
  onClose: () => void
  /** 分支 B 的出口：请宿主把视图切到 `date` 那天的日视图（spec R2 §4.3）。 */
  onOpenDay: (date: string) => void
}

export default function SettlePanel({ onClose, onOpenDay }: Props): JSX.Element | null {
  const money = useAppStore((s) => s.data.money)
  const weekEvents = useAppStore((s) => s.data.weekEvents)
  const commitments = useAppStore((s) => s.data.commitments)
  const today = dateKey(new Date())
  const { closing, close, reopen, finish: finishClose } = useModalClosing(onClose)

  const pending = useMemo(
    () => (money?.enabled === true ? pendingDays(money, today) : []),
    [money, today]
  )

  const [sessionTotal, setSessionTotal] = useState(() => pending.length)
  useEffect(() => {
    if (pending.length > sessionTotal) setSessionTotal(pending.length)
  }, [pending.length, sessionTotal])

  if (!money || money.enabled !== true || pending.length === 0) return null

  const effectiveTotal = Math.max(sessionTotal, pending.length)
  const currentStep = effectiveTotal - pending.length + 1
  const progressPct = Math.round((currentStep / effectiveTotal) * 100)

  // 永远结算最早的那一天：结算完成后 pending 会自减，同一条路径自然推进到次日。
  const date = pending[0]
  const day = money.days.find((d) => d.date === date)
  const events = weekEvents.filter((event) => event.date === date)
  const openNights = openNightsBefore(money.days, date)
  const carriedLatePhone = previousLatePhone(money.days, date)
  const dayLimit = dayLimitOf(carriedOverdraftOf(money.days, date, money.config), money.config)

  const handleCommitted = (): void => {
    const fresh = useAppStore.getState().data.money
    if (!fresh || fresh.enabled !== true || pendingDays(fresh, today).length === 0) close()
  }

  return (
    <GlassModal
      closing={closing}
      onExitComplete={finishClose}
      onReopen={reopen}
      onMaskClick={close}
      className="settle-panel"
      contentWidth="min(600px, calc(100vw - 2 * var(--modal-edge-x, 24px)))"
      padding="0px"
    >
      <div className="settle-frame">
        <header className="settle-head" data-tutorial-id="settle-panel-body">
          <div className="settle-head-main">
            <div className="settle-head-text">
              <div className="settle-title-row">
                <h2 className="settle-title">日结</h2>
                {effectiveTotal > 1 && (
                  <span className="settle-step-badge">
                    第 {currentStep} / {effectiveTotal} 天
                  </span>
                )}
              </div>
              <p className="settle-sub">{formatSemanticDate(date, today)}</p>
            </div>
            <button type="button" className="settle-close" onClick={close} aria-label="关闭日结">
              ×
            </button>
          </div>
          {effectiveTotal > 1 && (
            <div className="settle-progress" aria-hidden="true">
              <div className="settle-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          )}
        </header>
        <DayForm
          key={date}
          date={date}
          day={day}
          events={events}
          commitments={selectCommitmentsForSettlement({ commitments, weekEvents }, date)}
          config={money.config}
          dayLimit={dayLimit}
          openNights={openNights}
          carriedLatePhone={carriedLatePhone}
          total={pending.length}
          onCommitted={handleCommitted}
          onOpenDay={onOpenDay}
        />
      </div>
    </GlassModal>
  )
}
