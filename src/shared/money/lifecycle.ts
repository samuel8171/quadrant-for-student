import { addDays, dateKey, mondayOf, parseDateKey } from '../dateKey'
import type { LedgerDay, MoneyState } from '../types'
import { LEDGER_WINDOW_DAYS } from './config'
import { previousLatePhone } from './pricing'
import { currentQuota, settleWeek } from './settlement'

/**
 * 记账窗口的**生效下界**（含）：`max(today − LEDGER_WINDOW_DAYS, enabledAt)`。
 * `enabledAt` 缺席时返回 `today − LEDGER_WINDOW_DAYS`（兼容旧账本）。
 */
function ledgerWindowStart(money: MoneyState, today: string): string {
  const base = dateKey(addDays(parseDateKey(today), -LEDGER_WINDOW_DAYS))
  const enabledAt = money.enabledAt
  return enabledAt !== undefined && enabledAt > base ? enabledAt : base
}

export function canBillCommitmentOnDate(money: MoneyState | undefined, date: string, today: string): boolean {
  return money?.enabled === true && date >= ledgerWindowStart(money, today) && date <= today &&
    money.days.find((day) => day.date === date)?.settledAt == null
}

/**
 * 为 `[today − 7, today)` 且 `>= enabledAt` 的每一天补出一条未结算的日账本（spec R2 §4）。
 * 无变化时**原对象返回**。
 */
export function ensureLedgerDays(money: MoneyState, today: string): MoneyState {
  const todayDate = parseDateKey(today)
  const existing = new Set(money.days.map((day) => day.date))
  const missing: string[] = []
  const windowStart = ledgerWindowStart(money, today)
  for (let offset = LEDGER_WINDOW_DAYS; offset >= 1; offset--) {
    const date = dateKey(addDays(todayDate, -offset))
    if (date < windowStart) continue
    if (!existing.has(date)) missing.push(date)
  }
  if (missing.length === 0) return money

  const days = [...money.days]
  for (const date of missing) {
    days.push({
      date,
      settledAt: null,
      entries: [],
      videoMin: 0,
      gameMin: 0,
      latePhone: false,
      dayLimit: 0,
      spentTC: 0,
      overdraft: 0,
      deltaLT: 0,
      nightPending: true,
      isRestDay: false
    })
  }
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return { ...money, days }
}

/**
 * 逾期放弃（spec R2 §4）：把 `[enabledAt, windowStart)` 内仍未结算的日账本按满额落账并冻结。
 * 同时收走前夜 `latePhone` 的连带扣款；将 `nightPending` 置 `false` 以防被重结。
 * 无逾期记录时**原对象返回**。
 */
export function abandonExpiredDays(money: MoneyState, today: string): MoneyState {
  const windowStart = ledgerWindowStart(money, today)
  const enabledAt = money.enabledAt
  const isExpired = (day: LedgerDay): boolean =>
    day.settledAt === null &&
    day.date < windowStart &&
    (enabledAt === undefined || day.date >= enabledAt)
  const expired = money.days.some(isExpired)
  if (!expired) return money

  const days = money.days.map((day) => {
    if (!isExpired(day)) return day
    const carried = previousLatePhone(money.days, day.date) === true
    return {
      ...day,
      settledAt: dateKey(addDays(parseDateKey(day.date), LEDGER_WINDOW_DAYS)),
      spentTC: money.config.abandonedDayTC + (carried ? money.config.latePhoneTC : 0),
      deltaLT: carried ? day.deltaLT - money.config.latePhoneLT : day.deltaLT,
      latePhone: false,
      nightPending: false
    }
  })
  return { ...money, days }
}

/** 第一个待结算的周一；没有待结算的周时返回 `null`。 */
function firstUnsettledMonday(state: MoneyState, lastCompletedMonday: Date): Date | null {
  const last = state.weeks[state.weeks.length - 1]
  let start: Date
  if (last) {
    start = addDays(mondayOf(parseDateKey(last.weekStart)), 7)
  } else if (state.days.length > 0) {
    start = mondayOf(parseDateKey(state.days[0].date))
  } else {
    return null
  }
  return start.getTime() <= lastCompletedMonday.getTime() ? start : null
}

/**
 * 补齐跨周结算（spec 7.5）：含未结算日或 `nightPending === true` 的周一律推迟并停止。
 * 无待补周时**原对象返回**。
 */
export function ensureWeekRollover(state: MoneyState, today: string): MoneyState {
  const thisMonday = mondayOf(parseDateKey(today))
  const lastCompletedMonday = addDays(thisMonday, -7)
  const firstUnsettled = firstUnsettledMonday(state, lastCompletedMonday)
  if (firstUnsettled === null) return state

  const weeks = [...state.weeks]
  let quota = currentQuota(state)
  for (
    let cursor = firstUnsettled;
    cursor.getTime() <= lastCompletedMonday.getTime();
    cursor = addDays(cursor, 7)
  ) {
    const weekStart = dateKey(cursor)
    const weekEnd = dateKey(addDays(cursor, 6))
    const days = state.days.filter((day) => day.date >= weekStart && day.date <= weekEnd)
    if (days.some((day) => day.settledAt === null || day.nightPending)) break
    const settlement = settleWeek({
      weekStart,
      weekEnd,
      days,
      weekTC: quota.weekTC,
      weekLT: quota.weekLT,
      config: state.config
    })
    weeks.push(settlement)
    quota = { weekTC: settlement.nextWeekTC, weekLT: settlement.nextWeekLT }
  }

  if (weeks.length === state.weeks.length) return state
  return { ...state, weeks }
}

/** 待结算的日期列表（spec 7.1），按日期升序。 */
export function pendingDays(money: MoneyState, today: string): string[] {
  const windowStart = ledgerWindowStart(money, today)
  return money.days
    .filter((day) => day.settledAt === null && day.date < today && day.date >= windowStart)
    .map((day) => day.date)
    .sort()
}

/** 结算 `date` 时该回头问的全部未收尾深夜日账本（按日期最早优先）。 */
export function openNightsBefore(days: LedgerDay[], date: string): LedgerDay[] {
  return days
    .filter((day) => day.settledAt !== null && day.nightPending && day.date < date)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}
