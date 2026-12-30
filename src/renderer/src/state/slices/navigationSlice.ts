import { reviewDirty } from '../../lib/reviewRules'
import type { AppState, AppStoreGet, AppStoreSet, NavPageTarget, NotesTab, Page } from './types'

function normalizeTarget(target: NavPageTarget): {
  page: Page
  openGoals: boolean
  openReviewTab: boolean
} {
  if (target === 'goals') return { page: 'now', openGoals: true, openReviewTab: false }
  if (target === 'review') return { page: 'notes', openGoals: false, openReviewTab: true }
  return { page: target, openGoals: false, openReviewTab: false }
}

function isInReviewTab(s: Pick<AppState, 'page' | 'notesTab' | 'reviewOpen'>): boolean {
  return (s.page === 'notes' && s.notesTab === 'review') || s.reviewOpen
}

export function createNavigationSlice(
  set: AppStoreSet,
  get: AppStoreGet
): Pick<
  AppState,
  | 'page'
  | 'notesTab'
  | 'pendingNotesTab'
  | 'nowGoalsStackOpen'
  | 'reviewDraft'
  | 'reviewEdit'
  | 'reviewOpen'
  | 'pendingReviewClose'
  | 'pendingPage'
  | 'plannerTarget'
  | 'quadrantCardToOpen'
  | 'openPlannerTarget'
  | 'clearPlannerTarget'
  | 'setPage'
  | 'setNowGoalsStackOpen'
  | 'openGoalsView'
  | 'requestNotesTab'
  | 'openReview'
  | 'closeReview'
  | 'openQuadrantCard'
  | 'clearQuadrantCardToOpen'
  | 'setReviewEdit'
  | 'saveReviewDraft'
  | 'discardReviewDraft'
  | 'requestPage'
  | 'resolveLeave'
> {
  let pendingOpenGoals = false

  return {
    page: 'now',
    notesTab: 'notes',
    pendingNotesTab: null,
    nowGoalsStackOpen: false,
    reviewDraft: { completion: 0, quality: 0, stress: 0, text: '' },
    reviewEdit: { completion: 0, quality: 0, stress: 0, text: '' },
    reviewOpen: false,
    pendingReviewClose: false,
    pendingPage: null,
    plannerTarget: null,

    openPlannerTarget: (target) => {
      set({ plannerTarget: target })
      get().requestPage('weekly')
    },

    clearPlannerTarget: () => set({ plannerTarget: null }),

    setPage: (target) => {
      const normalized = normalizeTarget(target)
      pendingOpenGoals = false
      set((s) => {
        const nextNotesTab: NotesTab = normalized.openReviewTab ? 'review' : s.notesTab
        return {
          page: normalized.page,
          notesTab: nextNotesTab,
          nowGoalsStackOpen: normalized.openGoals ? true : s.nowGoalsStackOpen,
          reviewOpen: normalized.page === 'notes' && nextNotesTab === 'review',
          pendingPage: null,
          pendingNotesTab: null,
          pendingReviewClose: false
        }
      })
    },

    setNowGoalsStackOpen: (open) => set({ nowGoalsStackOpen: open }),

    openGoalsView: (goalId) => {
      pendingOpenGoals = false
      set((s) => ({
        page: 'now',
        nowGoalsStackOpen: true,
        ...(goalId !== undefined ? { activeGoalId: goalId } : {}),
        reviewOpen: false,
        pendingPage: null,
        pendingNotesTab: null,
        pendingReviewClose: false,
        notesTab: s.notesTab
      }))
    },

    requestNotesTab: (tab) => {
      const s = get()
      if (s.notesTab === tab && s.page === 'notes') return
      if (isInReviewTab(s) && tab !== 'review' && reviewDirty(s.reviewEdit, s.reviewDraft)) {
        pendingOpenGoals = false
        set({ pendingNotesTab: tab, pendingPage: null, pendingReviewClose: false })
        return
      }
      pendingOpenGoals = false
      set({
        page: 'notes',
        notesTab: tab,
        reviewOpen: tab === 'review',
        pendingNotesTab: null,
        pendingPage: null,
        pendingReviewClose: false
      })
    },

    openReview: () => {
      pendingOpenGoals = false
      set({
        page: 'notes',
        notesTab: 'review',
        reviewOpen: true,
        pendingPage: null,
        pendingNotesTab: null,
        pendingReviewClose: false
      })
    },

    closeReview: () => {
      get().requestNotesTab('notes')
    },

    quadrantCardToOpen: null,
    openQuadrantCard: (id) =>
      set({
        page: 'quadrant',
        reviewOpen: false,
        pendingPage: null,
        pendingNotesTab: null,
        pendingReviewClose: false,
        quadrantCardToOpen: id
      }),
    clearQuadrantCardToOpen: () => set({ quadrantCardToOpen: null }),
    setReviewEdit: (patch) => set((s) => ({ reviewEdit: { ...s.reviewEdit, ...patch } })),
    saveReviewDraft: () => set((s) => ({ reviewDraft: s.reviewEdit })),
    discardReviewDraft: () => set((s) => ({ reviewEdit: s.reviewDraft })),

    requestPage: (target) => {
      const s = get()
      const normalized = normalizeTarget(target)
      const inReview = isInReviewTab(s)
      const dirty = reviewDirty(s.reviewEdit, s.reviewDraft)

      if (normalized.openReviewTab) {
        pendingOpenGoals = false
        set({
          page: 'notes',
          notesTab: 'review',
          reviewOpen: true,
          pendingPage: null,
          pendingNotesTab: null,
          pendingReviewClose: false
        })
        return
      }

      if (inReview && dirty && normalized.page !== 'notes') {
        pendingOpenGoals = normalized.openGoals
        set({ pendingPage: normalized.page, pendingNotesTab: null, pendingReviewClose: false })
        return
      }

      pendingOpenGoals = false
      set((prev) => ({
        page: normalized.page,
        nowGoalsStackOpen: normalized.openGoals ? true : prev.nowGoalsStackOpen,
        reviewOpen: normalized.page === 'notes' && prev.notesTab === 'review',
        pendingPage: null,
        pendingNotesTab: null,
        pendingReviewClose: false
      }))
    },

    resolveLeave: (action) => {
      const s = get()
      const targetPage = s.pendingPage
      const targetNotesTab = s.pendingNotesTab
      const closingReview = s.pendingReviewClose
      if (!targetPage && !targetNotesTab && !closingReview) return
      const shouldOpenGoals = pendingOpenGoals
      pendingOpenGoals = false

      if (action === 'save') set({ reviewDraft: s.reviewEdit })
      if (action === 'discard') set({ reviewEdit: s.reviewDraft })

      if (action !== 'cancel') {
        if (targetPage) {
          set((prev) => ({
            page: targetPage,
            nowGoalsStackOpen: shouldOpenGoals ? true : prev.nowGoalsStackOpen,
            reviewOpen: targetPage === 'notes' && prev.notesTab === 'review'
          }))
        } else if (targetNotesTab) {
          set({
            notesTab: targetNotesTab,
            reviewOpen: targetNotesTab === 'review'
          })
        } else if (closingReview) {
          set({ notesTab: 'notes', reviewOpen: false })
        }
      } else if (targetPage === 'weekly') {
        set({ plannerTarget: null })
      }
      set({ pendingPage: null, pendingNotesTab: null, pendingReviewClose: false })
    }
  }
}
