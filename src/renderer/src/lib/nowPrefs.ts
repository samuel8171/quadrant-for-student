import { create } from 'zustand'

export type ClockFontId = 'mono' | 'editorial' | 'rounded' | 'pixel'

export const CLOCK_FONTS: readonly { value: ClockFontId; label: string }[] = [
  { value: 'mono', label: '等宽' },
  { value: 'editorial', label: '衬线' },
  { value: 'rounded', label: '圆润' },
  { value: 'pixel', label: '点阵' }
] as const

export const NOW_PREFS_STORAGE_KEY = 'quadrant-now-prefs-v1'

export interface NowPrefs {
  clockFont: ClockFontId
  matrixSlideIndex: number
  /** Device-local snooze expiry ISO timestamps keyed by reminder id (e.g. 'sunday-review', 'daily-settle'). */
  snoozedReminders: Record<string, string>
}

export const NOW_PREFS_DEFAULTS: NowPrefs = {
  clockFont: 'mono',
  matrixSlideIndex: 0,
  snoozedReminders: {}
}

export function sanitizeNowPrefs(input: Partial<NowPrefs> | null | undefined): NowPrefs {
  const clockFont = CLOCK_FONTS.some((f) => f.value === input?.clockFont)
    ? (input!.clockFont as ClockFontId)
    : NOW_PREFS_DEFAULTS.clockFont
  const rawIdx = input?.matrixSlideIndex
  const matrixSlideIndex =
    typeof rawIdx === 'number' && Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx <= 2 ? rawIdx : 0
  const snoozedReminders: Record<string, string> = {}
  if (input?.snoozedReminders && typeof input.snoozedReminders === 'object' && !Array.isArray(input.snoozedReminders)) {
    for (const [k, v] of Object.entries(input.snoozedReminders)) {
      if (typeof v === 'string' && Number.isFinite(Date.parse(v))) {
        snoozedReminders[k] = v
      }
    }
  }
  return { clockFont, matrixSlideIndex, snoozedReminders }
}

function readNowPrefs(): NowPrefs {
  if (typeof localStorage === 'undefined') return { ...NOW_PREFS_DEFAULTS, snoozedReminders: {} }
  try {
    return sanitizeNowPrefs(JSON.parse(localStorage.getItem(NOW_PREFS_STORAGE_KEY) ?? 'null'))
  } catch {
    return { ...NOW_PREFS_DEFAULTS, snoozedReminders: {} }
  }
}

function persistNowPrefs(prefs: NowPrefs): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(NOW_PREFS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Ignore restricted storage errors.
  }
}

export function isSnoozedUntil(untilIso: string | undefined, nowMs: number = Date.now()): boolean {
  if (!untilIso) return false
  const parsed = Date.parse(untilIso)
  return Number.isFinite(parsed) && parsed > nowMs
}

export interface NowPrefsStore extends NowPrefs {
  setClockFont: (font: ClockFontId) => void
  cycleClockFont: () => void
  setMatrixSlideIndex: (index: number) => void
  snoozeReminder: (key: string, untilIso: string) => void
  clearReminderSnooze: (key: string) => void
  isReminderSnoozed: (key: string, nowMs?: number) => boolean
  reset: () => void
}

export const useNowPrefsStore = create<NowPrefsStore>((set, get) => {
  const initial = readNowPrefs()
  const write = (next: NowPrefs): void => {
    set(next)
    persistNowPrefs(next)
  }

  return {
    ...initial,
    setClockFont: (clockFont) => {
      const s = get()
      write(sanitizeNowPrefs({ clockFont, matrixSlideIndex: s.matrixSlideIndex, snoozedReminders: s.snoozedReminders }))
    },
    cycleClockFont: () => {
      const s = get()
      const idx = CLOCK_FONTS.findIndex((f) => f.value === s.clockFont)
      const nextFont = CLOCK_FONTS[(idx + 1) % CLOCK_FONTS.length].value
      write({ clockFont: nextFont, matrixSlideIndex: s.matrixSlideIndex, snoozedReminders: s.snoozedReminders })
    },
    setMatrixSlideIndex: (matrixSlideIndex) => {
      const s = get()
      write(sanitizeNowPrefs({ clockFont: s.clockFont, matrixSlideIndex, snoozedReminders: s.snoozedReminders }))
    },
    snoozeReminder: (key, untilIso) => {
      if (!key || !Number.isFinite(Date.parse(untilIso))) return
      const s = get()
      write({
        clockFont: s.clockFont,
        matrixSlideIndex: s.matrixSlideIndex,
        snoozedReminders: { ...s.snoozedReminders, [key]: untilIso }
      })
    },
    clearReminderSnooze: (key) => {
      const s = get()
      if (!(key in s.snoozedReminders)) return
      const { [key]: _removed, ...rest } = s.snoozedReminders
      write({ clockFont: s.clockFont, matrixSlideIndex: s.matrixSlideIndex, snoozedReminders: rest })
    },
    isReminderSnoozed: (key, nowMs = Date.now()) => isSnoozedUntil(get().snoozedReminders[key], nowMs),
    reset: () => {
      write({ ...NOW_PREFS_DEFAULTS, snoozedReminders: {} })
    }
  }
})
