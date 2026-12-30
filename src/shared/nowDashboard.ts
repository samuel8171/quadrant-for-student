import { addDays, dateKey, mondayOf, parseDateKey } from './dateKey'
import { isValidCalendarDateKey, localDateKeyOfIso } from './notes'
import type { AppData } from './types'

export const DEFAULT_MOTTO = '专注当下，把今天过成想要的样子。'
export const DAY_TIDE_START_MIN = 7 * 60 // 07:00
export const DAY_TIDE_END_MIN = 24 * 60 // 24:00
export const DAY_TIDE_TOTAL_MIN = DAY_TIDE_END_MIN - DAY_TIDE_START_MIN // 1020

export interface CustomCountdown {
  id: string
  title: string
  /** Target local date key 'YYYY-MM-DD' (selected via shoot-days). */
  targetDate: string
}

export interface NowDashboardData {
  /** User-editable motto shown on the Now dashboard. */
  motto?: string
  /** User-editable custom countdowns. */
  countdowns?: CustomCountdown[]
  /** Monday date key ('YYYY-MM-DD') of the most recently saved weekly review. */
  lastReviewSavedWeek?: string
  /** Completed Pomodoro work sessions per local date key ('YYYY-MM-DD' -> count >= 1). */
  focusSessionsByDay?: Record<string, number>
}

export interface DayTideProgress {
  ratio: number
  percent: number
  phase: 'before' | 'active' | 'after'
  minutesElapsed: number
  totalMinutes: typeof DAY_TIDE_TOTAL_MIN
}

export interface ContributionDayCell {
  date: string
  count: number
  level: 0 | 1 | 2 | 3 | 4
  breakdown: {
    events: number
    completed: number
    notes: number
    focus: number
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function validCustomCountdown(value: unknown): value is CustomCountdown {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    typeof value.title === 'string' &&
    value.title.trim().length > 0 &&
    isValidCalendarDateKey(value.targetDate)
  )
}

function validFocusSessionsByDay(value: unknown): value is Record<string, number> {
  if (!isRecord(value)) return false
  for (const [key, count] of Object.entries(value)) {
    if (!isValidCalendarDateKey(key)) return false
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) return false
  }
  return true
}

export function validNowDashboard(value: unknown): value is NowDashboardData {
  if (!isRecord(value)) return false
  if (value.motto !== undefined && typeof value.motto !== 'string') return false
  if (value.countdowns !== undefined) {
    if (!Array.isArray(value.countdowns) || !value.countdowns.every(validCustomCountdown)) return false
    if (new Set(value.countdowns.map((c) => c.id)).size !== value.countdowns.length) return false
  }
  if (value.lastReviewSavedWeek !== undefined && !isValidCalendarDateKey(value.lastReviewSavedWeek)) {
    return false
  }
  if (value.focusSessionsByDay !== undefined && !validFocusSessionsByDay(value.focusSessionsByDay)) {
    return false
  }
  return true
}

