import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { defaultData } from '../src/shared/defaults'
import { dateKey, mondayOf } from '../src/shared/dateKey'
import { isNoteSnoozed, selectWeekNotes, validNoteRepeatRule, type NoteItem } from '../src/shared/notes'
import { shouldShowSundayReviewReminder } from '../src/shared/nowDashboard'
import { useAppStore } from '../src/renderer/src/state/appStore'
import { parseRepeatRule } from '../src/renderer/src/components/dawn/repeatRuleParser'
import { formatNoteRepeatInput, toNoteRepeatRule } from '../src/renderer/src/components/notes/NotesComposer'
import { filterNotes } from '../src/renderer/src/components/notes/NotesList'
import { formatNoteQuote, getCurrentWeekRange } from '../src/renderer/src/components/notes/WeekNotesDrawer'

function makeNote(partial: Partial<NoteItem> & { id: string }): NoteItem {
  const now = '2026-04-15T10:00:00.000Z'
  return {
    title: '默认标题',
    body: '',
    done: false,
    pinned: false,
    starred: false,
    createdAt: now,
    updatedAt: now,
    ...partial
  }
}

describe('notesReview helpers', () => {
  it('filters notes by status/flags and text query while preserving pin-first sort', () => {
    const notes: NoteItem[] = [
      makeNote({ id: 'n1', title: '普通待办', body: '买咖啡', updatedAt: '2026-04-15T09:00:00.000Z' }),
      makeNote({ id: 'n2', title: '置顶星标', pinned: true, pinnedAt: '2026-04-15T11:00:00.000Z', starred: true }),
      makeNote({
        id: 'n3',
        title: '每周例会',
        repeatRule: { freq: 'weekly', interval: 1, weekdays: [1, 3, 5], label: '每周一、三、五' },
        dueDate: '2026-04-17'
      }),
      makeNote({ id: 'n4', title: '已完成项', done: true, doneAt: '2026-04-15T12:00:00.000Z' })
    ]

    expect(filterNotes(notes, 'all', '').map((n) => n.id)[0]).toBe('n2')
    expect(filterNotes(notes, 'active', '').map((n) => n.id)).toEqual(['n2', 'n3', 'n1'])
    expect(filterNotes(notes, 'pinned', '').map((n) => n.id)).toEqual(['n2'])
    expect(filterNotes(notes, 'starred', '').map((n) => n.id)).toEqual(['n2'])
    expect(filterNotes(notes, 'done', '').map((n) => n.id)).toEqual(['n4'])
    expect(filterNotes(notes, 'repeating', '').map((n) => n.id)).toEqual(['n3'])
    expect(filterNotes(notes, 'all', '咖啡').map((n) => n.id)).toEqual(['n1'])
    expect(filterNotes(notes, 'all', '每周一').map((n) => n.id)).toEqual(['n3'])
  })

  it('converts ParsedRepeatRule into valid NoteRepeatRule and formats input string', () => {
    const parsed = parseRepeatRule('每周一三五', new Date(2026, 3, 15))
    const rule = toNoteRepeatRule(parsed)
    expect(rule).toBeDefined()
    expect(validNoteRepeatRule(rule)).toBe(true)
    expect(rule!.freq).toBe('weekly')
    expect(rule!.weekdays).toEqual([1, 3, 5])
    expect(formatNoteRepeatInput(rule)).toContain('每周')
    expect(toNoteRepeatRule(null)).toBeUndefined()
  })

  it('formats note quotes and selects current week notes for ReviewPage drawer', () => {
    const refWed = new Date(2026, 3, 15, 10, 0, 0) // Mon 2026-04-13 .. Sun 2026-04-19
    const range = getCurrentWeekRange(refWed)
    expect(range).toEqual({ weekStart: '2026-04-13', weekEnd: '2026-04-19' })

    const nInWeek = makeNote({
      id: 'w1',
      title: '完成原型评审',
      body: '同步了移动端手势细节与深浅主题验收',
      done: true,
      dueDate: '2026-04-16'
    })
    const nOld = makeNote({
      id: 'w2',
      title: '上月旧笔记',
      createdAt: '2026-03-01T10:00:00.000Z',
      updatedAt: '2026-03-01T10:00:00.000Z'
    })

    const picked = selectWeekNotes([nInWeek, nOld], range.weekStart, range.weekEnd)
    expect(picked.map((n) => n.id)).toEqual(['w1'])
    expect(formatNoteQuote(nInWeek)).toBe('- [已完成] 完成原型评审：同步了移动端手势细节与深浅主题验收')
    expect(formatNoteQuote(makeNote({ id: 'w3', title: '仅标题' }))).toBe('- 仅标题')
  })
})

