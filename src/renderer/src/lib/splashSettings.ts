import { create } from 'zustand'

export const SPLASH_ENABLED_DEFAULT = true
export const SPLASH_SETTINGS_KEY = 'quadrant-splash-enabled-v1'

export function sanitizeSplashEnabled(input: unknown): boolean {
  if (input === false || input === 'false' || input === '0' || input === 0) return false
  return SPLASH_ENABLED_DEFAULT
}

export function readSplashEnabled(): boolean {
  if (typeof localStorage === 'undefined') return SPLASH_ENABLED_DEFAULT
  try {
    const raw = localStorage.getItem(SPLASH_SETTINGS_KEY)
    return raw === null ? SPLASH_ENABLED_DEFAULT : sanitizeSplashEnabled(raw)
  } catch {
    return SPLASH_ENABLED_DEFAULT
  }
}

function persistSplashEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(SPLASH_SETTINGS_KEY, enabled ? 'true' : 'false')
  } catch {
    // 忽略受限存储环境的写入失败
  }
}

interface SplashSettingsStore {
  enabled: boolean
  setEnabled: (enabled: boolean) => void
  reset: () => void
}

export const useSplashSettingsStore = create<SplashSettingsStore>((set) => ({
  enabled: readSplashEnabled(),
  setEnabled: (next) => {
    const sanitized = sanitizeSplashEnabled(next)
    set({ enabled: sanitized })
    persistSplashEnabled(sanitized)
  },
  reset: () => {
    set({ enabled: SPLASH_ENABLED_DEFAULT })
    persistSplashEnabled(SPLASH_ENABLED_DEFAULT)
  }
}))