export function normalizeNowDashboard(raw: unknown): NowDashboardData | undefined {
  if (!isRecord(raw)) return undefined
  const out: NowDashboardData = {}
  if (typeof raw.motto === 'string') out.motto = raw.motto
  if (Array.isArray(raw.countdowns)) {
    const seen = new Set<string>()
    const list: CustomCountdown[] = []
    for (const item of raw.countdowns) {
      if (!validCustomCountdown(item) || seen.has(item.id)) continue
      seen.add(item.id)
      list.push({ id: item.id.trim(), title: item.title.trim(), targetDate: item.targetDate })
    }
    if (list.length > 0) out.countdowns = list
  }
  if (isValidCalendarDateKey(raw.lastReviewSavedWeek)) {
    out.lastReviewSavedWeek = raw.lastReviewSavedWeek
  }
  if (isRecord(raw.focusSessionsByDay)) {
    const clean: Record<string, number> = {}
    for (const [key, count] of Object.entries(raw.focusSessionsByDay)) {
      if (isValidCalendarDateKey(key) && typeof count === 'number' && Number.isInteger(count) && count >= 1) {
        clean[key] = count
      }
    }
    if (Object.keys(clean).length > 0) out.focusSessionsByDay = clean
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export function isNowDashboardNonEmpty(dashboard?: NowDashboardData): boolean {
  if (!dashboard) return false
  return (
    Boolean(dashboard.motto && dashboard.motto.trim().length > 0) ||
    (dashboard.countdowns?.length ?? 0) > 0 ||
    dashboard.lastReviewSavedWeek !== undefined ||
    Object.keys(dashboard.focusSessionsByDay ?? {}).length > 0
  )
}

/**
 * Computes strictly bounded 07:00–24:00 day elapsed progress:
 * - Before 07:00 (< 420 min): 0%
 * - Between 07:00 and 24:00: linear 0..100% over 1020 minutes
 * - At/after 24:00 (>= 1440 min): 100%
 */
export function computeDayTideProgress(now: Date | number): DayTideProgress {
  const minutes =
    typeof now === 'number'
      ? now
      : now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60

  if (!Number.isFinite(minutes) || minutes < DAY_TIDE_START_MIN) {
    return { ratio: 0, percent: 0, phase: 'before', minutesElapsed: 0, totalMinutes: DAY_TIDE_TOTAL_MIN }
  }
  if (minutes >= DAY_TIDE_END_MIN) {
    return {
      ratio: 1,
      percent: 100,
      phase: 'after',
      minutesElapsed: DAY_TIDE_TOTAL_MIN,
      totalMinutes: DAY_TIDE_TOTAL_MIN
    }
  }
  const minutesElapsed = minutes - DAY_TIDE_START_MIN
  const ratio = minutesElapsed / DAY_TIDE_TOTAL_MIN
  const percent = Math.round(ratio * 1000) / 10
  return { ratio, percent, phase: 'active', minutesElapsed, totalMinutes: DAY_TIDE_TOTAL_MIN }
}

/** Signed local calendar day difference: targetDate - todayKey. */
export function daysUntilCountdown(targetDate: string, todayKey: string): number {
  const target = parseDateKey(targetDate)
  const today = parseDateKey(todayKey)
  const utcTarget = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate())
  const utcToday = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((utcTarget - utcToday) / 86_400_000)
}

/**
 * Dynamic Sunday review reminder rule:
 * Shown only when today is Sunday AND this week's review has not yet been saved.
 */
export function shouldShowSundayReviewReminder(
  now: Date,
  lastReviewSavedWeek?: string,
  hasLocalReviewThisWeek = false
): boolean {
  if (now.getDay() !== 0) return false
  if (hasLocalReviewThisWeek) return false
  const thisMonday = dateKey(mondayOf(now))
  return lastReviewSavedWeek !== thisMonday
}

function activityLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0
  if (count <= 2) return 1
  if (count <= 4) return 2
  if (count <= 7) return 3
  return 4
}

export function buildContributionMapDays(
  data: Pick<AppData, 'weekEvents' | 'commitments' | 'money' | 'notes' | 'nowDashboard'>,
  todayKey: string,
  totalDays = 140
): ContributionDayCell[] {
  const clampedDays = Math.max(1, Math.floor(totalDays))
  const endDate = parseDateKey(todayKey)
  const startDate = addDays(endDate, -(clampedDays - 1))
  const cells = new Map<string, ContributionDayCell>()
  const ordered: ContributionDayCell[] = []

  for (let i = 0; i < clampedDays; i++) {
    const key = dateKey(addDays(startDate, i))
    const cell: ContributionDayCell = {
      date: key,
      count: 0,
      level: 0,
      breakdown: { events: 0, completed: 0, notes: 0, focus: 0 }
    }
    cells.set(key, cell)
    ordered.push(cell)
  }

  for (const event of data.weekEvents) {
    const cell = cells.get(event.date)
    if (cell) cell.breakdown.events += 1
  }

  for (const day of data.money?.days ?? []) {
    const cell = cells.get(day.date)
    if (!cell) continue
    const doneEntries = day.entries.filter((entry) => entry.done).length
    cell.breakdown.completed += doneEntries > 0 ? doneEntries : day.settledAt ? 1 : 0
  }

  for (const item of data.commitments ?? []) {
    const actualDate = item.completion?.actualDate
    if (!actualDate) continue
    const cell = cells.get(actualDate)
    if (cell) cell.breakdown.completed += 1
  }

  for (const note of data.notes ?? []) {
    const key = note.done ? localDateKeyOfIso(note.doneAt) ?? localDateKeyOfIso(note.updatedAt) : localDateKeyOfIso(note.createdAt)
    if (!key) continue
    const cell = cells.get(key)
    if (cell) cell.breakdown.notes += 1
  }

  for (const [key, count] of Object.entries(data.nowDashboard?.focusSessionsByDay ?? {})) {
    const cell = cells.get(key)
    if (cell && Number.isInteger(count) && count > 0) cell.breakdown.focus += count
  }

  for (const cell of ordered) {
    cell.count =
      cell.breakdown.events +
      cell.breakdown.completed +
      cell.breakdown.notes +
      cell.breakdown.focus
    cell.level = activityLevel(cell.count)
  }

  return ordered
}
