import { defaultData } from '../../../../shared/defaults'
import type { AppData, ReviewDraft } from '../../../../shared/types'
import { getPlatformApi } from '../../lib/platformApi'
import type { AppState, AppStoreGet, AppStoreSet, Page } from './types'

let saveTimer: ReturnType<typeof setTimeout> | null = null
let pendingSaveData: AppData | null = null
let persistenceReady = false
let tutorialSnapshot: {
  data: AppData
  activeGoalId: string | null
  page: Page
  reviewDraft: ReviewDraft
  reviewEdit: ReviewDraft
  storageNotice: string
  recoveryMode: boolean
} | null = null

export interface LocalStoreController {
  saveSoon: (data: AppData) => void
  resetForTests: () => void
  createSlice: (set: AppStoreSet, get: AppStoreGet) => Pick<
    AppState,
    | 'loaded'
    | 'storageNotice'
    | 'recoveryMode'
    | 'tutorialSandbox'
    | 'init'
    | 'saveNow'
    | 'enterTutorialSandbox'
    | 'exitTutorialSandbox'
    | 'importBackupData'
  >
}

export function createLocalStoreController(maintainLedger: () => void): LocalStoreController {
  let getStateRef: AppStoreGet | null = null
  let setStateRef: AppStoreSet | null = null

  async function persistLocal(data: AppData): Promise<void> {
    if (getStateRef?.().tutorialSandbox) return
    try {
      await getPlatformApi().saveData(data)
    } catch (error) {
      setStateRef?.({
        storageNotice: error instanceof Error ? error.message : '保存本地存档失败'
      })
    }
  }

  function saveSoon(data: AppData): void {
    const state = getStateRef?.()
    if (!persistenceReady || !state || state.recoveryMode || state.tutorialSandbox) return
    pendingSaveData = data
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      const next = pendingSaveData
      pendingSaveData = null
      if (next && !getStateRef?.().tutorialSandbox) void persistLocal(next)
    }, 500)
  }

  async function flushLocalSave(): Promise<void> {
    const state = getStateRef?.()
    if (state?.tutorialSandbox) return
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    const next = pendingSaveData
    pendingSaveData = null
    if (next && persistenceReady && !state?.recoveryMode) {
      await persistLocal(next)
    }
  }

  function resetForTests(): void {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    pendingSaveData = null
    persistenceReady = false
    tutorialSnapshot = null
  }

  return {
    saveSoon,
    resetForTests,
    createSlice: (set, get) => {
      setStateRef = set
      getStateRef = get
      return {
        loaded: false,
        storageNotice: '',
        recoveryMode: false,
        tutorialSandbox: false,
        init: async () => {
          const api = getPlatformApi()
          try {
            const snap = api.loadSnapshot
              ? await api.loadSnapshot()
              : { kind: 'ready' as const, data: await api.loadData() }
            if (snap.kind === 'recovery') {
              persistenceReady = false
              set({
                data: snap.data,
                loaded: true,
                recoveryMode: true,
                storageNotice: '检测到无法完整读取的存档，已进入只读恢复模式以保留原始数据。'
              })
              return
            }
            persistenceReady = true
            set({ data: snap.data, loaded: true, recoveryMode: false, storageNotice: '' })
            maintainLedger()
          } catch {
            persistenceReady = false
            set({
              data: defaultData(),
              loaded: true,
              recoveryMode: true,
              storageNotice: '读取本地存档失败，已进入只读保护模式。'
            })
          }
        },
        saveNow: () => flushLocalSave(),
        enterTutorialSandbox: async (fixtureData) => {
          if (!get().tutorialSandbox) {
            await flushLocalSave().catch(() => undefined)
            const cur = get()
            tutorialSnapshot = {
              data: cur.data,
              activeGoalId: cur.activeGoalId,
              page: cur.page,
              reviewDraft: cur.reviewDraft,
              reviewEdit: cur.reviewEdit,
              storageNotice: cur.storageNotice,
              recoveryMode: cur.recoveryMode
            }
          }
          set({
            tutorialSandbox: true,
            data: fixtureData,
            activeGoalId: null,
            recoveryMode: false,
            storageNotice: '',
            pendingPage: null,
            pendingNotesTab: null,
            pendingReviewClose: false,
            undoEntry: null,
            reviewDraft: { completion: 0, quality: 0, stress: 0, text: '' },
            reviewEdit: {
              completion: 7,
              quality: 8,
              stress: 4,
              text: '本周按计划完成了高数习题与六级词汇复习，下周注意减少深夜刷手机。'
            }
          })
        },
        exitTutorialSandbox: (keepFixture = false) => {
          if (!get().tutorialSandbox) return
          const saved = tutorialSnapshot
          tutorialSnapshot = null
          if (keepFixture) {
            const finalData = get().data
            set({ tutorialSandbox: false, activeGoalId: null, nowGoalsStackOpen: false, pendingPage: null, pendingNotesTab: null, pendingReviewClose: false, undoEntry: null, plannerTarget: null })
            saveSoon(finalData)
            return
          }
          if (saved) {
            set({
              tutorialSandbox: false,
              data: saved.data,
              activeGoalId: saved.activeGoalId,
              page: saved.page,
              reviewDraft: saved.reviewDraft,
              reviewEdit: saved.reviewEdit,
              storageNotice: saved.storageNotice,
              recoveryMode: saved.recoveryMode,
              nowGoalsStackOpen: false,
              pendingPage: null,
              pendingNotesTab: null,
              pendingReviewClose: false,
              undoEntry: null,
              plannerTarget: null
            })
          } else {
            set({ tutorialSandbox: false, activeGoalId: null, nowGoalsStackOpen: false, pendingPage: null, pendingNotesTab: null, pendingReviewClose: false, undoEntry: null, plannerTarget: null })
          }
        },
        importBackupData: async (incoming) => {
          if (get().tutorialSandbox) {
            return { ok: false, error: '教程模式下暂不支持导入备份，请先退出教程。' }
          }
          if (get().recoveryMode) {
            return { ok: false, error: '当前处于恢复预览模式，已禁用覆盖导入以保护原始存档。' }
          }
          try {
            const previous = get().data
            try {
              if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem('quadrant-web-data-conflict-snapshot', JSON.stringify(previous))
              }
            } catch {
              /* ignore quota errors when storing local safety copy */
            }
            if (saveTimer) {
              clearTimeout(saveTimer)
              saveTimer = null
            }
            pendingSaveData = null
            await getPlatformApi().saveData(incoming)
            persistenceReady = true
            set({ data: incoming, storageNotice: '', recoveryMode: false })
            maintainLedger()
            return { ok: true }
          } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : '导入备份失败' }
          }
        }
      }
    }
  }
}
