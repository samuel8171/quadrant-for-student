import { create } from 'zustand'
import { defaultData } from '../../../shared/defaults'
import { createCategoriesSlice } from './slices/categoriesSlice'
import { createGoalsSlice } from './slices/goalsSlice'
import { createLocalStoreController } from './slices/localSlice'
import { createMoneySlice } from './slices/moneySlice'
import { createNavigationSlice } from './slices/navigationSlice'
import { createNotesSlice } from './slices/notesSlice'
import { createNowSlice } from './slices/nowSlice'
import { createPomodoroSlice } from './slices/pomodoroSlice'
import { createQuadrantSlice, hasClipboardEvent } from './slices/quadrantSlice'
import { createUndoSlice } from './slices/undoSlice'
import type {
  AppState,
  DayAnswers,
  NavPageTarget,
  NoteCreateInput,
  NotePatchInput,
  NotesTab,
  Page,
  PlannerTarget,
  PomodoroMode,
  PomodoroStatus,
  PushUndoInput,
  StoreRuntimeDeps,
  UndoEntry,
  WeekSyncResult
} from './slices/types'
import { createWeeklySlice } from './slices/weeklySlice'

export {
  hasClipboardEvent,
  type DayAnswers,
  type NavPageTarget,
  type NoteCreateInput,
  type NotePatchInput,
  type NotesTab,
  type Page,
  type PlannerTarget,
  type PomodoroMode,
  type PomodoroStatus,
  type PushUndoInput,
  type UndoEntry,
  type WeekSyncResult
}

function maintainLedger(): void {
  const state = useAppStore.getState()
  state.applyPendingMoney()
  state.materializeLedgerDays()
  state.abandonExpiredLedgerDays()
  state.rolloverMoneyWeek()
}

const localStore = createLocalStoreController(maintainLedger)

export function resetSyncGate(): void {
  localStore.resetForTests()
}

const runtimeDeps: StoreRuntimeDeps = { saveSoon: localStore.saveSoon }

export const useAppStore = create<AppState>((set, get) => ({
  data: defaultData(),
  ...localStore.createSlice(set, get),
  ...createNavigationSlice(set, get),
  ...createCategoriesSlice(set, get, runtimeDeps),
  ...createGoalsSlice(set, get, runtimeDeps),
  ...createQuadrantSlice(set, get, runtimeDeps),
  ...createWeeklySlice(set, get, runtimeDeps),
  ...createMoneySlice(set, get, runtimeDeps),
  ...createPomodoroSlice(set, get),
  ...createNotesSlice(set, get, runtimeDeps),
  ...createNowSlice(set, get, runtimeDeps),
  ...createUndoSlice(set, get)
}))
