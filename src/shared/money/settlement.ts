import type {
  LedgerDay,
  LedgerEntry,
  MoneyConfig,
  MoneyState,
  PenaltyTier,
  WeekSettlement
} from '../types'
import { TIER_SCALE } from './config'
import {
  consumptionDeltaLT,
  costOfEntry,
  dayLimitOf,
  leisureDelta,
  restDayCost
} from './pricing'

/**
 * 对一天做结算（spec 6.2 / 7.3）。
 *
 * `spentTC` 与 `deltaLT` 都由原始字段重新推导，不读条目上已存的镜像字段。
 * `isRestDay` 为 true 时走休息日分支（固定扣 `restDayCost(config)`，仍照扣昨夜连带惩罚）。
 */
export function settleDay(input: {
  date: string
  entries: LedgerEntry[]
  previousOverdraft: number
  settledAt: string
  /** 当日刷视频分钟数；缺省 0（旧记录 / 未记录）。 */
  videoMin?: number
  /** 当日打游戏分钟数；缺省 0。 */
  gameMin?: number
  /** 是否结算为休息日（spec R2 §4.3）。缺省 `false`。 */
  isRestDay?: boolean
  /** 本日对「昨夜 24:00 后有没有刷手机」的答案，记进快照的 `latePhone`；缺省 `false`。 */
  latePhone?: boolean
  /** 前一日记录下的答案；`true` 时本日加扣 `latePhoneTC` / `latePhoneLT`。缺省 `false`。 */
  previousLatePhone?: boolean
  config: MoneyConfig
}): LedgerDay {
  const dayLimit = dayLimitOf(input.previousOverdraft, input.config)

  const latePenaltyTC = input.previousLatePhone === true ? input.config.latePhoneTC : 0
  const latePenaltyLT = input.previousLatePhone === true ? input.config.latePhoneLT : 0
  const latePhone = input.latePhone === true

  if (input.isRestDay === true) {
    const spentTC = restDayCost(input.config) + latePenaltyTC
    return {
      date: input.date,
      settledAt: input.settledAt,
      entries: [],
      videoMin: 0,
      gameMin: 0,
      latePhone,
      dayLimit,
      spentTC,
      overdraft: Math.max(0, spentTC - dayLimit),
      deltaLT: latePenaltyLT === 0 ? 0 : -latePenaltyLT,
      nightPending: false,
      isRestDay: true
    }
  }

  let spentTC = 0
  let deltaLT = 0
  for (const entry of input.entries) {
    spentTC += costOfEntry(
      { actualMin: entry.actualMin, nightMin: entry.nightMin, quadrant: entry.quadrant },
      input.config
    )
    deltaLT += leisureDelta(
      { kind: entry.kind, done: entry.done, actualMin: entry.actualMin, plannedMin: entry.plannedMin },
      input.config
    )
  }
  const videoMin = input.videoMin ?? 0
  const gameMin = input.gameMin ?? 0
  deltaLT += consumptionDeltaLT({ videoMin, gameMin }, input.config)

  spentTC += latePenaltyTC
  deltaLT -= latePenaltyLT

  return {
    date: input.date,
    settledAt: input.settledAt,
    entries: [...input.entries],
    videoMin,
    gameMin,
    latePhone,
    dayLimit,
    spentTC,
    overdraft: Math.max(0, spentTC - dayLimit),
    deltaLT,
    nightPending: true,
    isRestDay: false
  }
}

/**
 * 超支比例落在哪一档（spec 6.5）。边界下含：0.10 为档位 1，0.30 为档位 2。
 */
export function penaltyTierOf(weekOver: number, weekTC: number): PenaltyTier {
  if (weekOver <= 0) return 0
  const ratio = weekOver / weekTC
  if (ratio <= 0.1) return 1
  if (ratio <= 0.3) return 2
  return 3
}

/**
 * 对一周做结算（spec 6.5 / 7.5），产出复盘页要用的全部汇总。
 * 日快照是唯一真源；`overLimitDays` 直读 `config.dailyCapTC`；惩罚只作用于下一周。
 */
