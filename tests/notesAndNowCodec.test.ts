import { describe, expect, it } from 'vitest'
import { parseData, serializeData } from '../src/main/dataCodec'
import { decodeAppData, validAppData } from '../src/shared/appDataCodec'
import { formatBackupSummary, parseBackupJson, serializeBackupJson, summarizeBackupData } from '../src/shared/backupData'
import { defaultData, isEmptyData } from '../src/shared/defaults'
import {
  computeNextRepeatDate,
  isNoteSnoozed,
  selectWeekNotes,
  sortNotes,
  validNoteItem,
  type NoteItem
} from '../src/shared/notes'
import {
  buildContributionMapDays,
  computeDayTideProgress,
  daysUntilCountdown,
  shouldShowSundayReviewReminder
} from '../src/shared/nowDashboard'
import type { AppData } from '../src/shared/types'

describe('computeDayTideProgress (strict 07:00–24:00)', () => {
  it('returns 0% before 07:00 (including 00:00 and 06:59:59)', () => {
    const midnight = computeDayTideProgress(new Date(2026, 11, 30, 0, 0, 0))
    expect(midnight).toMatchObject({ ratio: 0, percent: 0, phase: 'before', minutesElapsed: 0, totalMinutes: 1020 })

    const justBeforeSeven = computeDayTideProgress(new Date(2026, 11, 30, 6, 59, 59))
    expect(justBeforeSeven).toMatchObject({ ratio: 0, percent: 0, phase: 'before', minutesElapsed: 0 })
  })

  it('starts at 0% active at 07:00:00 and reaches exact 50% at 15:30:00', () => {
    const atSeven = computeDayTideProgress(new Date(2026, 11, 30, 7, 0, 0))
    expect(atSeven).toMatchObject({ ratio: 0, percent: 0, phase: 'active', minutesElapsed: 0 })

    const midpoint = computeDayTideProgress(new Date(2026, 11, 30, 15, 30, 0))
    expect(midpoint.phase).toBe('active')
    expect(midpoint.minutesElapsed).toBe(510)
    expect(midpoint.ratio).toBeCloseTo(0.5, 6)
    expect(midpoint.percent).toBe(50)
  })

  it('approaches 100% at 23:59:59 and clamps to 100% at/after 24:00', () => {
    const almostEnd = computeDayTideProgress(new Date(2026, 11, 30, 23, 59, 59))
    expect(almostEnd.phase).toBe('active')
    expect(almostEnd.ratio).toBeGreaterThan(0.999)
    expect(almostEnd.ratio).toBeLessThan(1)
    expect(almostEnd.percent).toBe(100)

    const atTwentyFour = computeDayTideProgress(24 * 60)
    expect(atTwentyFour).toMatchObject({ ratio: 1, percent: 100, phase: 'after', minutesElapsed: 1020 })

    const pastTwentyFour = computeDayTideProgress(25 * 60)
    expect(pastTwentyFour).toMatchObject({ ratio: 1, percent: 100, phase: 'after', minutesElapsed: 1020 })
  })
})

describe('nowDashboard helpers (Sunday reminder, countdowns, contribution map)', () => {
  it('shows Sunday review reminder only on Sunday when this week review is unsaved', () => {
    // 2026-12-27 is Sunday, Monday of that week is 2026-12-21
    const sunday = new Date(2026, 11, 27, 18, 0, 0)
    const saturday = new Date(2026, 11, 26, 18, 0, 0)
    const monday = new Date(2026, 11, 28, 18, 0, 0)

    expect(shouldShowSundayReviewReminder(saturday, undefined)).toBe(false)
    expect(shouldShowSundayReviewReminder(monday, undefined)).toBe(false)
    expect(shouldShowSundayReviewReminder(sunday, undefined)).toBe(true)
    expect(shouldShowSundayReviewReminder(sunday, '2026-12-14')).toBe(true)
    expect(shouldShowSundayReviewReminder(sunday, '2026-12-21')).toBe(false)
    expect(shouldShowSundayReviewReminder(sunday, undefined, true)).toBe(false)
  })

  it('computes signed calendar days until countdown', () => {
    expect(daysUntilCountdown('2027-01-10', '2026-12-30')).toBe(11)
    expect(daysUntilCountdown('2026-12-30', '2026-12-30')).toBe(0)
    expect(daysUntilCountdown('2026-12-28', '2026-12-30')).toBe(-2)
  })

  it('builds contribution heatmap across events, notes, and focus sessions even when money is disabled', () => {
    const data: AppData = {
      ...defaultData(),
      weekEvents: [
        {
          id: 'we-1',
          date: '2026-12-30',
          title: '数学复习',
          color: '#8AB4F8',
          quadrant: 1,
          startMin: 540,
          endMin: 660,
          remark: '',
          showInQuadrant: false,
          createdAt: '2026-12-30T01:00:00.000Z'
        }
      ],
      notes: [
        {
          id: 'n-1',
          title: '整理错题',
          body: '',
          done: true,
          pinned: false,
          starred: false,
          createdAt: '2026-12-29T08:00:00.000Z',
          updatedAt: '2026-12-30T08:00:00.000Z',
          doneAt: new Date(2026, 11, 30, 10, 0, 0).toISOString()
        }
      ],
      nowDashboard: {
        focusSessionsByDay: {
          '2026-12-30': 4,
          '2026-12-28': 2
        }
      }
    }
    const cells = buildContributionMapDays(data, '2026-12-30', 7)
    expect(cells).toHaveLength(7)
    expect(cells[0].date).toBe('2026-12-24')
    const todayCell = cells.at(-1)!
    expect(todayCell.date).toBe('2026-12-30')
    expect(todayCell.breakdown).toEqual({ events: 1, completed: 0, notes: 1, focus: 4 })
    expect(todayCell.count).toBe(6)
    expect(todayCell.level).toBe(3)
    const dec28 = cells.find((c) => c.date === '2026-12-28')!
    expect(dec28.count).toBe(2)
    expect(dec28.level).toBe(1)
  })
})

