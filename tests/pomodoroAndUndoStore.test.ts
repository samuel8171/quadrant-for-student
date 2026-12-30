import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { dateKey } from '../src/shared/dateKey'
import { defaultData } from '../src/shared/defaults'
import { NOW_PREFS_STORAGE_KEY, sanitizeNowPrefs, useNowPrefsStore } from '../src/renderer/src/lib/nowPrefs'
import { createTutorialData } from '../src/renderer/src/lib/tutorialFixtures'
import { resetSyncGate, useAppStore } from '../src/renderer/src/state/appStore'
import {
  DEFAULT_POMODORO_CYCLES,
  DEFAULT_POMODORO_LONG_REST_MIN,
  DEFAULT_POMODORO_REST_MIN,
  DEFAULT_POMODORO_WORK_MIN,
  POMODORO_STORAGE_KEY
} from '../src/renderer/src/state/slices/pomodoroSlice'

function installFakeStorage() {
  const map = new Map<string, string>()
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage
  const fake = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
    clear: () => { map.clear() }
  }
  ;(globalThis as { localStorage?: unknown }).localStorage = fake
  return {
    map,
    restore: () => {
      if (prevStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage
      else (globalThis as { localStorage?: unknown }).localStorage = prevStorage
    }
  }
}

function resetAppStore(): void {
  resetSyncGate()
  useAppStore.setState({
    data: defaultData(),
    page: 'now',
    notesTab: 'notes',
    pendingPage: null,
    pendingNotesTab: null,
    pendingReviewClose: false,
    reviewOpen: false,
    nowGoalsStackOpen: false,
    activeGoalId: null,
    reviewDraft: { completion: 0, quality: 0, stress: 0, text: '' },
    reviewEdit: { completion: 0, quality: 0, stress: 0, text: '' },
    tutorialSandbox: false,
    undoEntry: null,
    pomodoroMode: 'work',
    pomodoroStatus: 'idle',
    pomodoroWorkMin: DEFAULT_POMODORO_WORK_MIN,
    pomodoroRestMin: DEFAULT_POMODORO_REST_MIN,
    pomodoroLongRestMin: DEFAULT_POMODORO_LONG_REST_MIN,
    pomodoroCyclesTotal: DEFAULT_POMODORO_CYCLES,
    pomodoroCycleIndex: 0,
    pomodoroCompletedInCycle: 0,
    pomodoroRemainingMs: DEFAULT_POMODORO_WORK_MIN * 60_000,
    pomodoroTargetEndMs: null,
    pomodoroFullscreen: false,
    pomodoroTaskLabel: ''
  })
}

