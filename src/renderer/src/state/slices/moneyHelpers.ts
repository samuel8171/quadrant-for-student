import { addDays, dateKey, parseDateKey } from '../../../../shared/dateKey'
import {
  costOfEntry,
  dayLimitOf,
  isEventBilledOn,
  leisureDelta,
  nightMinutesOf,
  quadrantEntryOf
} from '../../../../shared/money'
import type {
  AppData,
  LedgerDay,
  LedgerEntry,
  MoneyConfig,
  MoneyState,
  QuadrantEvent
} from '../../../../shared/types'
import type { CompletionBilling } from './types'

/** 把一条日账本按日期升序写回账本数组，同日的旧记录整体替换。 */
export function upsertLedgerDay(days: LedgerDay[], day: LedgerDay): LedgerDay[] {
  const next = days.filter((d) => d.date !== day.date)
  next.push(day)
  next.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return next
}

/** 结算 `date` 时该带入的「前一日透支额」。 */
export function carriedOverdraft(money: MoneyState, date: string): number {
  const prevDate = dateKey(addDays(parseDateKey(date), -1))
  const prev = money.days.find((d) => d.date === prevDate)
  if (!prev) return 0
  if (prev.settledAt !== null) return prev.overdraft
  const limit = dayLimitOf(carriedOverdraft(money, prevDate), money.config)
  const spent = prev.entries.reduce(
    (sum, e) =>
      sum + costOfEntry({ actualMin: e.actualMin, nightMin: e.nightMin, quadrant: e.quadrant }, money.config),
    0
  )
  return Math.max(0, spent - limit)
}

/**
 * 深夜补记条目：从 `nightStartMin` 起算到 `endMin`，扣除当天已计过费的深夜分钟，
 * 保证同一段深夜分钟只计一次费。
 */
export function buildNightEntry(
  endMin: number,
  alreadyNightMin: number,
  config: MoneyConfig
): LedgerEntry | null {
  const window = config.nightEndMin + 1440 - config.nightStartMin
  const normalizedEnd = endMin <= config.nightEndMin ? endMin + 1440 : endMin
  const claimed = Math.max(1, Math.min(normalizedEnd - config.nightStartMin, window))
  const actualMin = claimed - alreadyNightMin
  if (actualMin <= 0) return null
  const nightMin = nightMinutesOf({ startMin: config.nightStartMin, actualMin }, config)
  return {
    id: crypto.randomUUID(),
    kind: 'unplanned',
    sourceId: null,
    title: '深夜做事',
    quadrant: null,
    plannedMin: null,
    actualMin,
    done: true,
    nightMin,
    costTC: costOfEntry({ actualMin, nightMin, quadrant: null }, config),
    deltaLT: leisureDelta(
      { kind: 'unplanned', done: true, actualMin, plannedMin: null },
      config
    )
  }
}

/** 某一天账本里已经计过费的深夜分钟（各条 `nightMin` 之和）。 */
export function billedNightMin(day: LedgerDay): number {
  return day.entries.reduce((sum, entry) => sum + entry.nightMin, 0)
}

export function withQuadrantBilling(
  data: AppData,
  event: Pick<QuadrantEvent, 'id' | 'text' | 'quadrant'>,
  date: string,
  billing: CompletionBilling,
  commitmentId?: string,
  weekEventId?: string
): AppData {
  const money = data.money
  if (
    money?.enabled !== true ||
    !Number.isSafeInteger(billing.actualMin) ||
    billing.actualMin < 0 ||
    !Number.isFinite(billing.nowMin)
  ) {
    return data
  }
  const existing = money.days.find((day) => day.date === date)
  if (existing?.settledAt != null || isEventBilledOn(money.days, date, event.id)) return data
  if (commitmentId && money.days.some((day) => day.entries.some((entry) => entry.commitmentId === commitmentId))) {
    return data
  }

  const entry = quadrantEntryOf({ id: crypto.randomUUID(), event, ...billing }, money.config)
  const linkedWeekId = weekEventId ?? data.weekEvents.find((w) => w.quadrantEventId === event.id)?.id
  if (linkedWeekId) entry.weekEventId = linkedWeekId
  if (commitmentId) entry.commitmentId = commitmentId
  const day: LedgerDay = existing
    ? { ...existing, entries: [...existing.entries, entry] }
    : {
        date,
        settledAt: null,
        entries: [entry],
        videoMin: 0,
        gameMin: 0,
        latePhone: false,
        dayLimit: 0,
        spentTC: 0,
        overdraft: 0,
        deltaLT: 0,
        nightPending: true,
        isRestDay: false
      }
  return { ...data, money: { ...money, days: upsertLedgerDay(money.days, day) } }
}
