import { reviewDirty } from '../../lib/reviewRules'
import type { AppState, AppStoreGet, AppStoreSet } from './types'

export function createNavigationSlice(
  set: AppStoreSet,
  get: AppStoreGet
): Pick<
  AppState,
  | 'page'
  | 'reviewDraft'
  | 'reviewEdit'
  | 'pendingPage'
  | 'plannerTarget'
  | 'quadrantCardToOpen'
  | 'openPlannerTarget'
  | 'clearPlannerTarget'
  | 'setPage'
  | 'openQuadrantCard'
  | 'clearQuadrantCardToOpen'
  | 'setReviewEdit'
  | 'saveReviewDraft'
  | 'discardReviewDraft'
  | 'requestPage'
  | 'resolveLeave'
> {
  return {
    page: 'goals',
    reviewDraft: { completion: 0, quality: 0, stress: 0, text: '' },
    reviewEdit: { completion: 0, quality: 0, stress: 0, text: '' },
    pendingPage: null,
    plannerTarget: null,
    openPlannerTarget: (target) => {
      set({ plannerTarget: target })
      get().requestPage('weekly')
    },
    clearPlannerTarget: () => set({ plannerTarget: null }),
    setPage: (page) => set({ page }),
    quadrantCardToOpen: null,
    openQuadrantCard: (id) => set({ page: 'quadrant', quadrantCardToOpen: id }),
    clearQuadrantCardToOpen: () => set({ quadrantCardToOpen: null }),
    setReviewEdit: (patch) => set((s) => ({ reviewEdit: { ...s.reviewEdit, ...patch } })),
    saveReviewDraft: () => set((s) => ({ reviewDraft: s.reviewEdit })),
    discardReviewDraft: () => set((s) => ({ reviewEdit: s.reviewDraft })),
    requestPage: (page) => {
      const s = get()
      if (s.page === 'review' && reviewDirty(s.reviewEdit, s.reviewDraft)) {
        set({ pendingPage: page })
      } else {
        set({ page })
      }
    },
    resolveLeave: (action) => {
      const s = get()
      const target = s.pendingPage
      if (!target) return
      if (action === 'save') set({ reviewDraft: s.reviewEdit })
      if (action === 'discard') set({ reviewEdit: s.reviewDraft })
      if (action !== 'cancel') set({ page: target })
      else if (target === 'weekly') set({ plannerTarget: null })
      set({ pendingPage: null })
    }
  }
}