describe('Pomodoro 4-cycle state machine & timestamp drift resilience', () => {
  let env: ReturnType<typeof installFakeStorage>

  beforeEach(() => {
    env = installFakeStorage()
    resetAppStore()
  })

  afterEach(() => {
    env.restore()
  })

  it('survives pause/resume and timestamp jumps without drift across tab switches', () => {
    const t0 = Date.UTC(2026, 11, 30, 9, 0, 0)
    useAppStore.getState().startPomodoro(t0)
    expect(useAppStore.getState().pomodoroStatus).toBe('running')
    expect(useAppStore.getState().pomodoroTargetEndMs).toBe(t0 + 25 * 60_000)

    useAppStore.getState().requestPage('quadrant')
    expect(useAppStore.getState().page).toBe('quadrant')
    expect(useAppStore.getState().pomodoroStatus).toBe('running')

    useAppStore.getState().tickPomodoro(t0 + 10 * 60_000)
    expect(useAppStore.getState().pomodoroRemainingMs).toBe(15 * 60_000)

    useAppStore.getState().pausePomodoro(t0 + 12 * 60_000)
    expect(useAppStore.getState().pomodoroStatus).toBe('paused')
    expect(useAppStore.getState().pomodoroRemainingMs).toBe(13 * 60_000)
    expect(useAppStore.getState().pomodoroTargetEndMs).toBeNull()

    const tResume = t0 + 72 * 60_000
    useAppStore.getState().resumePomodoro(tResume)
    expect(useAppStore.getState().pomodoroStatus).toBe('running')
    expect(useAppStore.getState().pomodoroTargetEndMs).toBe(tResume + 13 * 60_000)

    const saved = JSON.parse(env.map.get(POMODORO_STORAGE_KEY) || '{}')
    expect(saved.status).toBe('running')
    expect(saved.targetEndMs).toBe(tResume + 13 * 60_000)
  })

  it('runs a full 4-node Work/Rest cycle, triggers long rest on 4th completion, and logs focus sessions', () => {
    const baseMs = new Date(2026, 11, 30, 10, 0, 0).getTime()
    const today = dateKey(new Date(baseMs))
    useAppStore.getState().setPomodoroDurations({ workMin: 1, restMin: 1, longRestMin: 3 })

    let clock = baseMs
    for (let i = 0; i < 4; i++) {
      expect(useAppStore.getState().pomodoroMode).toBe('work')
      expect(useAppStore.getState().pomodoroCycleIndex).toBe(i)
      useAppStore.getState().startPomodoro(clock)
      clock += 60_000
      useAppStore.getState().tickPomodoro(clock)

      const afterWork = useAppStore.getState()
      expect(afterWork.pomodoroMode).toBe('rest')
      expect(afterWork.pomodoroStatus).toBe('idle')
      expect(afterWork.pomodoroCompletedInCycle).toBe(i + 1)
      expect(afterWork.data.nowDashboard?.focusSessionsByDay?.[today]).toBe(i + 1)

      const expectedRestMs = (i === 3 ? 3 : 1) * 60_000
      expect(afterWork.pomodoroRemainingMs).toBe(expectedRestMs)

      useAppStore.getState().startPomodoro(clock)
      clock += expectedRestMs
      useAppStore.getState().tickPomodoro(clock)
    }

    expect(useAppStore.getState().pomodoroMode).toBe('work')
    expect(useAppStore.getState().pomodoroCycleIndex).toBe(0)
    expect(useAppStore.getState().pomodoroCompletedInCycle).toBe(0)
    expect(useAppStore.getState().pomodoroRemainingMs).toBe(60_000)
  })

  it('skipPomodoroPhase advances without logging a focus session and respects idle duration updates', () => {
    useAppStore.getState().setPomodoroDurations({ workMin: 40, restMin: 8 })
    expect(useAppStore.getState().pomodoroRemainingMs).toBe(40 * 60_000)

    useAppStore.getState().skipPomodoroPhase()
    expect(useAppStore.getState().pomodoroMode).toBe('rest')
    expect(useAppStore.getState().pomodoroRemainingMs).toBe(8 * 60_000)
    expect(useAppStore.getState().data.nowDashboard?.focusSessionsByDay).toBeUndefined()
  })

  it('supports configurable cyclesTotal and locks duration/cycle changes until reset once started', () => {
    useAppStore.getState().setPomodoroDurations({ workMin: 20, restMin: 4, cyclesTotal: 6 })
    expect(useAppStore.getState().pomodoroCyclesTotal).toBe(6)
    expect(useAppStore.getState().pomodoroWorkMin).toBe(20)

    const t0 = Date.UTC(2026, 11, 30, 14, 0, 0)
    useAppStore.getState().startPomodoro(t0)
    useAppStore.getState().tickPomodoro(t0 + 60_000)

    useAppStore.getState().setPomodoroDurations({ workMin: 50, cyclesTotal: 3 })
    expect(useAppStore.getState().pomodoroWorkMin).toBe(20)
    expect(useAppStore.getState().pomodoroCyclesTotal).toBe(6)

    useAppStore.getState().pausePomodoro(t0 + 120_000)
    useAppStore.getState().setPomodoroDurations({ workMin: 50, cyclesTotal: 3 })
    expect(useAppStore.getState().pomodoroWorkMin).toBe(20)
    expect(useAppStore.getState().pomodoroCyclesTotal).toBe(6)

    useAppStore.getState().resetPomodoro()
    useAppStore.getState().setPomodoroDurations({ workMin: 50, cyclesTotal: 3 })
    expect(useAppStore.getState().pomodoroWorkMin).toBe(50)
    expect(useAppStore.getState().pomodoroCyclesTotal).toBe(3)
    expect(useAppStore.getState().pomodoroRemainingMs).toBe(50 * 60_000)
  })
})

