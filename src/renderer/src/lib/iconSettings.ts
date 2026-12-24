import { create } from 'zustand'
import type { WindowControlsApi } from '../../../shared/windowControls'

export type AppIconStyle = 'modern' | 'classic'

export const ICON_STYLE_DEFAULT: AppIconStyle = 'modern'
export const ICON_STORE_KEY = 'quadrant-icon-style-v1'

export const ICON_STYLES: readonly { value: AppIconStyle; label: string; hint: string }[] = [
  { value: 'modern', label: '现代波纹', hint: '默认图标 · 同心波纹 Lottie 开屏' },
  { value: 'classic', label: '经典图标', hint: '原有蓝格 · 象限聚变 Lottie 开屏' }
]

export function sanitizeIconStyle(input: unknown): AppIconStyle {
  return input === 'classic' ? 'classic' : 'modern'
}

function read(): AppIconStyle {
  if (typeof localStorage === 'undefined') return ICON_STYLE_DEFAULT
  try {
    return sanitizeIconStyle(localStorage.getItem(ICON_STORE_KEY))
  } catch {
    return ICON_STYLE_DEFAULT
  }
}

function persist(style: AppIconStyle): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(ICON_STORE_KEY, style)
  } catch {
    // 忽略受限存储环境的写入失败
  }
}

export function applyIconStyle(style: AppIconStyle): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.iconStyle = style
    const svgFavicon = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]')
    if (svgFavicon) {
      svgFavicon.href = style === 'classic' ? './icons/icon-classic.svg' : './icons/icon.svg'
    }
    const pngFavicon = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/png"]')
    if (pngFavicon) {
      pngFavicon.href = style === 'classic' ? './icons/favicon-classic-64.png' : './icons/favicon-64.png'
    }
  }
  if (typeof window !== 'undefined') {
    ;(window as Window & { quadrantWindow?: WindowControlsApi }).quadrantWindow?.setIcon?.(style)
  }
}

interface IconStore {
  style: AppIconStyle
  setStyle: (style: AppIconStyle) => void
  reset: () => void
}

export const useIconStore = create<IconStore>((set) => {
  const initial = read()
  applyIconStyle(initial)
  return {
    style: initial,
    setStyle: (next) => {
      const sanitized = sanitizeIconStyle(next)
      set({ style: sanitized })
      persist(sanitized)
      applyIconStyle(sanitized)
    },
    reset: () => {
      set({ style: ICON_STYLE_DEFAULT })
      persist(ICON_STYLE_DEFAULT)
      applyIconStyle(ICON_STYLE_DEFAULT)
    }
  }
})

/** 在 React 挂载前调用一次：确保图标属性、favicon 与窗口图标同步 */
export function startIconStyle(): void {
  useIconStore.getState()
}
