import { addDays, dateKey, parseDateKey } from './dateKey'

export type NoteRepeatFreq = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface NoteRepeatRule {
  freq: NoteRepeatFreq
  /** Repeat interval >= 1 (e.g. 2 = every 2 weeks). */
  interval: number
  /** ISO weekdays 1..7 (1=Mon .. 7=Sun) when freq === 'weekly'. */
  weekdays?: number[]
  /** Day of month 1..31 when freq === 'monthly'. */
  monthDay?: number
  /** Optional inclusive end date key 'YYYY-MM-DD'. */
  until?: string
  /** Optional display summary (e.g. '每周一、三'). */
  label?: string
}

export interface NoteItem {
  id: string
  title: string
  body: string
  done: boolean
  pinned: boolean
  starred: boolean
  /** ISO timestamp of last pin so newly pinned notes float cleanly to top. */
  pinnedAt?: string
  /** Optional local date key 'YYYY-MM-DD' (from plain-words-date or shoot-days). */
  dueDate?: string
  /** Optional time of day in minutes 0..1439 (from plain-words-date or wheel-picker). */
  dueTimeMin?: number
  /** Optional recurrence rule (from repeat-rule). */
  repeatRule?: NoteRepeatRule
  /** Optional ISO timestamp until which the note/reminder is snoozed (from snooze-picker). */
  snoozedUntil?: string
  /** Optional linked global event category id. */
  categoryId?: string
  createdAt: string
  updatedAt: string
  /** ISO timestamp recorded when marked done (used for weekly review & contribution map). */
  doneAt?: string
}

const REPEAT_FREQS = new Set<string>(['daily', 'weekly', 'monthly', 'yearly'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isValidCalendarDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  if (y < 1 || m < 1 || m > 12 || d < 1 || d > 31) return false
  const parsed = new Date(Date.UTC(y, m - 1, d))
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  )
}

function isValidTimeMin(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1439
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string'
}

function isOptionalNonEmptyString(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && value.trim().length > 0)
}

export function validNoteRepeatRule(value: unknown): value is NoteRepeatRule {
  if (!isRecord(value)) return false
  if (typeof value.freq !== 'string' || !REPEAT_FREQS.has(value.freq)) return false
  if (typeof value.interval !== 'number' || !Number.isInteger(value.interval) || value.interval < 1 || value.interval > 365) {
    return false
  }
  if (value.weekdays !== undefined) {
    if (
      !Array.isArray(value.weekdays) ||
      value.weekdays.length === 0 ||
      !value.weekdays.every((day) => typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= 7)
    ) {
      return false
    }
    if (new Set(value.weekdays).size !== value.weekdays.length) return false
  }
  if (value.monthDay !== undefined) {
    if (typeof value.monthDay !== 'number' || !Number.isInteger(value.monthDay) || value.monthDay < 1 || value.monthDay > 31) {
      return false
    }
  }
  if (value.until !== undefined && !isValidCalendarDateKey(value.until)) return false
  if (!isOptionalString(value.label)) return false
  return true
}

export function validNoteItem(value: unknown): value is NoteItem {
  if (!isRecord(value)) return false
  if (typeof value.id !== 'string' || value.id.trim().length === 0) return false
  if (typeof value.title !== 'string' || typeof value.body !== 'string') return false
  if (typeof value.done !== 'boolean' || typeof value.pinned !== 'boolean' || typeof value.starred !== 'boolean') {
    return false
  }
  if (typeof value.createdAt !== 'string' || typeof value.updatedAt !== 'string') return false
  if (!isOptionalString(value.pinnedAt)) return false
  if (value.dueDate !== undefined && !isValidCalendarDateKey(value.dueDate)) return false
  if (value.dueTimeMin !== undefined && !isValidTimeMin(value.dueTimeMin)) return false
  if (value.repeatRule !== undefined && !validNoteRepeatRule(value.repeatRule)) return false
  if (!isOptionalString(value.snoozedUntil)) return false
  if (!isOptionalNonEmptyString(value.categoryId)) return false
  if (!isOptionalString(value.doneAt)) return false
  return true
}

export function validNotes(value: unknown): value is NoteItem[] {
  if (!Array.isArray(value) || !value.every(validNoteItem)) return false
  return new Set(value.map((note) => note.id)).size === value.length
}

function normalizeNoteRepeatRule(raw: unknown): NoteRepeatRule | undefined {
  if (!isRecord(raw)) return undefined
  if (typeof raw.freq !== 'string' || !REPEAT_FREQS.has(raw.freq)) return undefined
  const interval =
    typeof raw.interval === 'number' && Number.isFinite(raw.interval)
      ? Math.max(1, Math.min(365, Math.round(raw.interval)))
      : 1
  const weekdays = Array.isArray(raw.weekdays)
    ? [...new Set(raw.weekdays.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 7))].sort(
        (a, b) => a - b
      )
    : undefined
  const monthDay =
    typeof raw.monthDay === 'number' && Number.isInteger(raw.monthDay) && raw.monthDay >= 1 && raw.monthDay <= 31
      ? raw.monthDay
      : undefined
  const until = isValidCalendarDateKey(raw.until) ? raw.until : undefined
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : undefined
  return {
    freq: raw.freq as NoteRepeatFreq,
    interval,
    ...(weekdays && weekdays.length > 0 ? { weekdays } : {}),
    ...(monthDay !== undefined ? { monthDay } : {}),
    ...(until ? { until } : {}),
    ...(label ? { label } : {})
  }
}