describe('Notes, NowDashboard, Navigation, and Undo + Sandbox isolation', () => {
  let env: ReturnType<typeof installFakeStorage>

  beforeEach(() => {
    env = installFakeStorage()
    resetAppStore()
  })

  afterEach(() => {
    env.restore()
  })

  it('supports Notes CRUD, pin/star/snooze/repeat advancement, batch updates, and rewind-undo restore', () => {
    const store = useAppStore.getState()
    const n1 = store.addNote({
      title: '每日背单词',
      dueDate: '2026-12-30',
      dueTimeMin: 8 * 60,
      repeatRule: { freq: 'daily', interval: 1 }
    })!
    const n2 = store.addNote({ title: '买打印纸', body: 'A4 两包' })!
    expect(useAppStore.getState().data.notes).toHaveLength(2)

    useAppStore.getState().toggleNotePin(n2.id)
    useAppStore.getState().toggleNoteStar(n2.id)
    useAppStore.getState().snoozeNote(n2.id, '2026-12-31T01:00:00.000Z')
    const updatedN2 = useAppStore.getState().data.notes!.find((n) => n.id === n2.id)!
    expect(updatedN2.pinned).toBe(true)
    expect(updatedN2.pinnedAt).toBeDefined()
    expect(updatedN2.starred).toBe(true)
    expect(updatedN2.snoozedUntil).toBe('2026-12-31T01:00:00.000Z')

    useAppStore.getState().toggleNoteDone(n1.id)
    const afterRepeat = useAppStore.getState().data.notes!.find((n) => n.id === n1.id)!
    expect(afterRepeat.done).toBe(false)
    expect(afterRepeat.dueDate).toBe('2026-12-31')
    expect(afterRepeat.doneAt).toBeDefined()

    useAppStore.getState().batchUpdateNotes([n1.id, n2.id], { done: true })
    expect(useAppStore.getState().data.notes!.every((n) => n.done)).toBe(true)

    useAppStore.getState().deleteNote(n2.id)
    expect(useAppStore.getState().data.notes).toHaveLength(1)
    expect(useAppStore.getState().undoEntry?.label).toBe('已删除随记')
    useAppStore.getState().executeUndo()
    expect(useAppStore.getState().data.notes).toHaveLength(2)
    expect(useAppStore.getState().undoEntry).toBeNull()

    useAppStore.getState().deleteNotesBatch([n1.id, n2.id])
    expect(useAppStore.getState().data.notes).toBeUndefined()
    expect(useAppStore.getState().undoEntry?.label).toBe('已删除 2 条随记')
    useAppStore.getState().executeUndo()
    expect(useAppStore.getState().data.notes).toHaveLength(2)
  })

  it('supports Now motto, countdowns + undo, and review saved week tracking', () => {
    useAppStore.getState().setMotto('保持节奏')
    const cd = useAppStore.getState().addCountdown('英语六级', '2027-06-12')!
    useAppStore.getState().updateCountdown(cd.id, { title: 'CET-6 考试' })
    useAppStore.getState().markReviewSavedForWeek('2026-12-28')

    expect(useAppStore.getState().data.nowDashboard).toMatchObject({
      motto: '保持节奏',
      lastReviewSavedWeek: '2026-12-28',
      countdowns: [{ id: cd.id, title: 'CET-6 考试', targetDate: '2027-06-12' }]
    })

    useAppStore.getState().deleteCountdown(cd.id)
    expect(useAppStore.getState().data.nowDashboard?.countdowns).toBeUndefined()
    useAppStore.getState().executeUndo()
    expect(useAppStore.getState().data.nowDashboard?.countdowns).toHaveLength(1)
  })

  it('enforces navigation migration (default now, legacy aliases, review dirty guard across page and notesTab)', () => {
    expect(useAppStore.getState().page).toBe('now')

    useAppStore.getState().setPage('goals')
    expect(useAppStore.getState().page).toBe('now')
    expect(useAppStore.getState().nowGoalsStackOpen).toBe(true)

    useAppStore.getState().requestPage('review')
    expect(useAppStore.getState().page).toBe('notes')
    expect(useAppStore.getState().notesTab).toBe('review')

    useAppStore.getState().setReviewEdit({ text: '未保存复盘' })
    useAppStore.getState().requestNotesTab('notes')
    expect(useAppStore.getState().pendingNotesTab).toBe('notes')
    expect(useAppStore.getState().notesTab).toBe('review')
    useAppStore.getState().resolveLeave('cancel')
    expect(useAppStore.getState().notesTab).toBe('review')
    expect(useAppStore.getState().pendingNotesTab).toBeNull()

    useAppStore.getState().requestPage('mine')
    expect(useAppStore.getState().pendingPage).toBe('mine')
    useAppStore.getState().resolveLeave('save')
    expect(useAppStore.getState().page).toBe('mine')
    expect(useAppStore.getState().reviewDraft.text).toBe('未保存复盘')
  })

  it('clears pending undo entry when entering or exiting tutorial sandbox so real data is never mutated', async () => {
    const realNote = useAppStore.getState().addNote({ title: '真实随记' })!
    useAppStore.getState().deleteNote(realNote.id)
    expect(useAppStore.getState().undoEntry).not.toBeNull()

    await useAppStore.getState().enterTutorialSandbox(createTutorialData())
    expect(useAppStore.getState().undoEntry).toBeNull()

    const sandboxNote = useAppStore.getState().addNote({ title: '沙箱随记' })!
    useAppStore.getState().deleteNote(sandboxNote.id)
    expect(useAppStore.getState().undoEntry).not.toBeNull()

    useAppStore.getState().exitTutorialSandbox(false)
    expect(useAppStore.getState().undoEntry).toBeNull()
    expect(useAppStore.getState().data.notes).toBeUndefined()
  })

  it('persists and sanitizes device-local nowPrefs (clock font & snoozed reminders)', () => {
    useNowPrefsStore.getState().reset()
    expect(useNowPrefsStore.getState().clockFont).toBe('mono')
    useNowPrefsStore.getState().cycleClockFont()
    expect(useNowPrefsStore.getState().clockFont).toBe('editorial')

    const nowMs = Date.parse('2026-12-30T10:00:00.000Z')
    useNowPrefsStore.getState().snoozeReminder('sunday-review', '2026-12-30T12:00:00.000Z')
    expect(useNowPrefsStore.getState().isReminderSnoozed('sunday-review', nowMs)).toBe(true)
    expect(useNowPrefsStore.getState().isReminderSnoozed('sunday-review', nowMs + 3 * 3_600_000)).toBe(false)
    useNowPrefsStore.getState().clearReminderSnooze('sunday-review')
    expect(useNowPrefsStore.getState().isReminderSnoozed('sunday-review', nowMs)).toBe(false)

    expect(env.map.get(NOW_PREFS_STORAGE_KEY)).toBeDefined()
    expect(sanitizeNowPrefs({ clockFont: 'invalid' as never, matrixSlideIndex: 99 })).toEqual({
      clockFont: 'mono',
      matrixSlideIndex: 0,
      snoozedReminders: {}
    })
  })
})
