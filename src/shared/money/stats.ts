import type { Commitment } from '../commitments'
import { addDays, dateKey, mondayOf, parseDateKey } from '../dateKey'
import type {
  LedgerDay,
  MoneyConfig,
  MoneyState,
  PenaltyTier,
  WeekEvent
} from '../types'
import { TIER_SCALE, applyPendingMoneyConfig, round1 } from './config'
import {
  consumptionDeltaLT,
  costOfEntry,
  dayLimitOf,
  leisureDelta,
  nightMinutesOf,
  previousLatePhone
} from './pricing'
import { currentQuota, penaltyTierOf } from './settlement'

const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']

/** `selectMoneyStats` 的返回契约：仪表盘小组件只消费此派生视图模型。 */
export interface MoneyStats {
  /** 本周周一（'YYYY-MM-DD'）。 */
  weekStart: string
  /** 本周发放的时币额度（已含上周惩罚后的值，见 `currentQuota`）。 */
  weekTC: number
  /** 本周已花时币（已结算读快照，未结算按条目现算）。 */
  spentTC: number
  /** 本周剩余时币，恒等于 `weekTC − spentTC`（超支时为负）。 */
  remainingTC: number
  /** 本周发放的娱币额度。 */
  weekLT: number
  /** 本周娱币净变化：奖励为正、惩罚为负。 */
  spentLT: number
  /** 本周剩余娱币，恒等于 `weekLT + spentLT`。 */
  remainingLT: number
  /** 周一~周日恒 7 项，缺席的日按零花计。 */
  daily: {
    date: string
    weekday: string
    spentTC: number
    limit: number
    ratio: number
    spentLT: number
  }[]
  /** 本周深夜做事总分钟数。 */
  nightMin: number
  /** 深夜分钟数占本周实际做事分钟数的比例（0~1；本周没有做事时为 0）。 */
  nightRatio: number
  /** 条目质量四分类计数。 */
  quality: { efficient: number; normal: number; inefficient: number; missed: number }
  /** 实时预演：本周若此刻结束会落到的档位。 */
  penaltyTier: PenaltyTier
  /** 该档位下下周的时币额度 = `config.weeklyTC × 档位系数`。 */
  nextWeekTC: number
  /** 该档位下下周的娱币额度 = `config.weeklyLT × 档位系数`。 */
  nextWeekLT: number
}

/**
 * 把整份 `MoneyState` 摊成小组件要读的只读视图模型（spec 12.5）。
 */
export function selectMoneyStats(rawMoney: MoneyState, today: string): MoneyStats {
  const money = applyPendingMoneyConfig(rawMoney, today)
  const weekStartDate = mondayOf(parseDateKey(today))
  const weekStart = dateKey(weekStartDate)
  const quota = currentQuota(money)

  const dates: string[] = []
  for (let i = 0; i < 7; i++) dates.push(dateKey(addDays(weekStartDate, i)))
  const weekEnd = dates[6]

  const byDate = new Map<string, LedgerDay>()
  for (const day of money.days) {
    if (day.date >= weekStart && day.date <= weekEnd) byDate.set(day.date, day)
  }

  const daily: MoneyStats['daily'] = []
  const quality = { efficient: 0, normal: 0, inefficient: 0, missed: 0 }
  let spentTC = 0
  let spentLT = 0
  let nightMin = 0
  let actualMin = 0
  let previousOverdraft = 0

  for (let i = 0; i < 7; i++) {
    const date = dates[i]
    const day = byDate.get(date)

    let daySpent = 0
    let dayDelta = 0
    if (day) {
      if (day.settledAt !== null) {
        daySpent = day.spentTC
        dayDelta = day.deltaLT
      } else {
        for (const entry of day.entries) {
          daySpent += costOfEntry(
            { actualMin: entry.actualMin, nightMin: entry.nightMin, quadrant: entry.quadrant },
            money.config
          )
          dayDelta += leisureDelta(
            {
              kind: entry.kind,
              done: entry.done,
              actualMin: entry.actualMin,
              plannedMin: entry.plannedMin
            },
            money.config
          )
        }
        dayDelta += consumptionDeltaLT(
          { videoMin: day.videoMin ?? 0, gameMin: day.gameMin ?? 0 },
          money.config
        )
        if (previousLatePhone(money.days, date) === true) {
          daySpent += money.config.latePhoneTC
          dayDelta -= money.config.latePhoneLT
        }
      }
    }

    const limit = dayLimitOf(previousOverdraft, money.config)
    daily.push({
      date,
      weekday: WEEKDAY_LABELS[i],
      spentTC: daySpent,
      limit,
      ratio: limit > 0 ? daySpent / limit : 0,
      spentLT: dayDelta
    })
    spentTC += daySpent
    spentLT += dayDelta

    if (day) {
      for (const entry of day.entries) {
        actualMin += entry.actualMin
        nightMin += entry.nightMin

        if (!entry.done) {
          quality.missed++
        } else if (entry.kind === 'planned') {
          const planned = entry.plannedMin
          if (planned === null || planned <= 0) {
            quality.normal++
          } else if (entry.actualMin <= planned) {
            quality.efficient++
          } else if (entry.actualMin > planned * 1.5) {
            quality.inefficient++
          } else {
            quality.normal++
          }
        }
      }
    }

    previousOverdraft =
      day && day.settledAt !== null ? day.overdraft : Math.max(0, daySpent - limit)
  }

  const weekOver = Math.max(0, spentTC - quota.weekTC)
  const penaltyTier = penaltyTierOf(weekOver, quota.weekTC)
  const scale = TIER_SCALE[penaltyTier]

  return {
    weekStart,
    weekTC: quota.weekTC,
    spentTC,
    remainingTC: quota.weekTC - spentTC,
    weekLT: quota.weekLT,
    spentLT,
    remainingLT: quota.weekLT + spentLT,
    daily,
    nightMin,
    nightRatio: actualMin > 0 ? nightMin / actualMin : 0,
    quality,
    penaltyTier,
    nextWeekTC: money.config.weeklyTC * scale.tc,
    nextWeekLT: money.config.weeklyLT * scale.lt
  }
}

