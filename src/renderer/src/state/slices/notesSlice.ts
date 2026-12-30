import {
  computeNextRepeatDate,
  isValidCalendarDateKey,
  validNoteRepeatRule,
  type NoteItem
} from '../../../../shared/notes'
import type { AppData } from '../../../../shared/types'
import type { AppState, AppStoreGet, AppStoreSet, NoteCreateInput, NotePatchInput, StoreRuntimeDeps } from './types'

function sanitizeTimeMin(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined
  return Math.min(1439, Math.max(0, Math.round(value)))
}

function writeNotes(
  get: AppStoreGet,
  set: AppStoreSet,
  saveSoon: StoreRuntimeDeps['saveSoon'],
  notes: NoteItem[]
): void {
  const current = get().data
  const data: AppData = notes.length > 0
    ? { ...current, notes }
    : (() => {
        const { notes: _removed, ...rest } = current
        return rest
      })()
  saveSoon(data)
  set({ data })
}

export function createNotesSlice(
  set: AppStoreSet,
  get: AppStoreGet,
  { saveSoon }: StoreRuntimeDeps
): Pick<
  AppState,
  | 'addNote'
  | 'updateNote'
  | 'deleteNote'
  | 'deleteNotesBatch'
  | 'toggleNoteDone'
  | 'toggleNotePin'
  | 'toggleNoteStar'
  | 'snoozeNote'
  | 'batchUpdateNotes'
  | 'restoreNotesSnapshot'
