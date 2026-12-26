import { addDays, dateKey, mondayOf, parseDateKey } from '../dateKey'
import type { MoneyConfig, MoneyState, PenaltyTier, PendingMoneyConfig, WeekSettlement } from '../types'

/**
 * 计费与结算参数的默认值（spec R2 第 2 节）。
 *
 * 这是这些常量的**单一真源**：`dataCodec.normalizeMoney` 的非法值回退、
 * 开启开关时写入的初始 `config`，都应引用这里而不是各自重抄一遍。
 *
 * `quadrantMultiplier` 是**首个非标量字段**：它按值展开出一份新对象，
 * 调用方 `{ ...DEFAULT_MONEY_CONFIG }` 得到的是同一份嵌套引用 ——
 * 要改它必须自己再 spread 一层，否则会污染这个共享常量。
 */
export const DEFAULT_MONEY_CONFIG: MoneyConfig = {
  weeklyTC: 560,
  dailyCapTC: 80,
  tcPerHour: 10,
  nightStartMin: 1410,
  nightEndMin: 360,
  nightMultiplier: 1.5,
  minCapRatio: 0.2,
  weeklyLT: 20,
  rewardLT: 0.5,
  penaltyLT: 0.5,
  missPenaltyLT: 1,
  videoLTPerHour: 1,
  gameLTPerHour: 1.5,
  restDayFactor: 0.8,
  abandonedDayTC: 80,
  // ⚠️ 占位值：用户只说了「大量」而未定数，**待用户定标**。
  latePhoneTC: 40,
  // ⚠️ 占位值，同上，**待用户定标**。
  latePhoneLT: 2,
  // 象限倍率的取值见 spec R2 §9.1。Q3 > Q2 是刻意的（「被紧急事推着走」收得更贵）
  quadrantMultiplier: { q1: 1.5, q2: 1.0, q3: 1.2, q4: 0.5 }
}

/**
 * 日结窗口长度（天）—— `ensureLedgerDays` / `abandonExpiredDays` / `pendingDays` 的**单一真源**。
 */
export const LEDGER_WINDOW_DAYS = 7

/**
 * 档位 → 下周额度的折扣比例（spec 6.5 的表格逐字抄录）。
 *
 * 系数乘的是**配置的基础额度**（`config.weeklyTC` / `config.weeklyLT`），
 * 不是本周实发的额度：惩罚只作用于下一周，见 `settleWeek` 的注释。
 */
export const TIER_SCALE: Record<PenaltyTier, { tc: number; lt: number }> = {
  0: { tc: 1, lt: 1 },
  1: { tc: 0.85, lt: 0.85 },
  2: { tc: 0.7, lt: 0.6 },
  3: { tc: 0.5, lt: 0.4 }
}

export interface MoneyQuotaPatch {
  weeklyTC: number
  dailyCapTC: number
  weeklyLT: number
}

export function round1(value: number): number {
  const rounded = Math.round(value * 10) / 10
  return Object.is(rounded, -0) ? 0 : rounded
}

function mergeQuotaIntoMoney(money: MoneyState, patch: MoneyQuotaPatch, today: string): MoneyState {
  const syncAbandoned = money.config.abandonedDayTC === money.config.dailyCapTC
  const config: MoneyConfig = {
    ...money.config,
    weeklyTC: patch.weeklyTC,
    dailyCapTC: patch.dailyCapTC,
    weeklyLT: patch.weeklyLT,
    ...(syncAbandoned ? { abandonedDayTC: patch.dailyCapTC } : {})
  }
  let weeks = money.weeks
  if (weeks.length > 0) {
    const thisMonday = dateKey(mondayOf(parseDateKey(today)))
    const last = weeks[weeks.length - 1]
    const lastNextMonday = dateKey(addDays(parseDateKey(last.weekStart), 7))
    // 仅当最新结算周正好是紧邻上周时才同步重算其 nextWeek*；
    // 若上一周尚未滚动（weeks.at(-1) 是更早的 W-2），绝不篡改 W-2 的历史基数以免污染待结的 W-1。
    if (lastNextMonday === thisMonday) {
      const scale = TIER_SCALE[last.penaltyTier]
      const updatedLast: WeekSettlement = {
        ...last,
        nextWeekTC: Math.round(patch.weeklyTC * scale.tc),
        nextWeekLT: round1(patch.weeklyLT * scale.lt)
      }
      weeks = [...weeks.slice(0, -1), updatedLast]
    }
  }
  return {
    enabled: money.enabled,
    config,
    ...(money.enabledAt !== undefined ? { enabledAt: money.enabledAt } : {}),
    days: money.days,
    weeks
  }
}

/** 修改时币周额度、日额度与娱币周额度，支持「立即生效」或「下周一生效」。 */
export function applyMoneyQuotaChange(
  money: MoneyState,
  patch: MoneyQuotaPatch,
  mode: 'immediate' | 'next-week',
  today: string
): MoneyState {
  if (mode === 'immediate') {
    return mergeQuotaIntoMoney(money, patch, today)
  }
  const effectiveWeekStart = dateKey(addDays(mondayOf(parseDateKey(today)), 7))
  const pendingConfig: PendingMoneyConfig = {
    effectiveWeekStart,
    weeklyTC: patch.weeklyTC,
    dailyCapTC: patch.dailyCapTC,
    weeklyLT: patch.weeklyLT
  }
  return { ...money, pendingConfig }
}

/** 到达或越过预约生效周一时，自动将 `pendingConfig` 并入 `config` 并刷新相邻周额度。 */
export function applyPendingMoneyConfig(money: MoneyState, today: string): MoneyState {
  const pending = money.pendingConfig
  if (!pending || today < pending.effectiveWeekStart) return money
  return mergeQuotaIntoMoney(money, pending, today)
}