describe('notesSlice + navigationSlice (notes/review) + undo integration', () => {
  beforeEach(() => {
    useAppStore.setState({
      data: defaultData(),
      page: 'notes',
      notesTab: 'notes',
      pendingPage: null,
      pendingNotesTab: null,
      reviewDraft: { completion: 0, quality: 0, stress: 0, text: '' },
      reviewEdit: { completion: 0, quality: 0, stress: 0, text: '' },
      undoEntry: null
    })
  })

  it('supports add, pin, star, snooze, batch update, delete, and rewind-undo restoration', () => {
    const store = useAppStore.getState()
    const a = store.addNote({ title: '准备周会材料', dueDate: '2026-04-16', dueTimeMin: 900 })
    const b = store.addNote({ title: '整理随记', body: '批量测试' })
    expect(a).not.toBeNull()
    expect(b).not.toBeNull()
    expect(useAppStore.getState().data.notes?.length).toBe(2)

    store.toggleNotePin(a!.id)
    store.toggleNoteStar(b!.id)
    const afterFlags = useAppStore.getState().data.notes!
    expect(afterFlags.find((n) => n.id === a!.id)?.pinned).toBe(true)
    expect(afterFlags.find((n) => n.id === b!.id)?.starred).toBe(true)

    const futureIso = new Date(Date.now() + 3600_000).toISOString()
    store.snoozeNote(a!.id, futureIso, '2026-04-17')
    const snoozedNote = useAppStore.getState().data.notes!.find((n) => n.id === a!.id)!
    expect(isNoteSnoozed(snoozedNote)).toBe(true)
    expect(snoozedNote.dueDate).toBe('2026-04-17')

    // Batch update
    store.batchUpdateNotes([a!.id, b!.id], { done: true })
    expect(useAppStore.getState().data.notes!.every((n) => n.done)).toBe(true)

    // Delete single note pushes rewind-undo and restores on executeUndo
    store.deleteNote(a!.id)
    expect(useAppStore.getState().data.notes?.length).toBe(1)
    expect(useAppStore.getState().undoEntry?.label).toContain('删除')
    useAppStore.getState().executeUndo()
    expect(useAppStore.getState().data.notes?.length).toBe(2)

    // Batch delete + undo
    store.deleteNotesBatch([a!.id, b!.id])
    expect(useAppStore.getState().data.notes).toBeUndefined()
    useAppStore.getState().executeUndo()
    expect(useAppStore.getState().data.notes?.length).toBe(2)
  })

  it('guards dirty review draft on requestNotesTab and marks review saved for Sunday reminder', () => {
    const store = useAppStore.getState()
    store.requestNotesTab('review')
    expect(useAppStore.getState().notesTab).toBe('review')

    // Dirty the review draft
    store.setReviewEdit({ text: '本周完成核心功能迭代' })

    // Switching back to 'notes' must set pendingNotesTab instead of discarding
    store.requestNotesTab('notes')
    expect(useAppStore.getState().notesTab).toBe('review')
    expect(useAppStore.getState().pendingNotesTab).toBe('notes')

    // Cancel keeps user on review tab
    store.resolveLeave('cancel')
    expect(useAppStore.getState().notesTab).toBe('review')
    expect(useAppStore.getState().pendingNotesTab).toBeNull()

    // Save commits draft and switches to notes tab
    store.requestNotesTab('notes')
    store.resolveLeave('save')
    expect(useAppStore.getState().notesTab).toBe('notes')
    expect(useAppStore.getState().reviewDraft.text).toBe('本周完成核心功能迭代')

    // Saving review marks lastReviewSavedWeek and clears Sunday reminder
    const sunday = new Date(2026, 3, 19, 18, 0, 0) // Sunday 2026-04-19
    expect(shouldShowSundayReviewReminder(sunday, useAppStore.getState().data.nowDashboard?.lastReviewSavedWeek)).toBe(true)
    store.markReviewSavedForWeek(dateKey(mondayOf(sunday)))
    expect(shouldShowSundayReviewReminder(sunday, useAppStore.getState().data.nowDashboard?.lastReviewSavedWeek)).toBe(false)
  })
})

describe('static invariants for NotesPage, ReviewPage, review.css & notes.css', () => {
  const root = resolve(__dirname, '..')

  it('preserves review.css .page-switch-* without will-change', () => {
    const css = readFileSync(resolve(root, 'src/renderer/src/styles/theme/review.css'), 'utf8')
    expect(css).not.toMatch(/will-change\s*:/)
    expect(css).toContain('.page-switch-up')
    expect(css).toContain('.page-switch-down')
  })

  it('preserves ReviewPage tutorial anchor, WeekLedger, ReviewRecords, WeekNotesDrawer, and markReviewSavedForWeek', () => {
    const src = readFileSync(resolve(root, 'src/renderer/src/pages/ReviewPage.tsx'), 'utf8')
    expect(src).toContain('data-tutorial-id="review-sliders"')
    expect(src).toContain('WeekLedger')
    expect(src).toContain('ReviewRecords')
    expect(src).toContain('WeekNotesDrawer')
    expect(src).toContain('markReviewSavedForWeek')
  })

  it('ensures NotesPage uses ElasticTabs + requestNotesTab and notes.css obeys glass/viewport rules', () => {
    const notesPageSrc = readFileSync(resolve(root, 'src/renderer/src/pages/NotesPage.tsx'), 'utf8')
    expect(notesPageSrc).toContain('ElasticTabs')
    expect(notesPageSrc).toContain('requestNotesTab')

    const notesCss = readFileSync(resolve(root, 'src/renderer/src/components/notes/notes.css'), 'utf8')
    expect(notesCss).not.toContain('100dvh')
    expect(notesCss).not.toMatch(/backdrop-filter[^;]*url\(/)
  })
})