> {
  return {
    addNote: (input: NoteCreateInput) => {
      const title = input.title.trim()
      const body = (input.body ?? '').trim()
      if (!title && !body) return null
      const nowIso = new Date().toISOString()
      const pinned = Boolean(input.pinned)
      const dueDate = isValidCalendarDateKey(input.dueDate) ? input.dueDate : undefined
      const dueTimeMin = sanitizeTimeMin(input.dueTimeMin)
      const repeatRule = input.repeatRule && validNoteRepeatRule(input.repeatRule) ? input.repeatRule : undefined
      const categoryId = input.categoryId?.trim() || undefined
      const created: NoteItem = {
        id: crypto.randomUUID(),
        title: title || body.split(/\r?\n/, 1)[0].slice(0, 48),
        body: title ? body : body.includes('\n') ? body : '',
        done: false,
        pinned,
        starred: Boolean(input.starred),
        ...(pinned ? { pinnedAt: nowIso } : {}),
        ...(dueDate ? { dueDate } : {}),
        ...(dueTimeMin !== undefined ? { dueTimeMin } : {}),
        ...(repeatRule ? { repeatRule } : {}),
        ...(categoryId ? { categoryId } : {}),
        createdAt: nowIso,
        updatedAt: nowIso
      }
      const prev = get().data.notes ?? []
      writeNotes(get, set, saveSoon, [created, ...prev])
      return created
    },

    updateNote: (id: string, patch: NotePatchInput) => {
      const prev = get().data.notes ?? []
      const target = prev.find((n) => n.id === id)
      if (!target) return
      const nowIso = new Date().toISOString()
      const next: NoteItem = {
        ...target,
        title: patch.title !== undefined ? patch.title.trim() : target.title,
        body: patch.body !== undefined ? patch.body : target.body,
        done: patch.done !== undefined ? patch.done : target.done,
        pinned: patch.pinned !== undefined ? patch.pinned : target.pinned,
        starred: patch.starred !== undefined ? patch.starred : target.starred,
        updatedAt: nowIso
      }

      if ('pinnedAt' in patch) {
        if (patch.pinnedAt) next.pinnedAt = patch.pinnedAt
        else delete next.pinnedAt
      } else if (patch.pinned !== undefined) {
        if (patch.pinned) next.pinnedAt = nowIso
        else delete next.pinnedAt
      }

      if ('dueDate' in patch) {
        if (isValidCalendarDateKey(patch.dueDate)) next.dueDate = patch.dueDate
        else delete next.dueDate
      }

      if ('dueTimeMin' in patch) {
        const cleanTime = sanitizeTimeMin(patch.dueTimeMin)
        if (cleanTime !== undefined) next.dueTimeMin = cleanTime
        else delete next.dueTimeMin
      }

      if ('repeatRule' in patch) {
        if (patch.repeatRule && validNoteRepeatRule(patch.repeatRule)) next.repeatRule = patch.repeatRule
        else delete next.repeatRule
      }

      if ('snoozedUntil' in patch) {
        if (patch.snoozedUntil && Number.isFinite(Date.parse(patch.snoozedUntil))) {
          next.snoozedUntil = patch.snoozedUntil
        } else {
          delete next.snoozedUntil
        }
      }

      if ('categoryId' in patch) {
        const cat = patch.categoryId?.trim()
        if (cat) next.categoryId = cat
        else delete next.categoryId
      }

      if ('doneAt' in patch) {
        if (patch.doneAt) next.doneAt = patch.doneAt
        else delete next.doneAt
      } else if (patch.done !== undefined) {
        if (patch.done) next.doneAt = nowIso
        else delete next.doneAt
      }

      writeNotes(
        get,
        set,
        saveSoon,
        prev.map((note) => (note.id === id ? next : note))
      )
    },

    deleteNote: (id: string) => {
      const prev = get().data.notes ?? []
      const target = prev.find((note) => note.id === id)
      if (!target) return
      const snapshot = prev.map((n) => ({ ...n }))
      writeNotes(
        get,
        set,
        saveSoon,
        prev.filter((note) => note.id !== id)
      )
      get().pushUndo({
        label: '已删除随记',
        detail: target.title || '未命名随记',
        restore: () => get().restoreNotesSnapshot(snapshot)
      })
    },

    deleteNotesBatch: (ids: readonly string[]) => {
      if (ids.length === 0) return
      const idSet = new Set(ids)
      const prev = get().data.notes ?? []
      const remaining = prev.filter((note) => !idSet.has(note.id))
      const removedCount = prev.length - remaining.length
      if (removedCount === 0) return
      const snapshot = prev.map((n) => ({ ...n }))
      writeNotes(get, set, saveSoon, remaining)
      get().pushUndo({
        label: `已删除 ${removedCount} 条随记`,
        restore: () => get().restoreNotesSnapshot(snapshot)
      })
    },

    toggleNoteDone: (id: string, options) => {
      const prev = get().data.notes ?? []
      const target = prev.find((note) => note.id === id)
      if (!target) return
      const nowIso = new Date().toISOString()

      let updated: NoteItem
      if (!target.done) {
        const nextRepeat =
          !options?.skipRepeatAdvance && target.repeatRule && target.dueDate
            ? computeNextRepeatDate(target.dueDate, target.repeatRule)
            : null
        const { snoozedUntil: _clearSnooze, ...base } = target
        if (nextRepeat) {
          // Recurring note: record completion timestamp and advance dueDate to next occurrence.
          updated = {
            ...base,
            done: false,
            dueDate: nextRepeat,
            doneAt: nowIso,
            updatedAt: nowIso
          }
        } else {
          updated = {
            ...base,
            done: true,
            doneAt: nowIso,
            updatedAt: nowIso
          }
        }
      } else {
        const { doneAt: _clearDoneAt, ...base } = target
        updated = {
          ...base,
          done: false,
          updatedAt: nowIso
        }
      }

      writeNotes(
        get,
        set,
        saveSoon,
        prev.map((note) => (note.id === id ? updated : note))
      )
    },

    toggleNotePin: (id: string) => {
      const prev = get().data.notes ?? []
      const target = prev.find((note) => note.id === id)
      if (!target) return
      const nowIso = new Date().toISOString()
      const nextPinned = !target.pinned
      const { pinnedAt: _prevPin, ...base } = target
      const updated: NoteItem = {
        ...base,
        pinned: nextPinned,
        ...(nextPinned ? { pinnedAt: nowIso } : {}),
        updatedAt: nowIso
      }
      writeNotes(
        get,
        set,
        saveSoon,
        prev.map((note) => (note.id === id ? updated : note))
      )
    },

    toggleNoteStar: (id: string) => {
      const prev = get().data.notes ?? []
      const target = prev.find((note) => note.id === id)
      if (!target) return
      const nowIso = new Date().toISOString()
      const updated: NoteItem = {
        ...target,
        starred: !target.starred,
        updatedAt: nowIso
      }
      writeNotes(
        get,
        set,
        saveSoon,
        prev.map((note) => (note.id === id ? updated : note))
      )
    },

    snoozeNote: (id: string, snoozedUntil: string, nextDueDate?: string) => {
      if (!Number.isFinite(Date.parse(snoozedUntil))) return
      const prev = get().data.notes ?? []
      const target = prev.find((note) => note.id === id)
      if (!target) return
      const nowIso = new Date().toISOString()
      const updated: NoteItem = {
        ...target,
        snoozedUntil,
        ...(isValidCalendarDateKey(nextDueDate) ? { dueDate: nextDueDate } : {}),
        updatedAt: nowIso
      }
      writeNotes(
        get,
        set,
        saveSoon,
        prev.map((note) => (note.id === id ? updated : note))
      )
    },

    batchUpdateNotes: (ids, patch) => {
      if (ids.length === 0) return
      const idSet = new Set(ids)
      const prev = get().data.notes ?? []
      const nowIso = new Date().toISOString()
      let changed = false
      const next = prev.map((note) => {
        if (!idSet.has(note.id)) return note
        changed = true
        const updated: NoteItem = { ...note, updatedAt: nowIso }
        if (patch.done !== undefined) {
          updated.done = patch.done
          if (patch.done) {
            updated.doneAt = nowIso
            delete updated.snoozedUntil
          } else {
            delete updated.doneAt
          }
        }
        if (patch.pinned !== undefined) {
          updated.pinned = patch.pinned
          if (patch.pinned) updated.pinnedAt = nowIso
          else delete updated.pinnedAt
        }
        if (patch.starred !== undefined) {
          updated.starred = patch.starred
        }
        return updated
      })
      if (!changed) return
      writeNotes(get, set, saveSoon, next)
    },

    restoreNotesSnapshot: (notes: NoteItem[]) => {
      writeNotes(
        get,
        set,
        saveSoon,
        notes.map((n) => ({ ...n }))
      )
    }
  }
}
