import type { LocalNotificationDescriptor, LocalNotificationSchema } from '@capacitor/local-notifications'
import { pad2 } from '../../../shared/dateKey'
import { ensureLedgerDays, pendingDays } from '../../../shared/money'
import { courseOccurrences, type Timetable } from '../../../shared/timetable'
import type { AppData } from '../../../shared/types'

const PLANNER_REMINDER_SOURCE = 'quadrant-planner'
const DAY_MS = 86_400_000
const MINUTE_MS = 60_000
const REMINDER_LEAD_MS = 10 * MINUTE_MS
const REMINDER_WINDOW_MS = 14 * DAY_MS
const MAX_NOTIFICATION_ID = 2_147_483_647
const REMINDER_CHANNELS = {
  review: { id: 'quadrant-review', name: '周日复盘', importance: 4 },
  course: { id: 'quadrant-courses', name: '课前提醒', importance: 4 },
  schedule: { id: 'quadrant-schedule', name: '日程提醒', importance: 4 },
  'commitment-day': { id: 'quadrant-commitment-day', name: '日事项截止', importance: 4 },
  'commitment-week': { id: 'quadrant-commitment-week', name: '周事项截止', importance: 4 },
  settlement: { id: 'quadrant-settlement', name: '日结提醒', importance: 4 }
} as const

export const ANDROID_REMINDER_CHANNELS = Object.values(REMINDER_CHANNELS)

export type ScheduleReminderTiming = 'before10' | 'atStart'

export interface ReminderOptions {
  resident: boolean
  schedule: boolean
  scheduleTiming: ScheduleReminderTiming
  details: boolean
  settlement: boolean
  course: boolean
  review: boolean
  reviewTime: string
}

// Existing installations retain the ten-minute lead and opt in to extra notices.
export const DEFAULT_REMINDERS: ReminderOptions = {
  resident: false,
  schedule: true,
  scheduleTiming: 'before10',
  details: false,
  settlement: true,
  course: true,
  review: false,
  reviewTime: '20:00'
}

export function reminderOptions(
  raw: (Partial<ReminderOptions> & { atStart?: unknown }) = {}
): ReminderOptions {
  const result: ReminderOptions = { ...DEFAULT_REMINDERS }
  if (raw?.scheduleTiming === 'before10' || raw?.scheduleTiming === 'atStart') {
    result.scheduleTiming = raw.scheduleTiming
  } else if (raw?.atStart === true) {
    // Migrate legacy boolean toggle to mutually-exclusive timing mode.
    result.scheduleTiming = 'atStart'
  }
  for (const key of ['resident', 'schedule', 'details', 'settlement', 'course', 'review'] as const) {
    const value = raw?.[key]
    if (typeof value === 'boolean') result[key] = value
  }
  if (typeof raw?.reviewTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.reviewTime)) {
    result.reviewTime = raw.reviewTime
  }
  return result
}

export type AndroidReminderData = Pick<AppData, 'timetable' | 'weekEvents' | 'commitments' | 'money'>
export type ReminderKind = keyof typeof REMINDER_CHANNELS

export interface ReminderTarget {
  ownerId: string
  kind: ReminderKind
  occurrenceId: string
  date: string
  at: string
}

export interface Reminder extends ReminderTarget {
  title: string
  body: string
}

export interface NativeReminderPayload {
  id: number
  atMs: number
  title: string
  body: string
  channelId: string
  channelName: string
  extra: ReminderTarget & { source: string }
}

export interface ResidentTimelineItem {
  title: string
  startMs: number
  endMs: number
  startLabel: string
  endLabel: string
  kind: 'event' | 'course'
  location?: string
}

export interface ResidentSnapshotPayload {
  dayStartMin: number
  dayEndMin: number
  updatedAtMs: number
  todayItems: ResidentTimelineItem[]
  pendingCommitments: {
    total: number
    dayCount: number
    weekCount: number
    topTitles: string[]
  }
}

type PendingReminder = LocalNotificationDescriptor & Partial<Pick<LocalNotificationSchema, 'title' | 'body' | 'extra'>>

function calendarClock(formatter: Intl.DateTimeFormat, timestamp: number): string {
  const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]))
  return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

