import * as goalRules from '../../lib/goalRules'
import type { AppState, AppStoreGet, AppStoreSet, StoreRuntimeDeps } from './types'

export function createGoalsSlice(
  set: AppStoreSet,
  get: AppStoreGet,
  { saveSoon }: StoreRuntimeDeps
): Pick<
  AppState,
  | 'activeGoalId'
  | 'openGoal'
  | 'closeGoal'
  | 'addGoal'
  | 'toggleGoal'
  | 'updateGoalTitle'
  | 'updateGoalRemark'
  | 'deleteGoal'
  | 'addGroup'
  | 'renameGroup'
  | 'removeGroup'
  | 'addSubtask'
  | 'toggleSubtask'
  | 'updateSubtaskTitle'
  | 'updateSubtaskRemark'
  | 'deleteSubtask'
> {
  return {
    activeGoalId: null,
    openGoal: (id) => set({ activeGoalId: id }),
    closeGoal: () => set({ activeGoalId: null }),

    addGoal: (type, title) => {
      const data = { ...get().data, goals: goalRules.addGoalToList(get().data.goals, type, title) }
      saveSoon(data)
      set({ data })
    },

    toggleGoal: (id) => {
      const data = { ...get().data, goals: goalRules.toggleGoalInList(get().data.goals, id) }
      saveSoon(data)
      set({ data })
    },

    updateGoalTitle: (id, title) => {
      const data = {
        ...get().data,
        goals: goalRules.updateGoalTitleInList(get().data.goals, id, title)
      }
      saveSoon(data)
      set({ data })
    },

    updateGoalRemark: (id, remark) => {
      const data = {
        ...get().data,
        goals: goalRules.updateGoalRemarkInList(get().data.goals, id, remark)
      }
      saveSoon(data)
      set({ data })
    },

    deleteGoal: (id) => {
      const data = { ...get().data, goals: goalRules.removeGoalFromList(get().data.goals, id) }
      saveSoon(data)
      set({ data })
    },

    addGroup: (goalId) => {
      const data = {
        ...get().data,
        goals: get().data.goals.map((g) => (g.id === goalId ? goalRules.addGroupToGoal(g) : g))
      }
      saveSoon(data)
      set({ data })
    },

    renameGroup: (goalId, group, title) => {
      const data = {
        ...get().data,
        goals: get().data.goals.map((g) =>
          g.id === goalId ? goalRules.renameGroupInGoal(g, group, title) : g
        )
      }
      saveSoon(data)
      set({ data })
    },

    removeGroup: (goalId, group) => {
      const data = {
        ...get().data,
        goals: get().data.goals.map((g) =>
          g.id === goalId ? goalRules.removeGroupFromGoal(g, group) : g
        )
      }
      saveSoon(data)
      set({ data })
    },

    addSubtask: (goalId, title, group) => {
      const data = {
        ...get().data,
        goals: get().data.goals.map((g) =>
          g.id === goalId ? goalRules.addSubtaskToGoal(g, title, group) : g
        )
      }
      saveSoon(data)
      set({ data })
    },

    toggleSubtask: (goalId, subtaskId) => {
      const data = {
        ...get().data,
        goals: get().data.goals.map((g) =>
          g.id === goalId ? goalRules.toggleSubtaskInGoal(g, subtaskId) : g
        )
      }
      saveSoon(data)
      set({ data })
    },

    updateSubtaskTitle: (goalId, subtaskId, title) => {
      const data = {
        ...get().data,
        goals: get().data.goals.map((g) =>
          g.id === goalId ? goalRules.updateSubtaskTitleInGoal(g, subtaskId, title) : g
        )
      }
      saveSoon(data)
      set({ data })
    },

    updateSubtaskRemark: (goalId, subtaskId, remark) => {
      const data = {
        ...get().data,
        goals: get().data.goals.map((g) =>
          g.id === goalId ? goalRules.updateSubtaskRemarkInGoal(g, subtaskId, remark) : g
        )
      }
      saveSoon(data)
      set({ data })
    },

    deleteSubtask: (goalId, subtaskId) => {
      const data = {
        ...get().data,
        goals: get().data.goals.map((g) =>
          g.id === goalId ? goalRules.removeSubtaskFromGoal(g, subtaskId) : g
        )
      }
      saveSoon(data)
      set({ data })
    }
  }
}