describe('notes domain helpers (sort, repeat-rule, snooze, weekly filter)', () => {
  it('sorts pinned first by pinnedAt desc, then active before done, then updatedAt desc', () => {
    const base = { body: '', starred: false, createdAt: '2026-12-28T00:00:00.000Z' }
    const list: NoteItem[] = [
      { ...base, id: 'done-1', title: 'd', done: true, pinned: false, updatedAt: '2026-12-30T10:00:00.000Z' },
      { ...base, id: 'pin-old', title: 'p1', done: false, pinned: true, pinnedAt: '2026-12-29T08:00:00.000Z', updatedAt: '2026-12-29T08:00:00.000Z' },
      { ...base, id: 'act-new', title: 'a2', done: false, pinned: false, updatedAt: '2026-12-30T09:00:00.000Z' },
      { ...base, id: 'pin-new', title: 'p2', done: false, pinned: true, pinnedAt: '2026-12-30T08:00:00.000Z', updatedAt: '2026-12-28T08:00:00.000Z' },
      { ...base, id: 'act-old', title: 'a1', done: false, pinned: false, updatedAt: '2026-12-29T09:00:00.000Z' }
    ]
    expect(sortNotes(list).map((n) => n.id)).toEqual(['pin-new', 'pin-old', 'act-new', 'act-old', 'done-1'])
  })

  it('computes next repeat occurrences across daily, weekly, monthly clamping, yearly, and until cap', () => {
    expect(computeNextRepeatDate('2026-12-30', { freq: 'daily', interval: 2 })).toBe('2027-01-01')
    // 2026-12-30 is Wednesday (ISO 3); weekdays [1, 3, 5] -> next is Friday 2027-01-01
    expect(computeNextRepeatDate('2026-12-30', { freq: 'weekly', interval: 1, weekdays: [1, 3, 5] })).toBe('2027-01-01')
    // From Friday (5) with interval 2 and weekdays [1, 3, 5] -> skip 1 week, Monday 2027-01-11
    expect(computeNextRepeatDate('2027-01-01', { freq: 'weekly', interval: 2, weekdays: [1, 3, 5] })).toBe('2027-01-11')
    // Monthly clamping Jan 31 -> Feb 28
    expect(computeNextRepeatDate('2026-01-31', { freq: 'monthly', interval: 1, monthDay: 31 })).toBe('2026-02-28')
    // Yearly leap-day clamping 2024-02-29 -> 2025-02-28
    expect(computeNextRepeatDate('2024-02-29', { freq: 'yearly', interval: 1 })).toBe('2025-02-28')
    // Until cap
    expect(computeNextRepeatDate('2026-12-30', { freq: 'daily', interval: 3, until: '2027-01-01' })).toBeNull()
  })

  it('detects active snooze and selects current week notes for review', () => {
    const nowMs = Date.parse('2026-12-30T10:00:00.000Z')
    expect(isNoteSnoozed({ snoozedUntil: '2026-12-30T11:00:00.000Z' }, nowMs)).toBe(true)
    expect(isNoteSnoozed({ snoozedUntil: '2026-12-30T09:00:00.000Z' }, nowMs)).toBe(false)

    const notes: NoteItem[] = [
      {
        id: 'in-week-due',
        title: '本周截止',
        body: '',
        done: false,
        pinned: false,
        starred: true,
        dueDate: '2026-12-31',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z'
      },
      {
        id: 'out-of-week',
        title: '旧随记',
        body: '',
        done: false,
        pinned: false,
        starred: false,
        dueDate: '2026-12-10',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z'
      }
    ]
    expect(selectWeekNotes(notes, '2026-12-28', '2027-01-03').map((n) => n.id)).toEqual(['in-week-due'])
  })
})

