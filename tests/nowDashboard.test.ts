import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { defaultData } from '../src/shared/defaults'
import { ensureLedgerDays } from '../src/shared/money'
import { formatBalanceGaugePercent } from '../src/renderer/src/components/mine/BalanceWidget'
import { CLOCK_FONTS, useNowPrefsStore } from '../src/renderer/src/lib/nowPrefs'
import { splitClockDigits } from '../src/renderer/src/components/now/NowClockCard'
import { collectCalendarMarkerDates } from '../src/renderer/src/components/now/NowDateCalendarCard'
import { computeNowMetricSlides } from '../src/renderer/src/components/now/NowMetricsCarousel'
import { formatCountdownBadge } from '../src/renderer/src/components/now/NowMottoCountdownCard'
import { buildNowSmartReminders } from '../src/renderer/src/components/now/NowRemindersStack'
import { formatDayTideCopy } from '../src/renderer/src/components/now/NowTideProgressCard'
import {
  buildCycleSectorPath,
  computePomodoroRingGeometry,
  formatPomodoroTime,
  pomodoroDurationTotalMs
} from '../src/renderer/src/components/now/PomodoroFocusView'

describe('NowPage Dashboard & Dual-Mode Pomodoro Helpers', () => {
  it('splits clock digits into fixed 2-char pairs with zero padding', () => {
    const d = new Date(2026, 11, 30, 7, 5, 9)
    const parts = splitClockDigits(d)
    expect(parts.hh).toEqual(['0', '7'])
    expect(parts.mm).toEqual(['0', '5'])
    expect(parts.ss).toEqual(['0', '9'])
    expect(parts.formatted).toBe('07:05:09')
  })

  it('cycles clock font preference across all 4 fonts', () => {
    const store = useNowPrefsStore.getState()
    store.setClockFont('mono')
    const visited: string[] = [useNowPrefsStore.getState().clockFont]
    for (let i = 0; i < CLOCK_FONTS.length; i += 1) {
      useNowPrefsStore.getState().cycleClockFont()
      visited.push(useNowPrefsStore.getState().clockFont)
    }
    expect(visited.slice(0, 4)).toEqual(['mono', 'editorial', 'rounded', 'pixel'])
    expect(visited[4]).toBe('mono')
  })

  it('computes Pomodoro ring geometry and endpoint dot at 0%, 25%, 50%, 100%', () => {
    const r0 = computePomodoroRingGeometry(0)
    expect(r0.dashOffset).toBeCloseTo(r0.circumference, 4)
    expect(r0.dotX).toBeCloseTo(120, 3)
    expect(r0.dotY).toBeCloseTo(16, 3) // 12 o'clock: 120 - 104

    const r25 = computePomodoroRingGeometry(0.25)
    expect(r25.dotX).toBeCloseTo(224, 3) // 3 o'clock: 120 + 104
    expect(r25.dotY).toBeCloseTo(120, 3)

    const r50 = computePomodoroRingGeometry(0.5)
    expect(r50.dotX).toBeCloseTo(120, 3)
    expect(r50.dotY).toBeCloseTo(224, 3) // 6 o'clock

    const r100 = computePomodoroRingGeometry(1)
    expect(r100.dashOffset).toBeCloseTo(0, 4)
  })

  it('formats Pomodoro countdown time and builds cycle sector paths cleanly', () => {
    expect(formatPomodoroTime(25 * 60_000)).toBe('25:00')
    expect(formatPomodoroTime(61_100)).toBe('01:02') // ceil to next second
    expect(formatPomodoroTime(0)).toBe('00:00')
    expect(formatPomodoroTime(-500)).toBe('00:00')

    expect(buildCycleSectorPath(0)).toBe('')
    expect(buildCycleSectorPath(0.25)).toContain('A 5 5 0 0 1')
    expect(buildCycleSectorPath(0.75)).toContain('A 5 5 0 1 1')
    expect(buildCycleSectorPath(1)).toContain('Z')

    expect(pomodoroDurationTotalMs('work', 25, 5, 15, 0)).toBe(25 * 60_000)
    expect(pomodoroDurationTotalMs('rest', 25, 5, 15, 2)).toBe(5 * 60_000)
    expect(pomodoroDurationTotalMs('rest', 25, 5, 15, 4)).toBe(15 * 60_000)
  })

  it('formats 07:00-24:00 day tide copy across before/active/after phases', () => {
    const before = formatDayTideCopy(new Date(2026, 11, 30, 6, 15, 0))
    expect(before.percent).toBe(0)
    expect(before.phaseLabel).toContain('07:00')

    const mid = formatDayTideCopy(new Date(2026, 11, 30, 15, 30, 0))
    expect(mid.percent).toBeCloseTo(50, 1)
    expect(mid.remainingLabel).toContain('8 小时 30 分')

    const late = formatDayTideCopy(new Date(2026, 11, 30, 23, 59, 0))
    expect(late.percent).toBeGreaterThan(99)
    expect(late.percent).toBeLessThanOrEqual(100)
  })

  it('computes the 3 Now metrics slides (today plan, active backlog, quadrant)', () => {
    const data = defaultData()
    data.weekEvents = [
      {
        id: 'w1',
        title: '晨会',
        date: '2026-12-30',
        color: '#4DA3FF',
        remark: '',
        startMin: 540,
        endMin: 600,
        quadrant: 1,
        showInQuadrant: false,
        createdAt: '2026-12-30T00:00:00Z'
      },
      {
        id: 'w2',
        title: '昨日事件',
        date: '2026-12-29',
        color: '#4DA3FF',
        remark: '',
        startMin: 540,
        endMin: 600,
        quadrant: 2,
        showInQuadrant: false,
        createdAt: '2026-12-29T00:00:00Z'
      }
    ]
    data.commitments = [
      {
        id: 'c1',
        quadrantEventId: 'q1',
        title: '周报',
        quadrant: 1,
        scope: 'week',
        startDate: '2026-12-28',
        endDate: '2027-01-03',
        timeZone: 'Asia/Shanghai',
        createdAt: '2026-12-28T00:00:00Z'
      },
      {
        id: 'c2',
        quadrantEventId: 'q2',
        title: '已取消',
        quadrant: 2,
        scope: 'week',
        startDate: '2026-12-28',
        endDate: '2027-01-03',
        timeZone: 'Asia/Shanghai',
        createdAt: '2026-12-28T00:00:00Z',
        canceledAt: '2026-12-29T00:00:00Z'
      }
    ]
    data.events = [
      { id: 'q1', text: '架构评审', remark: '', quadrant: 1, x: 0.2, y: 0.2, width: 120, createdAt: '2026-12-30T00:00:00Z' },
      { id: 'q2', text: '技术调研', remark: '', quadrant: 2, x: 0.6, y: 0.3, width: 120, createdAt: '2026-12-30T00:00:00Z' }
    ]

    const slides = computeNowMetricSlides(data, '2026-12-30')
    expect(slides.map((s) => s.id)).toEqual(['today-plan', 'backlog', 'quadrant'])
    expect(slides.map((s) => s.shortLabel)).toEqual(['今日计划', '待排事项', '四象限'])
    expect(slides[0].count).toBe(1)
    expect(slides[1].count).toBe(1)
    expect(slides[2].count).toBe(2)
  })

  it('formats Mine BalanceWidget gauge percentages accurately without 2.5% -> 3% distortion', () => {
    expect(formatBalanceGaugePercent(0)).toBe('0')
    expect(formatBalanceGaugePercent(-5)).toBe('0')
    expect(formatBalanceGaugePercent(2)).toBe('2')
    expect(formatBalanceGaugePercent(2.5)).toBe('2.5') // e.g. -0.25 LT out of 10 LT
    expect(formatBalanceGaugePercent(9.94)).toBe('9.9')
    expect(formatBalanceGaugePercent(25.4)).toBe('25')
    expect(formatBalanceGaugePercent(105)).toBe('105')
  })

  it('builds dynamic smart reminders and respects review saved week and snooze map', () => {
    const data = defaultData()
    // 2026-12-27 is Sunday (week starts Monday 2026-12-21)
    const sunday = new Date(2026, 11, 27, 10, 0, 0)
    data.weekEvents = [
      {
        id: 'w1',
        title: '周日整理',
        date: '2026-12-27',
        color: '#4DA3FF',
        remark: '',
        startMin: 660, // 11:00
        endMin: 720,
        quadrant: 2,
        showInQuadrant: false,
        createdAt: '2026-12-27T00:00:00Z'
      }
    ]
    const baseMoney = {
      ...data.money!,
      enabled: true,
      enabledDate: '2026-12-25',
      days: []
    }
    data.money = ensureLedgerDays(baseMoney, '2026-12-27')

    const active = buildNowSmartReminders(data, sunday, {})
    expect(active.map((r) => r.id)).toEqual(['today-timeline', 'sunday-review', 'daily-settle'])
    expect(active[0].subtitle).toContain('11:00')

    // Snoozing sunday-review & marking review saved hides it
    const snoozed = buildNowSmartReminders(data, sunday, {
      'sunday-review': new Date(sunday.getTime() + 3_600_000).toISOString(),
      'daily-settle': new Date(sunday.getTime() + 3_600_000).toISOString()
    })
    expect(snoozed.map((r) => r.id)).toEqual(['today-timeline'])

    data.nowDashboard = {
      motto: 'keep going',
      countdowns: [],
      lastReviewSavedWeek: '2026-12-21'
    }
    const saved = buildNowSmartReminders(data, sunday, {})
    expect(saved.map((r) => r.id)).toEqual(['today-timeline', 'daily-settle'])
  })

  it('collects calendar marker dates and formats countdown badges', () => {
    const markers = collectCalendarMarkerDates(
      [{ date: '2026-12-30' }],
      [
        { startDate: '2026-12-28', endDate: '2027-01-03' },
        { startDate: '2026-12-01', endDate: '2026-12-02', canceledAt: '2026-12-01' }
      ],
      [{ targetDate: '2027-01-15' }],
      ['2026-12-31']
    )
    expect(markers.has('2026-12-30')).toBe(true)
    expect(markers.has('2026-12-31')).toBe(true)
    expect(markers.has('2026-12-28')).toBe(true)
    expect(markers.has('2027-01-15')).toBe(true)
    expect(markers.has('2026-12-01')).toBe(false)

    expect(formatCountdownBadge(0)).toEqual({ text: '就是今天', tone: 'today' })
    expect(formatCountdownBadge(5)).toEqual({ text: '还有 5 天', tone: 'future' })
    expect(formatCountdownBadge(-3)).toEqual({ text: '已过 3 天', tone: 'past' })
  })

  it('preserves GoalsPage tutorial anchors, removes old review banner, and obeys hard CSS invariants', () => {
    const root = path.resolve(__dirname, '..')
    const goalsTsx = fs.readFileSync(path.join(root, 'src/renderer/src/pages/GoalsPage.tsx'), 'utf8')
    expect(goalsTsx).not.toContain('goals-review-banner')
    expect(goalsTsx).not.toContain('goals-review-overlay')
    expect(goalsTsx).toContain('tutorial-goal-open-btn')
    expect(goalsTsx).toContain('tutorial-subtask-check')
    expect(goalsTsx).toContain('tutorial-subtask-locked')
    expect(goalsTsx).toContain('goal-add-group-btn')
    expect(goalsTsx).toContain('SwipeActions')
    expect(goalsTsx).toContain('pushUndo')

    for (const rel of [
      'src/renderer/src/components/now/now.css',
      'src/renderer/src/styles/theme/goals.css'
    ]) {
      const css = fs.readFileSync(path.join(root, rel), 'utf8')
      expect(css).not.toContain('100dvh')
      expect(/backdrop-filter\s*:[^;\n]*url\(/i.test(css)).toBe(false)
    }

    const clockTsx = fs.readFileSync(path.join(root, 'src/renderer/src/components/now/NowClockCard.tsx'), 'utf8')
    expect(clockTsx).not.toContain('now-clock-fonts')
    expect(clockTsx).toContain('MATRIX_GLYPHS')
    expect(clockTsx).toContain('ROUNDED_DIGIT_PATHS')

    // Verify polish invariants:
    // 1. Now header removed & FullscreenToggleButton restored in corner strip
    const nowTsx = fs.readFileSync(path.join(root, 'src/renderer/src/pages/NowPage.tsx'), 'utf8')
    expect(nowTsx).not.toContain('now-page-header')
    expect(nowTsx).toContain('FullscreenToggleButton')

    // 2. Desktop titlebar offsets FullscreenFrame overlay so Pomodoro & Fullscreen Now are never clipped
    const titlebarCss = fs.readFileSync(path.join(root, 'src/renderer/src/styles/desktop-titlebar.css'), 'utf8')
    expect(titlebarCss).toContain('html[data-desktop-titlebar] .dawn-fs-overlay')

    // 3. Zero red in PomodoroFocusView & now.css + DawnSignal + light frost disc + cycle lock integrated
    const nowCss = fs.readFileSync(path.join(root, 'src/renderer/src/components/now/now.css'), 'utf8')
    for (const redHex of ['#ff634d', '#f1473d', '#d83245', '#e83d46']) {
      expect(nowCss.toLowerCase()).not.toContain(redHex)
    }
    const pomoTsx = fs.readFileSync(path.join(root, 'src/renderer/src/components/now/PomodoroFocusView.tsx'), 'utf8')
    expect(pomoTsx).toContain('DawnSignal')
    expect(pomoTsx).toContain('now-pomo-dark-glow')
    expect(pomoTsx).toContain('now-pomo-light-frost-disc')
    expect(pomoTsx).toContain('cyclesTotal')
    expect(pomoTsx).toContain('isTimeLocked')

    // 5 & 6. Notes single checkmark + explicit multi-select + @formkit/auto-animate + mobile-only RewindUndo + desktop ConfirmDialog
    const notesListTsx = fs.readFileSync(path.join(root, 'src/renderer/src/components/notes/NotesList.tsx'), 'utf8')
    expect(notesListTsx).not.toContain('SwipeCheck')
    expect(notesListTsx).toContain('multiSelectMode')
    expect(notesListTsx).toContain('ConfirmDialog')
    expect(notesListTsx).toContain('useAutoAnimate')

    const appTsx = fs.readFileSync(path.join(root, 'src/renderer/src/App.tsx'), 'utf8')
    expect(appTsx).toContain('isMobile && undoEntry')
  })
})
