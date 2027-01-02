import { create } from 'zustand'
import {
  getAndroidPermissionStatus,
  isAndroidRuntime,
  openAndroidOverlaySettings
} from './androidRuntime'

export const POMODORO_OVERLAY_STORAGE_KEY = 'quadrant-pomodoro-overlay-v1'

function readEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false
  try {
    return localStorage.getItem(POMODORO_OVERLAY_STORAGE_KEY) === 'enabled'
  } catch {
    return false
  }
}

function writeEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (enabled) localStorage.setItem(POMODORO_OVERLAY_STORAGE_KEY, 'enabled')
    else localStorage.removeItem(POMODORO_OVERLAY_STORAGE_KEY)
  } catch {
    // Ignore storage quota / privacy errors.
  }
}

interface PomodoroOverlayStore {
  enabled: boolean
  activeOnScreen: boolean
  setEnabled: (enabled: boolean) => void
  setActiveOnScreen: (active: boolean) => void
}

export const usePomodoroOverlayStore = create<PomodoroOverlayStore>((set) => ({
  enabled: readEnabled(),
  activeOnScreen: false,
  setEnabled: (enabled) => {
    writeEnabled(enabled)
    set((prev) => ({ enabled, activeOnScreen: enabled ? prev.activeOnScreen : false }))
  },
  setActiveOnScreen: (activeOnScreen) => set({ activeOnScreen })
}))

export async function toggleAndroidPomodoroOverlay(): Promise<{
  enabled: boolean
  needsPermission: boolean
}> {
  const store = usePomodoroOverlayStore.getState()
  if (store.enabled) {
    store.setEnabled(false)
    return { enabled: false, needsPermission: false }
  }
  let needsPermission = false
  if (isAndroidRuntime()) {
    const perms = await getAndroidPermissionStatus()
    if (perms && !perms.overlay) {
      needsPermission = true
      await openAndroidOverlaySettings()
    }
  }
  store.setEnabled(true)
  return { enabled: true, needsPermission }
}