export function normalizeNotes(raw: unknown): NoteItem[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const seen = new Set<string>()
  const out: NoteItem[] = []
  const fallbackIso = new Date().toISOString()
  for (const item of raw) {
    if (!isRecord(item)) continue
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (!id || seen.has(id)) continue
    seen.add(id)
    const repeatRule = normalizeNoteRepeatRule(item.repeatRule)
    const createdAt = typeof item.createdAt === 'string' ? item.createdAt : fallbackIso
    const updatedAt = typeof item.updatedAt === 'string' ? item.updatedAt : createdAt
    const note: NoteItem = {
      id,
      title: typeof item.title === 'string' ? item.title : '',
      body: typeof item.body === 'string' ? item.body : '',
      done: Boolean(item.done),
      pinned: Boolean(item.pinned),
      starred: Boolean(item.starred),
      createdAt,
      updatedAt,
      ...(typeof item.pinnedAt === 'string' ? { pinnedAt: item.pinnedAt } : {}),
      ...(isValidCalendarDateKey(item.dueDate) ? { dueDate: item.dueDate } : {}),
      ...(isValidTimeMin(item.dueTimeMin) ? { dueTimeMin: item.dueTimeMin } : {}),
      ...(repeatRule ? { repeatRule } : {}),
      ...(typeof item.snoozedUntil === 'string' && item.snoozedUntil.trim()
        ? { snoozedUntil: item.snoozedUntil }
        : {}),
      ...(typeof item.categoryId === 'string' && item.categoryId.trim()
        ? { categoryId: item.categoryId.trim() }
        : {}),
      ...(typeof item.doneAt === 'string' ? { doneAt: item.doneAt } : {})
    }
    out.push(note)
  }
  return out.length > 0 ? out : undefined
}

export function sortNotes(notes: readonly NoteItem[]): NoteItem[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    if (a.pinned && b.pinned) {
      const pinDiff = (b.pinnedAt ?? b.updatedAt).localeCompare(a.pinnedAt ?? a.updatedAt)
      if (pinDiff !== 0) return pinDiff
    }
    if (a.done !== b.done) return a.done ? 1 : -1
    const updDiff = b.updatedAt.localeCompare(a.updatedAt)
    if (updDiff !== 0) return updDiff
    const createdDiff = b.createdAt.localeCompare(a.createdAt)
    if (createdDiff !== 0) return createdDiff
    return a.id.localeCompare(b.id)
  })
}

export function isNoteSnoozed(note: Pick<NoteItem, 'snoozedUntil'>, nowMs: number = Date.now()): boolean {
  if (!note.snoozedUntil) return false
  const untilMs = Date.parse(note.snoozedUntil)
  return Number.isFinite(untilMs) && untilMs > nowMs
}

export function localDateKeyOfIso(iso: string | undefined): string | null {
  if (!iso) return null
  const parsed = new Date(iso)
  if (!Number.isFinite(parsed.getTime())) return null
  return dateKey(parsed)
}

export function selectWeekNotes(
  notes: readonly NoteItem[] | undefined,
  weekStart: string,
  weekEnd: string
): NoteItem[] {
  if (!notes || notes.length === 0) return []
  const inRange = (key: string | null | undefined): boolean =>
    Boolean(key && key >= weekStart && key <= weekEnd)
  return sortNotes(
    notes.filter(
      (note) =>
        inRange(note.dueDate) ||
        inRange(localDateKeyOfIso(note.doneAt)) ||
        inRange(localDateKeyOfIso(note.createdAt)) ||
        inRange(localDateKeyOfIso(note.updatedAt))
    )
  )
}

function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate()
}

export function computeNextRepeatDate(dueDate: string, rule: NoteRepeatRule): string | null {
  if (!isValidCalendarDateKey(dueDate)) return null
  const base = parseDateKey(dueDate)
  let next: Date

  if (rule.freq === 'daily') {
    next = addDays(base, rule.interval)
  } else if (rule.freq === 'weekly') {
    const weekdays = rule.weekdays && rule.weekdays.length > 0 ? [...rule.weekdays].sort((a, b) => a - b) : null
    if (!weekdays) {
      next = addDays(base, rule.interval * 7)
    } else {
      const currentIsoDay = base.getDay() === 0 ? 7 : base.getDay()
      const laterInSameWeek = weekdays.find((day) => day > currentIsoDay)
      if (laterInSameWeek !== undefined) {
        next = addDays(base, laterInSameWeek - currentIsoDay)
      } else {
        const daysToNextCycleMonday = 7 - currentIsoDay + 1 + (rule.interval - 1) * 7
        next = addDays(base, daysToNextCycleMonday + (weekdays[0] - 1))
      }
    }
  } else if (rule.freq === 'monthly') {
    const totalMonths = base.getFullYear() * 12 + base.getMonth() + rule.interval
    const nextYear = Math.floor(totalMonths / 12)
    const nextMonth = totalMonths % 12
    const desiredDay = rule.monthDay ?? base.getDate()
    const clampedDay = Math.min(desiredDay, daysInMonth(nextYear, nextMonth))
    next = new Date(nextYear, nextMonth, clampedDay)
  } else {
    const nextYear = base.getFullYear() + rule.interval
    const month = base.getMonth()
    const clampedDay = Math.min(base.getDate(), daysInMonth(nextYear, month))
    next = new Date(nextYear, month, clampedDay)
  }

  const nextKey = dateKey(next)
  if (rule.until && nextKey > rule.until) return null
  return nextKey
}
