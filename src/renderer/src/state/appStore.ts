import { create } from 'zustand'
import { defaultData } from '../../../shared/defaults'
import { createGoalsSlice } from './slices/goalsSlice'
import { createLocalStoreController } from './slices/localSlice'
import { createMoneySlice } from './slices/moneySlice'
import { createNavigationSlice } from './slices/navigationSlice'
import { createQuadrantSlice, hasClipboardEvent } from './slices/quadrantSlice'
import type {
  AppState,
  DayAnswers,
  Page,
  PlannerTarget,
  StoreRuntimeDeps,
  WeekSyncResult
} from './slices/types'
import { createWeeklySlice } from './slices/weeklySlice'

export {
  hasClipboardEvent,
  type DayAnswers,
  type Page,
  type PlannerTarget,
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
  ...createGoalsSlice(set, get, runtimeDeps),
  ...createQuadrantSlice(set, get, runtimeDeps),
  ...createWeeklySlice(set, get, runtimeDeps),
  ...createMoneySlice(set, get, runtimeDeps)
}))
