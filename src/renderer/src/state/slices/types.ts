import type {
  AppData,
  CategoryIconId,
  CustomCountdown,
  EventCategory,
  EventGroup,
  LedgerEntry,
  NoteItem,
  NoteRepeatRule,
  Quadrant,
  QuadrantEvent,
  ReviewDraft,
  WeekEvent,
  WeekPreset
} from '../../../../shared/types'
import type { Timetable } from '../../../../shared/timetable'
import type { CommitmentScope, CommitmentSource } from '../../../../shared/commitments'
import type { MoneyQuotaPatch } from '../../../../shared/money'
import type { ViewState } from '../../lib/quadrantMath'

export type Page = 'now' | 'quadrant' | 'weekly' | 'notes' | 'mine'
export type NavPageTarget = Page | 'goals' | 'review'
export type NotesTab = 'notes' | 'review'
export type PomodoroMode = 'work' | 'rest'
export type PomodoroStatus = 'idle' | 'running' | 'paused'
export type PlannerTarget = {
  kind: 'week' | 'courses' | 'day' | 'commitments' | 'settlement'
  date: string
  scope?: 'day' | 'week'
}

export interface UndoEntry {
  id: string
  label: string
  detail?: string
  createdAt: number
  durationMs: number
  restore: () => void
}

export type PushUndoInput = Omit<UndoEntry, 'id' | 'createdAt' | 'durationMs'> & {
  durationMs?: number
}

export interface NoteCreateInput {
  title: string
  body?: string
  dueDate?: string
  dueTimeMin?: number
  repeatRule?: NoteRepeatRule
  categoryId?: string
  pinned?: boolean
  starred?: boolean
}

export type NotePatchInput = Partial<Omit<NoteItem, 'id' | 'createdAt'>>

export interface DayAnswers {
  videoMin: number
  gameMin: number
  latePhone: boolean
}

export interface CommitmentWindowFields {
  scope: CommitmentScope
  date: string
  durationMin?: number
}

export type CommitmentSlot = Pick<WeekEvent, 'date' | 'startMin' | 'endMin'>
export type CompletionBilling = { actualMin: number; nowMin: number }
export type WeekSyncResult =
  | { ok: true }
  | { ok: false; reason: 'quadrant-full' | 'commitment-schedule' }