function wallTimeToUtc(formatter: Intl.DateTimeFormat, wallTime: string): number {
  const wallTimestamp = Date.parse(`${wallTime}:00Z`)
  if (!Number.isFinite(wallTimestamp)) return Number.POSITIVE_INFINITY
  // Read the offsets on both sides of a possible clock change. During a repeated
  // hour prefer the earlier arrival. A nonexistent local time has no candidate.
  const candidates = [wallTimestamp - DAY_MS, wallTimestamp, wallTimestamp + DAY_MS].map((sample) => {
    const offset = Date.parse(`${calendarClock(formatter, sample)}:00Z`) - sample
    return wallTimestamp - offset
  })
  return Math.min(...candidates.filter((candidate) => calendarClock(formatter, candidate) === wallTime))
}

function clockFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  })
}

function minuteClock(minutes: number): string {
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`
}

function reminderAt(timestamp: number, start: number): string | null {
  return timestamp > start && timestamp < start + REMINDER_WINDOW_MS ? new Date(timestamp).toISOString() : null
}

export function planAndroidCourseReminders(timetable: Timetable | undefined, ownerId: string, now: Date): Reminder[] {
  const term = timetable?.terms.find((item) => item.id === timetable.activeTermId)
  if (!term) return []

  const formatter = clockFormatter(term.timeZone)
  const start = now.getTime()
  const end = start + REMINDER_WINDOW_MS
  const from = calendarClock(formatter, start).slice(0, 10)
  const to = calendarClock(formatter, end + REMINDER_LEAD_MS).slice(0, 10)
  const reminders: Reminder[] = []
  for (const course of courseOccurrences(timetable, from, to)) {
    const clock = minuteClock(course.startMin)
    const at = reminderAt(wallTimeToUtc(formatter, `${course.date}T${clock}`) - REMINDER_LEAD_MS, start)
    if (!at) continue
    reminders.push({
      ownerId, kind: 'course', occurrenceId: course.id, date: course.date, at,
      title: course.title, body: [clock, course.location].filter(Boolean).join(' · ')
    })
  }
  return reminders
}

function nextCalendarDate(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10)
}

export function planAndroidReminders(
  data: AndroidReminderData,
  ownerId: string,
  now: Date,
  deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  preferences?: Partial<ReminderOptions> & { atStart?: unknown }
): Reminder[] {
  const options = reminderOptions(preferences)
  const reminders = options.course ? planAndroidCourseReminders(data.timetable, ownerId, now) : []
  const start = now.getTime()
  const formatters = new Map<string, Intl.DateTimeFormat>()
  const formatter = (timeZone: string): Intl.DateTimeFormat => {
    let result = formatters.get(timeZone)
    if (!result) {
      result = clockFormatter(timeZone)
      formatters.set(timeZone, result)
    }
    return result
  }

  const commitments = data.commitments ?? []
  const byId = new Map(commitments.map((item) => [item.id, item]))
  const searchableFrom = new Date(start - DAY_MS).toISOString().slice(0, 10)
  const searchableTo = new Date(start + REMINDER_WINDOW_MS + DAY_MS).toISOString().slice(0, 10)
  if (options.review) {
    const zone = formatter(deviceTimeZone)
    for (let date = searchableFrom; date <= searchableTo; date = nextCalendarDate(date)) {
      if (new Date(date).getUTCDay() !== 0) continue
      const at = reminderAt(wallTimeToUtc(zone, `${date}T${options.reviewTime}`), start)
      if (at) reminders.push({ ownerId, kind: 'review', occurrenceId: date, date, at,
        title: '周日复盘', body: '回顾本周计划，记录完成情况和感受。' })
    }
  }
  const scheduleLeadMs = options.scheduleTiming === 'atStart' ? 0 : REMINDER_LEAD_MS
  for (const event of options.schedule ? data.weekEvents : []) {
    if (event.date < searchableFrom || event.date > searchableTo) continue
    const binding = event.commitmentId ? byId.get(event.commitmentId) : undefined
    if (binding?.completion || binding?.canceledAt) continue
    const clock = minuteClock(event.startMin)
    const zone = formatter(binding?.timeZone ?? deviceTimeZone)
    const begins = wallTimeToUtc(zone, `${event.date}T${clock}`)
    const at = reminderAt(begins - scheduleLeadMs, start)
    if (!at) continue
    const body = options.details
      ? [`${clock}–${minuteClock(event.endMin)}`, event.remark.trim()].filter(Boolean).join(' · ')
      : scheduleLeadMs ? `${clock} 开始` : `${clock} 现在开始`
    reminders.push({
      ownerId,
      kind: 'schedule',
      occurrenceId: scheduleLeadMs ? event.id : `start:${event.id}`,
      date: event.date,
      at,
      title: scheduleLeadMs ? event.title : `现在开始 · ${event.title}`,
      body
    })
  }

  const deadlines = new Map<string, { reminder: Omit<Reminder, 'body'>; count: number }>()
  for (const item of commitments) {
    if (item.endDate < searchableFrom || item.endDate > searchableTo) continue
    if (item.completion || item.canceledAt) continue
    const date = item.endDate
    const clock = item.scope === 'day' ? '20:00' : '18:00'
    const at = reminderAt(wallTimeToUtc(formatter(item.timeZone), `${date}T${clock}`), start)
    if (!at) continue
    const occurrenceId = JSON.stringify([item.startDate, date, item.timeZone])
    const kind = item.scope === 'day' ? 'commitment-day' : 'commitment-week'
    const key = `${kind}:${occurrenceId}`
    const existing = deadlines.get(key)
    if (existing) existing.count += 1
    else deadlines.set(key, { count: 1, reminder: {
      ownerId, kind, occurrenceId, date, at, title: item.scope === 'day' ? '日事项今天到期' : '周事项今天到期'
    } })
  }
  for (const { reminder, count } of deadlines.values()) reminders.push({ ...reminder, body: `还有 ${count} 项未完成` })

  const money = data.money
  if (options.settlement && money?.enabled) {
    const zone = formatter(deviceTimeZone)
    const today = calendarClock(zone, start).slice(0, 10)
    for (const date of [today, nextCalendarDate(today)]) {
      const at = reminderAt(wallTimeToUtc(zone, `${date}T20:30`), start)
      if (!at) continue
      const due = pendingDays(ensureLedgerDays(money, date), date)
      if (!due.length) continue
      reminders.push({ ownerId, kind: 'settlement', occurrenceId: date, date, at, title: '日结提醒', body: `还有 ${due.length} 天待结算` })
      break
    }
  }
  return reminders.sort((a, b) => a.at.localeCompare(b.at))
}

export function buildResidentSnapshot(
  data: AndroidReminderData,
  now: Date,
  deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
): ResidentSnapshotPayload {
  const zone = clockFormatter(deviceTimeZone)
  const start = now.getTime()
  const today = calendarClock(zone, start).slice(0, 10)
  const tomorrow = nextCalendarDate(today)
  const items: ResidentTimelineItem[] = []

  const commitments = data.commitments ?? []
  const byId = new Map(commitments.map((item) => [item.id, item]))

  for (const event of data.weekEvents ?? []) {
    if (event.date !== today && event.date !== tomorrow) continue
    const binding = event.commitmentId ? byId.get(event.commitmentId) : undefined
    if (binding?.completion || binding?.canceledAt) continue
    const tz = binding?.timeZone ? clockFormatter(binding.timeZone) : zone
    const startLabel = minuteClock(event.startMin)
    const endLabel = minuteClock(Math.min(1439, Math.max(event.startMin + 1, event.endMin)))
    const startMs = wallTimeToUtc(tz, `${event.date}T${startLabel}`)
    const endMs =
      event.endMin >= 1440
        ? wallTimeToUtc(tz, `${nextCalendarDate(event.date)}T00:00`)
        : wallTimeToUtc(tz, `${event.date}T${endLabel}`)
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue
    items.push({
      title: event.title,
      startMs,
      endMs,
      startLabel,
      endLabel: event.endMin >= 1440 ? '24:00' : endLabel,
      kind: 'event'
    })
  }

  const term = data.timetable?.terms.find((item) => item.id === data.timetable?.activeTermId)
  if (data.timetable && term) {
    const courseZone = clockFormatter(term.timeZone)
    for (const course of courseOccurrences(data.timetable, today, tomorrow)) {
      const startLabel = minuteClock(course.startMin)
      const endLabel = minuteClock(Math.min(1439, Math.max(course.startMin + 1, course.endMin)))
      const startMs = wallTimeToUtc(courseZone, `${course.date}T${startLabel}`)
      const endMs = wallTimeToUtc(courseZone, `${course.date}T${endLabel}`)
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue
      items.push({
        title: course.title,
        startMs,
        endMs,
        startLabel,
        endLabel,
        kind: 'course',
        location: course.location || undefined
      })
    }
  }

  items.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)

  const activePending = commitments.filter((item) => {
    if (item.completion || item.canceledAt) return false
    return item.endDate >= today
  })
  const dayCount = activePending.filter((item) => item.scope === 'day').length
  const weekCount = activePending.filter((item) => item.scope === 'week').length
  const topTitles = activePending
    .slice()
    .sort((a, b) => (a.scope === b.scope ? a.endDate.localeCompare(b.endDate) : a.scope === 'day' ? -1 : 1))
    .slice(0, 3)
    .map((item) => item.title)

  return {
    dayStartMin: 420,
    dayEndMin: 1440,
    updatedAtMs: start,
    todayItems: items.slice(0, 24),
    pendingCommitments: {
      total: activePending.length,
      dayCount,
      weekCount,
      topTitles
    }
  }
}

export function buildNativeReminderPayloads(desired: readonly Reminder[]): NativeReminderPayload[] {
  const used = new Set<number>()
  const payloads: NativeReminderPayload[] = []
  for (const reminder of desired) {
    const atMs = Date.parse(reminder.at)
    if (!Number.isFinite(atMs)) continue
    const { title, body, ...target } = reminder
    const id = notificationId(reminderKey(target), used)
    used.add(id)
    const channel = REMINDER_CHANNELS[target.kind]
    payloads.push({
      id,
      atMs,
      title,
      body,
      channelId: channel.id,
      channelName: channel.name,
      extra: { source: PLANNER_REMINDER_SOURCE, ...target }
    })
  }
  return payloads
}

export function readAndroidReminderTarget(extra: unknown): ReminderTarget | null {
  if (!extra || typeof extra !== 'object') return null
  const { source, ownerId, kind, occurrenceId, date, at } = extra as Partial<ReminderTarget> & { source?: unknown }
  return source === PLANNER_REMINDER_SOURCE && typeof ownerId === 'string' && kind &&
    Object.hasOwn(REMINDER_CHANNELS, kind) && typeof occurrenceId === 'string' &&
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof at === 'string'
    ? { ownerId, kind, occurrenceId, date, at }
    : null
}

export function obsoleteAndroidReminderIds(notifications: readonly PendingReminder[], ownerId?: string): number[] {
  return notifications.flatMap((notification) => {
    const target = readAndroidReminderTarget(notification.extra)
    return target && target.ownerId !== ownerId ? [notification.id] : []
  })
}

function reminderKey(target: ReminderTarget): string {
  return JSON.stringify([target.ownerId, target.kind, target.occurrenceId])
}

function notificationId(key: string, used: Set<number>): number {
  let hash = 2_166_136_261
  for (let index = 0; index < key.length; index++) hash = Math.imul(hash ^ key.charCodeAt(index), 16_777_619)
  let id = ((hash >>> 0) % MAX_NOTIFICATION_ID) + 1
  while (used.has(id)) id = (id % MAX_NOTIFICATION_ID) + 1
  return id
}

export function reconcileAndroidReminders(desired: readonly Reminder[], pending: readonly PendingReminder[]): {
  cancel: LocalNotificationDescriptor[]
  schedule: LocalNotificationSchema[]
} {
  const cancel: LocalNotificationDescriptor[] = []
  const schedule: LocalNotificationSchema[] = []
  const known = new Map<string, { notification: PendingReminder; target: ReminderTarget }>()
  const used = new Set(pending.map((notification) => notification.id))
  for (const notification of pending) {
    const target = readAndroidReminderTarget(notification.extra)
    if (!target) continue
    const key = reminderKey(target)
    if (known.has(key)) cancel.push({ id: notification.id })
    else known.set(key, { notification, target })
  }

  for (const reminder of desired) {
    const key = reminderKey(reminder)
    const prior = known.get(key)
    known.delete(key)
    if (prior?.target.at === reminder.at && prior.target.date === reminder.date &&
      prior.notification.title === reminder.title && prior.notification.body === reminder.body) continue

    const id = prior?.notification.id ?? notificationId(key, used)
    used.add(id)
    if (prior) cancel.push({ id })
    const { title, body, ...target } = reminder
    schedule.push({
      id,
      title,
      body,
      schedule: { at: new Date(target.at), allowWhileIdle: true },
      isExactNotification: true,
      channelId: REMINDER_CHANNELS[target.kind].id,
      extra: { source: PLANNER_REMINDER_SOURCE, ...target }
    })
  }

  for (const { notification } of known.values()) cancel.push({ id: notification.id })
  return { cancel, schedule }
}
