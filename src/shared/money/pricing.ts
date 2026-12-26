import { addDays, dateKey, parseDateKey } from '../dateKey'
import type {
  LedgerDay,
  LedgerEntry,
  LedgerEntryKind,
  MoneyConfig,
  Quadrant,
  QuadrantEvent
} from '../types'

/**
 * 单条条目里落在深夜区间内的分钟数（spec 6.3「深夜判定」）。
 *
 * 深夜区间跨零点：`[nightStartMin, 1440) ∪ [0, nightEndMin)`，**左闭右开** ——
 * 22:30 开始做 60 分钟、恰好 23:30 结束的条目计 0；落在 06:00 整的那一分钟同样不计。
 */
export function nightMinutesOf(
  input: { startMin: number; actualMin: number },
  config: MoneyConfig
): number {
  let night = 0
  for (let i = 0; i < input.actualMin; i++) {
    const m = (input.startMin + i) % 1440
    if (m >= config.nightStartMin || m < config.nightEndMin) night++
  }
  return night
}

/**
 * 单条条目的时币花费（spec 6.3「单条条目」+ spec R2 §9.1 的象限倍率）：
 *
 * ```
 * dayMin = actualMin − nightMin
 * base   = (dayMin + nightMin × nightMultiplier) / 60 × tcPerHour
 * costTC = round(base × quadrantMultiplier[quadrant])
 * ```
 *
 * **深夜倍率与象限倍率相乘**；`quadrant` 为 `null` 取中性 1.0（与 `q2` 分支隔离）。
 */
export function costOfEntry(
  input: { actualMin: number; nightMin: number; quadrant: Quadrant | null },
  config: MoneyConfig
): number {
  const dayMin = input.actualMin - input.nightMin
  const base = ((dayMin + input.nightMin * config.nightMultiplier) / 60) * config.tcPerHour

  const m = config.quadrantMultiplier
  // null 与 q2 分成两条分支：数值相同是查表的巧合，语义不同（无信号 vs 重要不紧急）。
  // 收尾两支显式列出，意外值一律中性 1.0。
  let multiplier: number
  if (input.quadrant === null) multiplier = 1
  else if (input.quadrant === 1) multiplier = m.q1
  else if (input.quadrant === 2) multiplier = m.q2
  else if (input.quadrant === 3) multiplier = m.q3
  else if (input.quadrant === 4) multiplier = m.q4
  else multiplier = 1

  return Math.round(base * multiplier)
}

/**
 * 当日两条**纯消费**的娱币净变化（spec R2 §6）：返回值恒 ≤ 0，两项为 0 时返回 `0`（非 `−0`）。
 */
export function consumptionDeltaLT(
  input: { videoMin: number; gameMin: number },
  config: MoneyConfig
): number {
  const video = (input.videoMin / 60) * config.videoLTPerHour
  const game = (input.gameMin / 60) * config.gameLTPerHour
  const total = video + game
  return total === 0 ? 0 : -total
}

/**
 * 单条条目的娱币净变化（spec 6.4）。**判定顺序即语义，不可重排**：
 * 1. `!done` → `−missPenaltyLT`；
 * 2. `kind === 'unplanned'` → 0；
 * 3. `plannedMin` 为 null 或非正数 → 0；
 * 4. `actualMin ≤ plannedMin × 1.0` → `+rewardLT`；
 * 5. `actualMin > plannedMin × 1.5` → `−penaltyLT`；
 * 6. 其余 → 0。
 */
export function leisureDelta(
  input: { kind: LedgerEntryKind; done: boolean; actualMin: number; plannedMin: number | null },
  config: MoneyConfig
): number {
  if (!input.done) return -config.missPenaltyLT
  if (input.kind === 'unplanned') return 0

  const planned = input.plannedMin
  if (planned === null || planned <= 0) return 0

  if (input.actualMin <= planned) return config.rewardLT
  if (input.actualMin > planned * 1.5) return -config.penaltyLT
  return 0
}

