import { isValidCalendarDateKey } from '../../../../shared/notes'
import type { CustomCountdown, NowDashboardData } from '../../../../shared/nowDashboard'
import type { AppData } from '../../../../shared/types'
import type { AppState, AppStoreGet, AppStoreSet, StoreRuntimeDeps } from './types'

function writeNowDashboard(
  get: AppStoreGet,
  set: AppStoreSet,
  saveSoon: StoreRuntimeDeps['saveSoon'],
  dashboard: NowDashboardData
): void {
  const clean: NowDashboardData = {
    ...(dashboard.motto !== undefined && dashboard.motto.trim().length > 0
      ? { motto: dashboard.motto }
      : {}),
    ...(dashboard.countdowns && dashboard.countdowns.length > 0
      ? { countdowns: dashboard.countdowns }
      : {}),
    ...(dashboard.lastReviewSavedWeek && isValidCalendarDateKey(dashboard.lastReviewSavedWeek)
      ? { lastReviewSavedWeek: dashboard.lastReviewSavedWeek }
      : {}),
    ...(dashboard.focusSessionsByDay && Object.keys(dashboard.focusSessionsByDay).length > 0
      ? { focusSessionsByDay: dashboard.focusSessionsByDay }
      : {})
  }
  const current = get().data
  const data: AppData =
    Object.keys(clean).length > 0
      ? { ...current, nowDashboard: clean }
      : (() => {
          const { nowDashboard: _removed, ...rest } = current
          return rest
        })()
  saveSoon(data)
  set({ data })
}

export function createNowSlice(
  set: AppStoreSet,
  get: AppStoreGet,
  { saveSoon }: StoreRuntimeDeps
): Pick<
  AppState,
  | 'setMotto'
  | 'addCountdown'
  | 'updateCountdown'
  | 'deleteCountdown'
  | 'markReviewSavedForWeek'
  | 'recordFocusSession'
> {
  return {
    setMotto: (motto: string) => {
      const prev = get().data.nowDashboard ?? {}
      const trimmed = motto.trim()
      writeNowDashboard(get, set, saveSoon, {
        ...prev,
        motto: trimmed.length > 0 ? trimmed : undefined
      })
    },

    addCountdown: (title: string, targetDate: string) => {
      const trimmed = title.trim()
      if (!trimmed || !isValidCalendarDateKey(targetDate)) return null
      const created: CustomCountdown = {
        id: crypto.randomUUID(),
        title: trimmed,
        targetDate
      }
      const prev = get().data.nowDashboard ?? {}
      const countdowns = [...(prev.countdowns ?? []), created]
      writeNowDashboard(get, set, saveSoon, { ...prev, countdowns })
      return created
    },

    updateCountdown: (id: string, patch: Partial<Pick<CustomCountdown, 'title' | 'targetDate'>>) => {
      const prev = get().data.nowDashboard ?? {}
      const list = prev.countdowns ?? []
      const target = list.find((c) => c.id === id)
      if (!target) return
      const nextTitle = patch.title !== undefined ? patch.title.trim() || target.title : target.title
      const nextDate =
        patch.targetDate !== undefined && isValidCalendarDateKey(patch.targetDate)
          ? patch.targetDate
          : target.targetDate
      const countdowns = list.map((c) =>
        c.id === id ? { ...c, title: nextTitle, targetDate: nextDate } : c
      )
      writeNowDashboard(get, set, saveSoon, { ...prev, countdowns })
    },

    deleteCountdown: (id: string) => {
      const prev = get().data.nowDashboard ?? {}
      const list = prev.countdowns ?? []
      const target = list.find((c) => c.id === id)
      if (!target) return
      const snapshot = list.map((c) => ({ ...c }))
      writeNowDashboard(get, set, saveSoon, {
        ...prev,
        countdowns: list.filter((c) => c.id !== id)
      })
      get().pushUndo({
        label: '已删除倒计时',
        detail: target.title,
        restore: () => {
          const cur = get().data.nowDashboard ?? {}
          writeNowDashboard(get, set, saveSoon, { ...cur, countdowns: snapshot })
        }
      })
    },

    markReviewSavedForWeek: (weekMonday: string) => {
      if (!isValidCalendarDateKey(weekMonday)) return
      const prev = get().data.nowDashboard ?? {}
      if (prev.lastReviewSavedWeek === weekMonday) return
      writeNowDashboard(get, set, saveSoon, { ...prev, lastReviewSavedWeek: weekMonday })
    },

    recordFocusSession: (date: string) => {
      if (!isValidCalendarDateKey(date)) return
      const prev = get().data.nowDashboard ?? {}
      const map = prev.focusSessionsByDay ?? {}
      const nextCount = (map[date] ?? 0) + 1
      writeNowDashboard(get, set, saveSoon, {
        ...prev,
        focusSessionsByDay: { ...map, [date]: nextCount }
      })
    }
  }
}