export function settleWeek(input: {
  weekStart: string
  weekEnd: string
  days: LedgerDay[]
  weekTC: number
  weekLT: number
  config: MoneyConfig
}): WeekSettlement {
  let spentTC = 0
  let plannedMin = 0
  let actualMin = 0
  let doneCount = 0
  let missCount = 0
  let unplannedCount = 0
  let unplannedMin = 0
  let nightMin = 0
  let overLimitDays = 0

  const daySoftCap = input.config.dailyCapTC
  for (const day of input.days) {
    spentTC += day.spentTC
    if (day.spentTC > daySoftCap) overLimitDays++

    for (const entry of day.entries) {
      plannedMin += entry.plannedMin ?? 0
      actualMin += entry.actualMin
      if (entry.done) doneCount++
      else missCount++
      if (entry.kind === 'unplanned') {
        unplannedCount++
        unplannedMin += entry.actualMin
      }
      nightMin += entry.nightMin
    }
  }

  const weekOver = Math.max(0, spentTC - input.weekTC)
  const penaltyTier = penaltyTierOf(weekOver, input.weekTC)
  const scale = TIER_SCALE[penaltyTier]
  const nextWeekTC = input.config.weeklyTC * scale.tc
  const nextWeekLT = input.config.weeklyLT * scale.lt

  const notes: string[] = [
    penaltyTier === 0
      ? `本周花费 ${spentTC} / ${input.weekTC} 币，未超支，下周额度不打折`
      : `本周花费 ${spentTC} / ${input.weekTC} 币，超支 ${weekOver} 币，` +
        `下周时币 ×${Math.round(scale.tc * 100)}%、娱币 ×${Math.round(scale.lt * 100)}%`,
    unplannedCount > 0
      ? `完成 ${doneCount} 件，没做 ${missCount} 件，计划外 ${unplannedCount} 件 ${unplannedMin} 分钟`
      : `完成 ${doneCount} 件，没做 ${missCount} 件，无计划外事项`
  ]
  if (overLimitDays > 0) notes.push(`有 ${overLimitDays} 天超出日额度 ${daySoftCap} 币`)
  if (nightMin > 0) notes.push(`深夜做事 ${nightMin} 分钟`)

  return {
    weekStart: input.weekStart,
    weekEnd: input.weekEnd,
    weekTC: input.weekTC,
    spentTC,
    weekOver,
    plannedMin,
    actualMin,
    doneCount,
    missCount,
    unplannedCount,
    unplannedMin,
    nightMin,
    overLimitDays,
    penaltyTier,
    nextWeekTC,
    nextWeekLT,
    notes
  }
}

/** 把一条周结算渲染成「本周账本」的固定文本行（不含 `notes`）。 */
export function weekSummaryLines(week: WeekSettlement): string[] {
  const overLine =
    week.weekOver > 0
      ? `超支 ${week.weekOver} 币，惩罚档位 ${week.penaltyTier}`
      : `未超支，惩罚档位 ${week.penaltyTier}`
  return [
    `本周花费 ${week.spentTC} / ${week.weekTC} 币，${overLine}`,
    `计划 ${week.plannedMin} 分钟 / 实际 ${week.actualMin} 分钟`,
    `完成 ${week.doneCount} 件，没做 ${week.missCount} 件`,
    week.unplannedCount > 0
      ? `计划外 ${week.unplannedCount} 件 ${week.unplannedMin} 分钟`
      : '无计划外事项',
    `深夜做事 ${week.nightMin} 分钟，超日额度 ${week.overLimitDays} 天`
  ]
}

/**
 * 把本周账本摘要追加到复盘正文之后（spec §8）。
 * `week === undefined` 时原样返回 `text`，保障关闭态字节一致。
 */
export function composeReviewText(text: string, week: WeekSettlement | undefined): string {
  if (week === undefined) return text
  const summary = [...weekSummaryLines(week), ...week.notes].join('\n')
  return text === '' ? summary : `${text}\n\n${summary}`
}

/** 复盘页该汇入的最新生效周结算；功能未启用时返回 `undefined`。 */
export function latestSettledWeek(money: MoneyState | undefined): WeekSettlement | undefined {
  if (money?.enabled !== true) return undefined
  return money.weeks.at(-1)
}

/** 当前周的额度（spec 5 的派生式）：取最后一条周结算的 `nextWeek*`，无则回退配置值。 */
export function currentQuota(state: MoneyState): { weekTC: number; weekLT: number } {
  const last = state.weeks[state.weeks.length - 1]
  if (!last) return { weekTC: state.config.weeklyTC, weekLT: state.config.weeklyLT }
  return { weekTC: last.nextWeekTC, weekLT: last.nextWeekLT }
}
