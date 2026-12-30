import { dateKey } from '../../../../shared/dateKey'
import type {
  AppState,
  AppStoreGet,
  AppStoreSet,
  PomodoroMode,
  PomodoroStatus
} from './types'

export const POMODORO_STORAGE_KEY = 'quadrant-pomodoro-v1'
export const DEFAULT_POMODORO_WORK_MIN = 25
export const DEFAULT_POMODORO_REST_MIN = 5
export const DEFAULT_POMODORO_LONG_REST_MIN = 15
export const DEFAULT_POMODORO_CYCLES = 4
export const MIN_POMODORO_CYCLES = 2
export const MAX_POMODORO_CYCLES = 8

interface PersistedPomodoro {
  mode: PomodoroMode
  status: PomodoroStatus
  workMin: number
  restMin: number
  longRestMin: number
  cyclesTotal: number
  cycleIndex: number
  completedInCycle: number
  remainingMs: number
  targetEndMs: number | null
  taskLabel: string
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

function durationMsFor(
  mode: PomodoroMode,
  workMin: number,
  restMin: number,
  longRestMin: number,
  completedInCycle: number,
  cyclesTotal = DEFAULT_POMODORO_CYCLES
): number {
  if (mode === 'work') return workMin * 60_000
  return (completedInCycle >= cyclesTotal ? longRestMin : restMin) * 60_000
}

function defaultPersisted(): PersistedPomodoro {
  return {
    mode: 'work',
    status: 'idle',
    workMin: DEFAULT_POMODORO_WORK_MIN,
    restMin: DEFAULT_POMODORO_REST_MIN,
    longRestMin: DEFAULT_POMODORO_LONG_REST_MIN,
    cyclesTotal: DEFAULT_POMODORO_CYCLES,
    cycleIndex: 0,
    completedInCycle: 0,
    remainingMs: DEFAULT_POMODORO_WORK_MIN * 60_000,
    targetEndMs: null,
    taskLabel: ''
  }
}

function readPersistedPomodoro(): PersistedPomodoro {
  if (typeof localStorage === 'undefined') return defaultPersisted()
  try {
    const raw = localStorage.getItem(POMODORO_STORAGE_KEY)
    if (!raw) return defaultPersisted()
    const parsed = JSON.parse(raw) as Partial<PersistedPomodoro>
    const mode: PomodoroMode = parsed.mode === 'rest' ? 'rest' : 'work'
    const workMin = clampInt(parsed.workMin, 1, 120, DEFAULT_POMODORO_WORK_MIN)
    const restMin = clampInt(parsed.restMin, 1, 60, DEFAULT_POMODORO_REST_MIN)
    const longRestMin = clampInt(parsed.longRestMin, 1, 90, DEFAULT_POMODORO_LONG_REST_MIN)
    const cyclesTotal = clampInt(parsed.cyclesTotal, MIN_POMODORO_CYCLES, MAX_POMODORO_CYCLES, DEFAULT_POMODORO_CYCLES)
    const cycleIndex = clampInt(parsed.cycleIndex, 0, cyclesTotal - 1, 0)
    const completedInCycle = clampInt(parsed.completedInCycle, 0, cyclesTotal, 0)
    const fallbackMs = durationMsFor(mode, workMin, restMin, longRestMin, completedInCycle, cyclesTotal)
    const taskLabel = typeof parsed.taskLabel === 'string' ? parsed.taskLabel : ''

    let status: PomodoroStatus =
      parsed.status === 'running' || parsed.status === 'paused' ? parsed.status : 'idle'
    let targetEndMs =
      typeof parsed.targetEndMs === 'number' && Number.isFinite(parsed.targetEndMs)
        ? parsed.targetEndMs
        : null
    let remainingMs =
      typeof parsed.remainingMs === 'number' && Number.isFinite(parsed.remainingMs) && parsed.remainingMs >= 0
        ? Math.min(fallbackMs, parsed.remainingMs)
        : fallbackMs

    if (status === 'running') {
      if (targetEndMs === null) {
        status = 'paused'
      } else {
        const left = targetEndMs - Date.now()
        if (left <= 0) {
          // Session elapsed while the app was closed: keep paused at 0 without silently double-logging.
          status = 'idle'
          targetEndMs = null
          remainingMs = fallbackMs
        } else {
          remainingMs = left
        }
      }
    } else {
      targetEndMs = null
    }

    return {
      mode,
      status,
      workMin,
      restMin,
      longRestMin,
      cyclesTotal,
      cycleIndex,
      completedInCycle,
      remainingMs,
      targetEndMs,
      taskLabel
    }
  } catch {
    return defaultPersisted()
  }
}

function writePersistedPomodoro(state: Pick<
  AppState,
  | 'pomodoroMode'
  | 'pomodoroStatus'
  | 'pomodoroWorkMin'
  | 'pomodoroRestMin'
  | 'pomodoroLongRestMin'
  | 'pomodoroCyclesTotal'
  | 'pomodoroCycleIndex'
  | 'pomodoroCompletedInCycle'
  | 'pomodoroRemainingMs'
  | 'pomodoroTargetEndMs'
  | 'pomodoroTaskLabel'
>): void {
  if (typeof localStorage === 'undefined') return
  try {
    const payload: PersistedPomodoro = {
      mode: state.pomodoroMode,
      status: state.pomodoroStatus,
      workMin: state.pomodoroWorkMin,
      restMin: state.pomodoroRestMin,
      longRestMin: state.pomodoroLongRestMin,
      cyclesTotal: state.pomodoroCyclesTotal,
      cycleIndex: state.pomodoroCycleIndex,
      completedInCycle: state.pomodoroCompletedInCycle,
      remainingMs: state.pomodoroRemainingMs,
      targetEndMs: state.pomodoroTargetEndMs,
      taskLabel: state.pomodoroTaskLabel
    }
    localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore storage quota / privacy errors.
  }
}

export function createPomodoroSlice(
  set: AppStoreSet,
  get: AppStoreGet
): Pick<
  AppState,
  | 'pomodoroMode'
  | 'pomodoroStatus'
  | 'pomodoroWorkMin'
  | 'pomodoroRestMin'
  | 'pomodoroLongRestMin'
  | 'pomodoroCyclesTotal'
  | 'pomodoroCycleIndex'
  | 'pomodoroCompletedInCycle'
  | 'pomodoroRemainingMs'
  | 'pomodoroTargetEndMs'
  | 'pomodoroFullscreen'
  | 'pomodoroTaskLabel'
  | 'startPomodoro'
  | 'pausePomodoro'
  | 'resumePomodoro'
  | 'togglePomodoro'
  | 'resetPomodoro'
  | 'skipPomodoroPhase'
  | 'setPomodoroMode'
  | 'setPomodoroDurations'
  | 'setPomodoroFullscreen'
  | 'setPomodoroTaskLabel'
  | 'tickPomodoro'
> {
  const initial = readPersistedPomodoro()

  const commit = (patch: Partial<AppState>): void => {
    set(patch)
    writePersistedPomodoro(get())
  }

  return {
    pomodoroMode: initial.mode,
    pomodoroStatus: initial.status,
    pomodoroWorkMin: initial.workMin,
    pomodoroRestMin: initial.restMin,
    pomodoroLongRestMin: initial.longRestMin,
    pomodoroCyclesTotal: initial.cyclesTotal,
    pomodoroCycleIndex: initial.cycleIndex,
    pomodoroCompletedInCycle: initial.completedInCycle,
    pomodoroRemainingMs: initial.remainingMs,
    pomodoroTargetEndMs: initial.targetEndMs,
    pomodoroFullscreen: false,
    pomodoroTaskLabel: initial.taskLabel,

    startPomodoro: (nowMs = Date.now()) => {
      const s = get()
      if (s.pomodoroStatus === 'running') return
      const fullMs = durationMsFor(
        s.pomodoroMode,
        s.pomodoroWorkMin,
        s.pomodoroRestMin,
        s.pomodoroLongRestMin,
        s.pomodoroCompletedInCycle,
        s.pomodoroCyclesTotal
      )
      const remaining = s.pomodoroRemainingMs > 0 ? s.pomodoroRemainingMs : fullMs
      commit({
        pomodoroStatus: 'running',
        pomodoroRemainingMs: remaining,
        pomodoroTargetEndMs: nowMs + remaining
      })
    },

    pausePomodoro: (nowMs = Date.now()) => {
      const s = get()
      if (s.pomodoroStatus !== 'running') return
      const remaining =
        s.pomodoroTargetEndMs !== null
          ? Math.max(0, s.pomodoroTargetEndMs - nowMs)
          : s.pomodoroRemainingMs
      commit({
        pomodoroStatus: 'paused',
        pomodoroRemainingMs: remaining,
        pomodoroTargetEndMs: null
      })
    },

    resumePomodoro: (nowMs = Date.now()) => {
      get().startPomodoro(nowMs)
    },

    togglePomodoro: (nowMs = Date.now()) => {
      if (get().pomodoroStatus === 'running') get().pausePomodoro(nowMs)
      else get().startPomodoro(nowMs)
    },

    resetPomodoro: () => {
      const s = get()
      const fullMs = durationMsFor(
        s.pomodoroMode,
        s.pomodoroWorkMin,
        s.pomodoroRestMin,
        s.pomodoroLongRestMin,
        s.pomodoroCompletedInCycle,
        s.pomodoroCyclesTotal
      )
      commit({
        pomodoroStatus: 'idle',
        pomodoroRemainingMs: fullMs,
        pomodoroTargetEndMs: null
      })
    },

    skipPomodoroPhase: () => {
      const s = get()
      const total = Math.max(MIN_POMODORO_CYCLES, s.pomodoroCyclesTotal)
      if (s.pomodoroMode === 'work') {
        const restMs = durationMsFor(
          'rest',
          s.pomodoroWorkMin,
          s.pomodoroRestMin,
          s.pomodoroLongRestMin,
          s.pomodoroCompletedInCycle,
          total
        )
        commit({
          pomodoroMode: 'rest',
          pomodoroStatus: 'idle',
          pomodoroRemainingMs: restMs,
          pomodoroTargetEndMs: null
        })
      } else {
        const wrapped = s.pomodoroCompletedInCycle >= total
        const nextCycleIndex = wrapped ? 0 : (s.pomodoroCycleIndex + 1) % total
        const nextCompleted = wrapped ? 0 : s.pomodoroCompletedInCycle
        commit({
          pomodoroMode: 'work',
          pomodoroStatus: 'idle',
          pomodoroCycleIndex: nextCycleIndex,
          pomodoroCompletedInCycle: nextCompleted,
          pomodoroRemainingMs: s.pomodoroWorkMin * 60_000,
          pomodoroTargetEndMs: null
        })
      }
    },

    setPomodoroMode: (mode) => {
      const s = get()
      if (s.pomodoroMode === mode) return
      const fullMs = durationMsFor(
        mode,
        s.pomodoroWorkMin,
        s.pomodoroRestMin,
        s.pomodoroLongRestMin,
        s.pomodoroCompletedInCycle,
        s.pomodoroCyclesTotal
      )
      commit({
        pomodoroMode: mode,
        pomodoroStatus: 'idle',
        pomodoroRemainingMs: fullMs,
        pomodoroTargetEndMs: null
      })
    },

    setPomodoroDurations: (patch) => {
      const s = get()
      // Lock duration & cycle edits once a session has started and not yet finished; user must reset first.
      if (s.pomodoroStatus !== 'idle' && s.pomodoroRemainingMs > 0) return

      const workMin =
        patch.workMin !== undefined ? clampInt(patch.workMin, 1, 120, s.pomodoroWorkMin) : s.pomodoroWorkMin
      const restMin =
        patch.restMin !== undefined ? clampInt(patch.restMin, 1, 60, s.pomodoroRestMin) : s.pomodoroRestMin
      const longRestMin =
        patch.longRestMin !== undefined
          ? clampInt(patch.longRestMin, 1, 90, s.pomodoroLongRestMin)
          : s.pomodoroLongRestMin
      const cyclesTotal =
        patch.cyclesTotal !== undefined
          ? clampInt(patch.cyclesTotal, MIN_POMODORO_CYCLES, MAX_POMODORO_CYCLES, s.pomodoroCyclesTotal)
          : s.pomodoroCyclesTotal
      const completedInCycle = Math.min(cyclesTotal, s.pomodoroCompletedInCycle)
      const cycleIndex = Math.min(cyclesTotal - 1, s.pomodoroCycleIndex)
      const next: Partial<AppState> = {
        pomodoroWorkMin: workMin,
        pomodoroRestMin: restMin,
        pomodoroLongRestMin: longRestMin,
        pomodoroCyclesTotal: cyclesTotal,
        pomodoroCompletedInCycle: completedInCycle,
        pomodoroCycleIndex: cycleIndex,
        pomodoroRemainingMs: durationMsFor(
          s.pomodoroMode,
          workMin,
          restMin,
          longRestMin,
          completedInCycle,
          cyclesTotal
        )
      }
      commit(next)
    },

    setPomodoroFullscreen: (open) => {
      set({ pomodoroFullscreen: open })
    },

    setPomodoroTaskLabel: (label) => {
      commit({ pomodoroTaskLabel: label.trim() })
    },

    tickPomodoro: (nowMs = Date.now()) => {
      const s = get()
      if (s.pomodoroStatus !== 'running' || s.pomodoroTargetEndMs === null) return
      const remaining = s.pomodoroTargetEndMs - nowMs
      if (remaining > 0) {
        if (Math.abs(remaining - s.pomodoroRemainingMs) >= 1) {
          set({ pomodoroRemainingMs: remaining })
        }
        return
      }

      const total = Math.max(MIN_POMODORO_CYCLES, s.pomodoroCyclesTotal)
      if (s.pomodoroMode === 'work') {
        // Complete a work session: record into AppData.nowDashboard.focusSessionsByDay and transition to Rest.
        get().recordFocusSession(dateKey(new Date(nowMs)))
        const nextCompleted = Math.min(total, s.pomodoroCompletedInCycle + 1)
        const restMs = durationMsFor(
          'rest',
          s.pomodoroWorkMin,
          s.pomodoroRestMin,
          s.pomodoroLongRestMin,
          nextCompleted,
          total
        )
        commit({
          pomodoroMode: 'rest',
          pomodoroStatus: 'idle',
          pomodoroCompletedInCycle: nextCompleted,
          pomodoroRemainingMs: restMs,
          pomodoroTargetEndMs: null
        })
      } else {
        // Complete a rest session: advance cycle node (wrap cyclesTotal -> 0) and transition back to Work.
        const wrapped = s.pomodoroCompletedInCycle >= total
        const nextCycleIndex = wrapped ? 0 : (s.pomodoroCycleIndex + 1) % total
        const nextCompleted = wrapped ? 0 : s.pomodoroCompletedInCycle
        commit({
          pomodoroMode: 'work',
          pomodoroStatus: 'idle',
          pomodoroCycleIndex: nextCycleIndex,
          pomodoroCompletedInCycle: nextCompleted,
          pomodoroRemainingMs: s.pomodoroWorkMin * 60_000,
          pomodoroTargetEndMs: null
        })
      }
    }
  }
}