export interface DayPlanBudget {
  /** 本周可用时币基数（已扣本周已结算/已入账实际花费，不含未结算计划预估）。 */
  weekBaseTC: number
  /** 本周所有未结算计划事件的叠加预估时币消耗（方案 A 整周统筹）。 */
  weekPlannedTC: number
  /** 当日可用时币基数（已计入前一日实际透支传导，并扣当日已入账花费）。 */
  dayBaseTC: number
  /** 当日未入账计划事件的叠加预估时币消耗。 */
  dayPlannedTC: number
  /** 当日是否已日结。 */
  daySettled: boolean
  /** 当日已结算真实消耗（仅 daySettled === true 时有意义）。 */
  daySettledSpentTC: number
  /** 本周剩余娱币额度。 */
  remainingLT: number
  /** 本周是否超支。 */
  weekOver: boolean
  /** 当日是否超支。 */
  dayOver: boolean
}

/** 单条周计划事件的预估时币消耗（EventBlock 与日视图 HUD 共用的唯一估算真源）。 */
export function estimateWeekEventCostTC(
  event: Pick<WeekEvent, 'startMin' | 'endMin' | 'quadrant'>,
  config: MoneyConfig
): number {
  const actualMin = Math.max(0, event.endMin - event.startMin)
  const nightMin = nightMinutesOf({ startMin: event.startMin, actualMin }, config)
  return costOfEntry({ actualMin, nightMin, quadrant: event.quadrant }, config)
}

type CommitmentClosure = Pick<Commitment, 'id' | 'completion' | 'canceledAt'>

/** 收集已计费或已关闭的事件标识，供日视图 HUD 与事件块共同去重。 */
export function collectExcludedPlannedIds(
  money: MoneyState,
  commitments?: readonly CommitmentClosure[]
): {
  billedWeekEventIds: Set<string>
  billedCommitments: Set<string>
  closedCommitments: Set<string>
} {
  const billedWeekEventIds = new Set<string>()
  const billedCommitments = new Set<string>()
  for (const day of money.days) {
    for (const entry of day.entries) {
      if (entry.weekEventId) billedWeekEventIds.add(entry.weekEventId)
      if (entry.commitmentId) billedCommitments.add(entry.commitmentId)
    }
  }
  const closedCommitments = new Set<string>()
  if (commitments) {
    for (const item of commitments) {
      if (item.completion != null || item.canceledAt != null) closedCommitments.add(item.id)
    }
  }
  return { billedWeekEventIds, billedCommitments, closedCommitments }
}

/**
 * 日视图右上角游戏风金钱 HUD 的统一只读选择器（方案 A：整周统筹视角）。
 */
