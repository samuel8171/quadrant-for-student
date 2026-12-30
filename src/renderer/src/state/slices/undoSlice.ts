import type { AppState, AppStoreGet, AppStoreSet, PushUndoInput, UndoEntry } from './types'

export const DEFAULT_UNDO_DURATION_MS = 5500

export function createUndoSlice(
  set: AppStoreSet,
  get: AppStoreGet
): Pick<AppState, 'undoEntry' | 'pushUndo' | 'executeUndo' | 'dismissUndo'> {
  return {
    undoEntry: null,

    pushUndo: (input: PushUndoInput) => {
      const createdAt = Date.now()
      const durationMs =
        typeof input.durationMs === 'number' && Number.isFinite(input.durationMs) && input.durationMs > 0
          ? input.durationMs
          : DEFAULT_UNDO_DURATION_MS
      const entry: UndoEntry = {
        id: crypto.randomUUID(),
        label: input.label,
        ...(input.detail ? { detail: input.detail } : {}),
        createdAt,
        durationMs,
        restore: input.restore
      }
      set({ undoEntry: entry })
    },

    executeUndo: () => {
      const current = get().undoEntry
      if (!current) return
      // Clear before invoking restore so re-entrant calls cannot double-restore.
      set({ undoEntry: null })
      current.restore()
    },

    dismissUndo: () => {
      if (get().undoEntry !== null) set({ undoEntry: null })
    }
  }
}