describe('backward-compatible AppData v2/v3 codec & backup sync for notes + nowDashboard', () => {
  const sampleNote: NoteItem = {
    id: 'note-1',
    title: '周五交实验报告',
    body: '附带误差分析图表',
    done: false,
    pinned: true,
    starred: true,
    pinnedAt: '2026-12-30T08:00:00.000Z',
    dueDate: '2027-01-01',
    dueTimeMin: 18 * 60 + 30,
    repeatRule: { freq: 'weekly', interval: 1, weekdays: [5], label: '每周五' },
    snoozedUntil: '2026-12-31T01:00:00.000Z',
    categoryId: 'study',
    createdAt: '2026-12-30T07:30:00.000Z',
    updatedAt: '2026-12-30T08:00:00.000Z'
  }

  it('round-trips notes and nowDashboard cleanly on both v2 and v3 across shared and desktop codecs', () => {
    const v2: AppData = {
      ...defaultData(),
      version: 2,
      notes: [sampleNote],
      nowDashboard: {
        motto: '日拱一卒',
        countdowns: [{ id: 'cd-1', title: '期末考试', targetDate: '2027-01-15' }],
        lastReviewSavedWeek: '2026-12-21',
        focusSessionsByDay: { '2026-12-30': 3 }
      }
    }
    expect(validAppData(v2)).toBe(true)
    expect(decodeAppData(JSON.parse(serializeData(v2)))).toEqual({ kind: 'ready', data: v2 })
    expect(parseData(serializeData(v2))).toEqual(v2)

    const v3: AppData = { ...v2, version: 3 }
    expect(validAppData(v3)).toBe(true)
    expect(decodeAppData(JSON.parse(serializeData(v3)))).toEqual({ kind: 'ready', data: v3 })
    expect(parseData(serializeData(v3))).toEqual(v3)
  })

  it('updates isEmptyData and backup summary accurately without changing defaultData()', () => {
    expect(isEmptyData(defaultData())).toBe(true)
    expect(isEmptyData({ ...defaultData(), notes: [sampleNote] })).toBe(false)
    expect(isEmptyData({ ...defaultData(), nowDashboard: { motto: '保持清醒' } })).toBe(false)
    expect(isEmptyData({ ...defaultData(), nowDashboard: { countdowns: [{ id: 'c1', title: '答辩', targetDate: '2027-06-01' }] } })).toBe(false)
    expect(isEmptyData({ ...defaultData(), nowDashboard: { focusSessionsByDay: { '2026-12-30': 1 } } })).toBe(false)

    const withNotes: AppData = { ...defaultData(), notes: [sampleNote] }
    const summary = summarizeBackupData(withNotes)
    expect(summary.notes).toBe(1)
    expect(formatBackupSummary(summary)).toContain('随记 1')
    expect(formatBackupSummary(summarizeBackupData(defaultData()))).not.toContain('随记')
    const parsed = parseBackupJson(serializeBackupJson(withNotes))
    expect(parsed.ok).toBe(true)
  })

  it('rejects invalid notes/nowDashboard in validAppData and preserves valid entries in recovery preview', () => {
    expect(validNoteItem({ ...sampleNote, dueDate: '2026-02-31' })).toBe(false)
    expect(validNoteItem({ ...sampleNote, dueTimeMin: 1440 })).toBe(false)

    const damaged = {
      ...defaultData(),
      notes: [sampleNote, { ...sampleNote, id: 'note-1', title: '重复id' }],
      nowDashboard: { motto: '有效座右铭', focusSessionsByDay: { 'bad-date': 1 } }
    }
    expect(validAppData(damaged)).toBe(false)
    const decoded = decodeAppData(damaged)
    expect(decoded.kind).toBe('recovery')
    expect(decoded.data.notes).toHaveLength(1)
    expect(decoded.data.nowDashboard?.motto).toBe('有效座右铭')
    expect(decoded.data.nowDashboard?.focusSessionsByDay).toBeUndefined()
  })
})