export interface AppState {
  data: AppData
  page: Page
  activeGoalId: string | null
  loaded: boolean
  storageNotice: string
  recoveryMode: boolean
  init: () => Promise<void>
  setPage: (page: NavPageTarget) => void
  notesTab: NotesTab
  pendingNotesTab: NotesTab | null
  nowGoalsStackOpen: boolean
  setNowGoalsStackOpen: (open: boolean) => void
  openGoalsView: (goalId?: string) => void
  requestNotesTab: (tab: NotesTab) => void
  quadrantCardToOpen: string | null
  openQuadrantCard: (id: string) => void
  clearQuadrantCardToOpen: () => void
  openGoal: (id: string) => void
  closeGoal: () => void
  addGoal: (type: 'long' | 'short', title: string) => void
  toggleGoal: (id: string) => void
  updateGoalTitle: (id: string, title: string) => void
  updateGoalRemark: (id: string, remark: string) => void
  deleteGoal: (id: string) => void
  addGroup: (goalId: string) => void
  renameGroup: (goalId: string, group: number, title: string) => void
  removeGroup: (goalId: string, group: number) => void
  addSubtask: (goalId: string, title: string, group: number) => void
  toggleSubtask: (goalId: string, subtaskId: string) => void
  updateSubtaskTitle: (goalId: string, subtaskId: string, title: string) => void
  updateSubtaskRemark: (goalId: string, subtaskId: string, remark: string) => void
  deleteSubtask: (goalId: string, subtaskId: string) => void
  addEvent: (
    text: string,
    quadrant: Quadrant,
    worldX: number,
    worldY: number,
    view: ViewState,
    categoryId?: string
  ) => void
  updateEvent: (id: string, patch: Partial<QuadrantEvent>, view: ViewState) => void
  deleteEvent: (id: string, cancelBinding?: boolean) => void
  moveEvent: (id: string, worldX: number, worldY: number, view: ViewState) => void
  moveEventToQuadrant: (id: string, quadrant: Quadrant) => void
  createEmptyEventGroup: (fields: Omit<EventGroup, 'id'>) => string
  createEventGroupWithEvents: (
    fields: Omit<EventGroup, 'id'>,
    eventIds: string[],
    moveEventId?: string,
    quadrant?: Quadrant
  ) => string
  renameEventGroup: (id: string, name: string) => void
  deleteEventGroup: (id: string) => void
  assignEventToGroup: (
    eventId: string,
    groupId: string | undefined,
    quadrant?: Quadrant,
    targetPoint?: { x: number; y: number }
  ) => void
  moveEventGroup: (
    eventId: string,
    quadrant: Quadrant,
    deltaX?: number,
    deltaY?: number,
    anchorPoint?: { x: number; y: number }
  ) => void
  moveEventGroupById: (
    groupId: string,
    quadrant: Quadrant,
    anchorPoint?: { x: number; y: number }
  ) => void
  moveEventGroupAnchor: (groupId: string, x: number, y: number) => void
  duplicateEvent: (id: string, view: ViewState) => string | null
  copyEvent: (id: string) => void
  cutEvent: (id: string) => void
  pasteEvent: (view: ViewState, targetX?: number, targetY?: number) => void
  applyEscalations: () => void
  addCategory: (fields: { name: string; color: string; icon: CategoryIconId }) => EventCategory | null
  updateCategory: (id: string, patch: Partial<Pick<EventCategory, 'name' | 'color' | 'icon'>>) => void
  deleteCategory: (id: string) => void
  addPreset: (fields: {
    title: string
    color: string
    categoryId?: string
    quadrant: Quadrant
    durationMin: number
    remark: string
  }) => void
  updatePreset: (id: string, patch: Partial<WeekPreset>) => void
  deletePreset: (id: string) => void
  setPresetOrder: (ids: string[]) => void
  addWeekEvent: (fields: {
    date: string
    title: string
    color: string
    categoryId?: string
    quadrant: Quadrant
    startMin: number
    endMin: number
    remark: string
    presetId?: string
    showInQuadrant?: boolean
  }) => WeekSyncResult
  updateWeekEvent: (id: string, patch: Partial<WeekEvent>) => WeekSyncResult
  deleteWeekEvent: (id: string) => void
  moveWeekEvent: (id: string, startMin: number) => void
  setWeekCounterOffset: (offset: number) => void
  setTimetable: (timetable: Timetable) => boolean
  bindCommitment: (cardId: string, fields: CommitmentWindowFields & { timeZone: string }) => string | null
  changeCommitmentWindow: (id: string, fields: CommitmentWindowFields) => boolean
  scheduleCommitment: (id: string, slot: CommitmentSlot) => boolean
  cancelCommitment: (id: string) => boolean
  completeCommitment: (
    id: string,
    actualDate: string,
    source: CommitmentSource,
    billing?: CompletionBilling
  ) => boolean
  saveNow: () => Promise<void>
  importBackupData: (data: AppData) => Promise<{ ok: boolean; error?: string }>
  tutorialSandbox: boolean
  enterTutorialSandbox: (fixtureData: AppData) => Promise<void>
  exitTutorialSandbox: (keepFixture?: boolean) => void
  reviewDraft: ReviewDraft
  reviewEdit: ReviewDraft
  reviewOpen: boolean
  pendingReviewClose: boolean
  pendingPage: Page | null
  openReview: () => void
  closeReview: () => void
  setReviewEdit: (patch: Partial<ReviewDraft>) => void
  saveReviewDraft: () => void
  discardReviewDraft: () => void
  requestPage: (page: NavPageTarget) => void
  plannerTarget: PlannerTarget | null
  openPlannerTarget: (target: PlannerTarget) => void
  clearPlannerTarget: () => void
  resolveLeave: (action: 'save' | 'discard' | 'cancel') => void
  // Pomodoro slice (survives tab switching, persisted in localStorage)
  pomodoroMode: PomodoroMode
  pomodoroStatus: PomodoroStatus
  pomodoroWorkMin: number
  pomodoroRestMin: number
  pomodoroLongRestMin: number
  pomodoroCyclesTotal: number
  pomodoroCycleIndex: number
  pomodoroCompletedInCycle: number
  pomodoroRemainingMs: number
  pomodoroTargetEndMs: number | null
  pomodoroFullscreen: boolean
  pomodoroTaskLabel: string
  startPomodoro: (nowMs?: number) => void
  pausePomodoro: (nowMs?: number) => void
  resumePomodoro: (nowMs?: number) => void
  togglePomodoro: (nowMs?: number) => void
  resetPomodoro: () => void
  skipPomodoroPhase: () => void
  setPomodoroMode: (mode: PomodoroMode) => void
  setPomodoroDurations: (patch: {
    workMin?: number
    restMin?: number
    longRestMin?: number
    cyclesTotal?: number
  }) => void
  setPomodoroFullscreen: (open: boolean) => void
  setPomodoroTaskLabel: (label: string) => void
  tickPomodoro: (nowMs?: number) => void
  // Notes slice (persisted in AppData.notes)
  addNote: (input: NoteCreateInput) => NoteItem | null
  updateNote: (id: string, patch: NotePatchInput) => void
  deleteNote: (id: string) => void
  deleteNotesBatch: (ids: readonly string[]) => void
  toggleNoteDone: (id: string, options?: { skipRepeatAdvance?: boolean }) => void
  toggleNotePin: (id: string) => void
  toggleNoteStar: (id: string) => void
  snoozeNote: (id: string, snoozedUntil: string, nextDueDate?: string) => void
  batchUpdateNotes: (
    ids: readonly string[],
    patch: Partial<Pick<NoteItem, 'done' | 'pinned' | 'starred'>>
  ) => void
  restoreNotesSnapshot: (notes: NoteItem[]) => void
  // Now dashboard slice (persisted in AppData.nowDashboard)
  setMotto: (motto: string) => void
  addCountdown: (title: string, targetDate: string) => CustomCountdown | null
  updateCountdown: (id: string, patch: Partial<Pick<CustomCountdown, 'title' | 'targetDate'>>) => void
  deleteCountdown: (id: string) => void
  markReviewSavedForWeek: (weekMonday: string) => void
  recordFocusSession: (date: string) => void
  // Global undo slice (in-memory, powers DawnUI rewind-undo)
  undoEntry: UndoEntry | null
  pushUndo: (input: PushUndoInput) => void
  executeUndo: () => void
  dismissUndo: () => void
  setMoneyEnabled: (enabled: boolean) => void
  updateMoneyQuotas: (patch: MoneyQuotaPatch, mode: 'immediate' | 'next-week') => void
  clearPendingMoneyConfig: () => void
  applyPendingMoney: () => void
  rolloverMoneyWeek: () => void
  materializeLedgerDays: () => void
  abandonExpiredLedgerDays: () => void
  commitDaySettlement: (date: string, entries: LedgerEntry[], answers: DayAnswers) => void
  markRestDay: (date: string, answers: DayAnswers) => void
  addUnplannedEntry: (date: string, entry: LedgerEntry) => void
  removeUnplannedEntry: (date: string, entryId: string) => void
  completeQuadrantEvent: (
    event: QuadrantEvent,
    answer: { billable: boolean; actualMin: number },
    nowMin: number,
    date: string
  ) => boolean
  confirmNight: (previousDate: string, answer: { worked: boolean; endMin?: number }) => void
}

export type AppStoreSet = (
  partial: AppState | Partial<AppState> | ((state: AppState) => AppState | Partial<AppState>)
) => void
export type AppStoreGet = () => AppState

export interface StoreRuntimeDeps {
  saveSoon: (data: AppData) => void
}