/**
 * 象限事件「标记完成」的**实时计费预览**（spec 7.4 / 6.3「象限事件」）。
 * 会把 `startMin = nowMin − actualMin` 折回 `[0, 1440)` 以兼容跨零点完成。
 */
export function quadrantCostOf(
  input: { quadrant: Quadrant; actualMin: number; nowMin: number },
  config: MoneyConfig
): { nightMin: number; costTC: number } {
  const startMin = (((input.nowMin - input.actualMin) % 1440) + 1440) % 1440
  const nightMin = nightMinutesOf({ startMin, actualMin: input.actualMin }, config)
  return {
    nightMin,
    costTC: costOfEntry(
      { actualMin: input.actualMin, nightMin, quadrant: input.quadrant },
      config
    )
  }
}

/**
 * 象限事件「标记完成」产出的一条账本条目（spec 7.4 / 13.1 决策 2）。
 * `plannedMin` 恒为 `null` ⇒ 无娱币效果。`id` 由调用方生成以保持纯函数特性。
 */
export function quadrantEntryOf(
  input: {
    id: string
    event: Pick<QuadrantEvent, 'id' | 'text' | 'quadrant'>
    actualMin: number
    nowMin: number
  },
  config: MoneyConfig
): LedgerEntry {
  const { nightMin, costTC } = quadrantCostOf(
    { quadrant: input.event.quadrant, actualMin: input.actualMin, nowMin: input.nowMin },
    config
  )
  return {
    id: input.id,
    kind: 'planned',
    sourceId: input.event.id,
    title: input.event.text,
    quadrant: input.event.quadrant,
    plannedMin: null,
    actualMin: input.actualMin,
    done: true,
    nightMin,
    costTC,
    deltaLT: leisureDelta(
      { kind: 'planned', done: true, actualMin: input.actualMin, plannedMin: null },
      config
    )
  }
}

/** `date` 这一天的账本里是否已经有 `sourceId` 的条目（防同一张卡片一天内重复计费）。 */
export function isEventBilledOn(days: LedgerDay[], date: string, sourceId: string): boolean {
  const day = days.find((d) => d.date === date)
  return day?.entries.some((entry) => entry.sourceId === sourceId) ?? false
}

/**
 * 当日可用额度（spec R2 §3.2）：直读独立的 `config.dailyCapTC`，不从 `weeklyTC / 7` 派生。
 */
export function dayLimitOf(previousOverdraft: number, config: MoneyConfig): number {
  const softCap = config.dailyCapTC
  return Math.max(softCap * config.minCapRatio, softCap - previousOverdraft)
}

/** 休息日的固定时币花费（spec R2 §4.3 / §9.2）：`round(dailyCapTC × restDayFactor)`。 */
export function restDayCost(config: MoneyConfig): number {
  return Math.round(config.dailyCapTC * config.restDayFactor)
}

/**
 * 这份条目集会不会把「无计划之日」结算成一次 0 花费的免费日（spec R2 §4.3 / §9.2）。
 * 只算条目自身的花费，不含昨夜连带扣款 `latePhoneTC`。
 */
export function isFreeUnplannedSettlement(entries: LedgerEntry[], config: MoneyConfig): boolean {
  if (entries.some((entry) => entry.kind === 'planned')) return false
  const cost = entries.reduce(
    (sum, entry) =>
      sum +
      costOfEntry(
        { actualMin: entry.actualMin, nightMin: entry.nightMin, quadrant: entry.quadrant },
        config
      ),
    0
  )
  return cost === 0
}

/**
 * 结算 `date` 时该带入的「前一日「昨夜刷手机」答案」（spec R2 §6）——
 * 只认日历上的昨天；缺席一律解释为 `false`。
 */
export function previousLatePhone(days: LedgerDay[], date: string): boolean {
  const prevDate = dateKey(addDays(parseDateKey(date), -1))
  return days.find((day) => day.date === prevDate)?.latePhone ?? false
}
