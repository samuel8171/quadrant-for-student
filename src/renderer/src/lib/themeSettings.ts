import { create } from 'zustand'
import type { WindowControlsApi } from '../../../shared/windowControls'

/*
 * ============================================================ 颜色主题设置
 *
 * 与液态玻璃设置一样属于**设备级偏好**，走 localStorage，不进 AppData：
 * 同一个账号在白天的电脑和夜里的手机上本来就该各用各的主题，
 * 而且写进 AppData 要同步改 types / appDataCodec 两处校验，不值得。
 *
 * 落到 DOM 上只有两个属性，CSS 只认它们：
 *   html[data-theme='light' | 'dark']      已解析的主题（「跟随系统」在这里已经算好）
 *   html[data-light-style='blend' | ...]   浅色主题的风格，深色时也保留，切换无闪烁
 *
 * ⚠️ index.html 的 <head> 里有一段同语义的内联脚本，在样式表生效前打上这两个属性，
 *    避免浅色用户每次冷启动先闪一帧深色。改存储键或取值时两处一起改。
 */

export type ThemeMode = 'system' | 'light' | 'dark'
export type LightStyle = 'blend' | 'paper' | 'frost' | 'liquid'
export type ResolvedTheme = 'light' | 'dark'

export interface ThemeSettings {
  mode: ThemeMode
  lightStyle: LightStyle
}

export const THEME_DEFAULTS: ThemeSettings = { mode: 'system', lightStyle: 'blend' }

export const THEME_MODES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' }
]

export const LIGHT_STYLES: { value: LightStyle; label: string; hint: string }[] = [
  { value: 'blend', label: '融合', hint: '暖白底色配磨砂玻璃面板' },
  { value: 'paper', label: '暖白', hint: '实色纸面，对比最稳' },
  { value: 'frost', label: '磨砂', hint: '淡彩背景，面板通透' },
  { value: 'liquid', label: '液态玻璃', hint: '透明背景，少磨砂强晶透' }
]

export const THEME_STORE_KEY = 'quadrant-theme-v1'
const LIGHT_QUERY = '(prefers-color-scheme: light)'

/** 浏览器 / 系统栏颜色，与各主题的 --bg 保持一致 */
const BAR_COLORS: Record<ResolvedTheme | `light-${LightStyle}`, string> = {
  dark: '#0f1115',
  light: '#f5f3ef',
  'light-blend': '#f5f3ef',
  'light-paper': '#f4f2ee',
  'light-frost': '#eef2f8',
  'light-liquid': '#f2f5fb'
}

export function sanitizeTheme(input: Partial<ThemeSettings> | null | undefined): ThemeSettings {
  const mode = THEME_MODES.some(m => m.value === input?.mode) ? (input!.mode as ThemeMode) : THEME_DEFAULTS.mode
  const lightStyle = LIGHT_STYLES.some(s => s.value === input?.lightStyle)
    ? (input!.lightStyle as LightStyle)
    : THEME_DEFAULTS.lightStyle
  return { mode, lightStyle }
}

function read(): ThemeSettings {
  if (typeof localStorage === 'undefined') return { ...THEME_DEFAULTS }
  try {
    return sanitizeTheme(JSON.parse(localStorage.getItem(THEME_STORE_KEY) ?? 'null'))
  } catch {
    return { ...THEME_DEFAULTS }
  }
}

function persist(s: ThemeSettings): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(THEME_STORE_KEY, JSON.stringify(s))
  } catch {
    // 存不下只影响下次启动，不影响本次会话
  }
}

function systemPrefersLight(): boolean {
  return typeof matchMedia === 'function' && matchMedia(LIGHT_QUERY).matches
}

export function resolveTheme(mode: ThemeMode, prefersLight = systemPrefersLight()): ResolvedTheme {
  if (mode === 'system') return prefersLight ? 'light' : 'dark'
  return mode
}

export function applyTheme(resolved: ResolvedTheme, lightStyle: LightStyle, mode: ThemeMode = resolved): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = resolved
  root.dataset.lightStyle = lightStyle
  root.style.colorScheme = resolved
  const color = resolved === 'light' ? BAR_COLORS[`light-${lightStyle}`] : BAR_COLORS.dark
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
  }
  meta.content = color
  if (typeof window !== 'undefined') {
    ;(window as Window & { quadrantWindow?: WindowControlsApi }).quadrantWindow?.setTheme?.(mode, color)
  }
}

interface ThemeStore extends ThemeSettings {
  resolved: ResolvedTheme
  set: (patch: Partial<ThemeSettings>) => void
}

export const useThemeStore = create<ThemeStore>((set, get) => {
  const initial = read()
  const resolved = resolveTheme(initial.mode)
  applyTheme(resolved, initial.lightStyle, initial.mode)

  if (typeof matchMedia === 'function') {
    matchMedia(LIGHT_QUERY).addEventListener('change', event => {
      const { mode, lightStyle } = get()
      if (mode !== 'system') return
      const next = resolveTheme(mode, event.matches)
      set({ resolved: next })
      applyTheme(next, lightStyle, mode)
    })
  }

  return {
    ...initial,
    resolved,
    set: patch => {
      const next = sanitizeTheme({ mode: get().mode, lightStyle: get().lightStyle, ...patch })
      const nextResolved = resolveTheme(next.mode)
      set({ ...next, resolved: nextResolved })
      persist(next)
      applyTheme(nextResolved, next.lightStyle, next.mode)
    }
  }
})

/** 在 React 挂载前调用一次：确保监听器就位、属性与存储一致 */
export function startTheme(): void {
  useThemeStore.getState()
}
