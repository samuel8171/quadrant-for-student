import type {
  LedgerDay,
  LedgerEntry,
  LedgerEntryKind,
  MoneyConfig,
  Quadrant,
  WeekEvent
} from '../../../../../shared/types'
import { addDays, dateKey, parseDateKey } from '../../../../../shared/dateKey'
import { costOfEntry, dayLimitOf, leisureDelta, nightMinutesOf } from '../../../../../shared/money'

/** 面板里的一条待确认记录：计划内/计划外统一成同一种可编辑行。 */
export interface Row {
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

export interface NightAnswer {
  worked: boolean
  endMin: number
}

export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

export const VIDEO_PRESETS = [
  { label: '没刷(0)', min: 0 },
  { label: '30分', min: 30 },
  { label: '1小时', min: 60 },
  { label: '2小时', min: 120 }
] as const

export const GAME_PRESETS = [
  { label: '没玩(0)', min: 0 },
  { label: '30分', min: 30 },
  { label: '1小时', min: 60 },
  { label: '2小时', min: 120 }
] as const

export const NIGHT_END_OPTIONS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360] as const

/** 某一天深夜问的默认答案：没做事、持续到 01:00（仅在用户改选「有」后生效）。 */
export const DEFAULT_NIGHT_ANSWER: NightAnswer = { worked: false, endMin: 60 }

/** 把日期键格式化为语义化表述，如「昨天 · 12月17日 周四」或「3 天前 · 12月14日 周一」。 */
export function formatSemanticDate(date: string, today: string): string {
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

/** 推算 `date` 带入的前一日透支额（与 `appStore` 的 `carriedOverdraft` 同口径）。 */
export function carriedOverdraftOf(days: LedgerDay[], date: string, config: MoneyConfig): number {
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
export function nightMinOf(row: Row, config: MoneyConfig): number {
  if (!row.done) return 0
  if (row.startMin === null) return row.fixedNightMin
  return nightMinutesOf({ startMin: row.startMin, actualMin: row.actualMin }, config)
}

/** 行产生的 TC 消耗（未做恒为 0；象限倍率随行携带，与 `settleDay` 同口径）。 */
export function rowCost(row: Row, config: MoneyConfig): number {
  if (!row.done) return 0
  return costOfEntry({ actualMin: row.actualMin, nightMin: nightMinOf(row, config), quadrant: row.quadrant }, config)
}

/** 行产生的 LT 净变化（判定顺序与 `leisureDelta` 同源）。 */
export function rowDelta(row: Row, config: MoneyConfig): number {
  return leisureDelta(
    { kind: row.kind, done: row.done, actualMin: row.done ? row.actualMin : 0, plannedMin: row.plannedMin },
    config
  )
}

/** 把一条可编辑行固化成账本条目（镜像字段也一并算好，便于阅读）。 */
export function toEntry(row: Row, config: MoneyConfig): LedgerEntry {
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
export function buildRows(day: LedgerDay | undefined, events: WeekEvent[]): Row[] {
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
export const signed = (value: number): string => `${value > 0 ? '+' : ''}${value}`

/** 输入框里的文本 → 非负整数分钟：空串 / 非数字 / 负数一律取 0。 */
export function toMinutes(value: string): number {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** 深夜补记的简明问句：昨天用「昨夜」，更早的日期点名日期。 */
export function nightQuestion(date: string, openDate: string): string {
  const isYesterday = openDate === dateKey(addDays(parseDateKey(date), -1))
  return isYesterday ? '昨夜 23:30 之后还在做事' : `${openDate} 23:30 之后还在做事`
}