export function selectDayPlanBudget(
  money: MoneyState,
  weekEvents: readonly WeekEvent[],
  targetDate: string,
  today: string,
  commitments?: readonly CommitmentClosure[]
): DayPlanBudget {
  const effective = applyPendingMoneyConfig(money, today)
  const targetWeekStartDate = mondayOf(parseDateKey(targetDate))
  const targetWeekStart = dateKey(targetWeekStartDate)
  const targetWeekEnd = dateKey(addDays(targetWeekStartDate, 6))
  const todayWeekStartDate = mondayOf(parseDateKey(today))
  const todayWeekStart = dateKey(todayWeekStartDate)
  const nextMonday = dateKey(addDays(todayWeekStartDate, 7))

  const { billedWeekEventIds, billedCommitments, closedCommitments } = collectExcludedPlannedIds(
    effective,
    commitments
  )

  const sumUnbilledPlannedTC = (
    date: string,
    config: MoneyConfig,
    day: LedgerDay | undefined
  ): number => {
    if (day?.settledAt != null) return 0
    const billedSources = new Set<string>()
    if (day) {
      for (const entry of day.entries) {
        if (entry.sourceId) billedSources.add(entry.sourceId)
      }
    }
    let total = 0
    for (const ev of weekEvents) {
      if (ev.date !== date) continue
      if (billedWeekEventIds.has(ev.id)) continue
      if (billedSources.has(ev.id)) continue
      if (ev.quadrantEventId && billedSources.has(ev.quadrantEventId)) continue
      if (ev.commitmentId && (billedCommitments.has(ev.commitmentId) || closedCommitments.has(ev.commitmentId))) {
        continue
      }
      total += estimateWeekEventCostTC(ev, config)
    }
    return total
  }

  // 1. 已结算的历史周
  const settledWeekIdx = effective.weeks.findIndex((w) => w.weekStart === targetWeekStart)
  if (settledWeekIdx >= 0) {
    const settledWeek = effective.weeks[settledWeekIdx]
    const prevWeekLT =
      settledWeekIdx > 0 ? effective.weeks[settledWeekIdx - 1].nextWeekLT : effective.config.weeklyLT
    const weekDays = effective.days.filter((d) => d.date >= targetWeekStart && d.date <= targetWeekEnd)
    const remainingLT = round1(prevWeekLT + weekDays.reduce((sum, d) => sum + d.deltaLT, 0))
    const targetDay = weekDays.find((d) => d.date === targetDate)
    const daySettled = targetDay?.settledAt != null
    const dayBaseTC = targetDay && daySettled ? targetDay.dayLimit : effective.config.dailyCapTC
    const daySettledSpentTC = targetDay && daySettled ? targetDay.spentTC : 0
    return {
      weekBaseTC: settledWeek.weekTC - settledWeek.spentTC,
      weekPlannedTC: 0,
      dayBaseTC,
      dayPlannedTC: 0,
      daySettled,
      daySettledSpentTC,
      remainingLT,
      weekOver: settledWeek.spentTC > settledWeek.weekTC,
      dayOver: daySettled ? daySettledSpentTC > dayBaseTC : false
    }
  }

  // 2. 未来周
  if (targetWeekStart > todayWeekStart) {
    const pending = effective.pendingConfig
    const usePending = Boolean(pending && targetWeekStart >= pending.effectiveWeekStart)
    const effConfig: MoneyConfig =
      usePending && pending
        ? {
            ...effective.config,
            weeklyTC: pending.weeklyTC,
            dailyCapTC: pending.dailyCapTC,
            weeklyLT: pending.weeklyLT
          }
        : effective.config

    let weekBaseTC = effConfig.weeklyTC
    let remainingLT = effConfig.weeklyLT
    if (targetWeekStart === nextMonday) {
      const currentStats = selectMoneyStats(effective, today)
      const scale = TIER_SCALE[currentStats.penaltyTier]
      weekBaseTC = Math.round(effConfig.weeklyTC * scale.tc)
      remainingLT = round1(effConfig.weeklyLT * scale.lt)
    }
    const dayBaseTC = effConfig.dailyCapTC
    let weekPlannedTC = 0
    let dayPlannedTC = 0
    for (let i = 0; i < 7; i++) {
      const d = dateKey(addDays(targetWeekStartDate, i))
      const planned = sumUnbilledPlannedTC(d, effConfig, undefined)
      weekPlannedTC += planned
      if (d === targetDate) dayPlannedTC = planned
    }
    return {
      weekBaseTC,
      weekPlannedTC,
      dayBaseTC,
      dayPlannedTC,
      daySettled: false,
      daySettledSpentTC: 0,
      remainingLT,
      weekOver: weekBaseTC - weekPlannedTC < 0,
      dayOver: dayBaseTC - dayPlannedTC < 0
    }
  }

  // 3. 本周或尚未结算的过去周
  const stats = selectMoneyStats(effective, targetWeekStart === todayWeekStart ? today : targetDate)
  const byDate = new Map<string, LedgerDay>()
  for (const day of effective.days) {
    if (day.date >= targetWeekStart && day.date <= targetWeekEnd) byDate.set(day.date, day)
  }

  let weekPlannedTC = 0
  for (const d of stats.daily) {
    weekPlannedTC += sumUnbilledPlannedTC(d.date, effective.config, byDate.get(d.date))
  }

  const targetDaily = stats.daily.find((d) => d.date === targetDate)
  const targetLedger = byDate.get(targetDate)
  const daySettled = targetLedger?.settledAt != null
  const dayLimit = targetDaily?.limit ?? effective.config.dailyCapTC
  const dayBaseTC = daySettled ? dayLimit : dayLimit - (targetDaily?.spentTC ?? 0)
  const daySettledSpentTC = daySettled ? targetLedger!.spentTC : 0
  const dayPlannedTC = daySettled ? 0 : sumUnbilledPlannedTC(targetDate, effective.config, targetLedger)
  const weekBaseTC = stats.remainingTC

  return {
    weekBaseTC,
    weekPlannedTC,
    dayBaseTC,
    dayPlannedTC,
    daySettled,
    daySettledSpentTC,
    remainingLT: round1(stats.remainingLT),
    weekOver: weekBaseTC - weekPlannedTC < 0,
    dayOver: daySettled ? daySettledSpentTC > dayBaseTC : dayBaseTC - dayPlannedTC < 0
  }
}
