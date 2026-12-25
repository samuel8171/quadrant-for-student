import { useReducedMotion } from 'motion/react'
import { create } from 'zustand'

export type MotionMode = 'full' | 'reduced'
export type EffectiveMotionMode = 'full' | 'reduced' | 'os-reduced'

export const MOTION_MODE_DEFAULT: MotionMode = 'full'
export const MOTION_SETTINGS_KEY = 'quadrant-motion-mode-v1'

export const MOTION_MODES: readonly { value: MotionMode; label: string; hint: string }[] = [
  {
    value: 'full',
    label: '完整动画',
    hint: '保留弹窗、菜单与全屏面板的形变展开与收起动画（已优化尾帧平滑收敛）'
  },
  {
    value: 'reduced',
    label: '更少动画',
    hint: '弹窗、菜单与全屏面板改为轻盈淡入淡出，减轻平板与低功耗设备渲染负担'
  }
] as const

export function sanitizeMotionMode(input: unknown): MotionMode {
  return input === 'reduced' ? 'reduced' : MOTION_MODE_DEFAULT
}

export function readMotionMode(): MotionMode {
  if (typeof localStorage === 'undefined') return MOTION_MODE_DEFAULT
  try {
    return sanitizeMotionMode(localStorage.getItem(MOTION_SETTINGS_KEY))
  } catch {
    return MOTION_MODE_DEFAULT
  }
}

function persistMotionMode(mode: MotionMode): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(MOTION_SETTINGS_KEY, mode)
  } catch {
    // 忽略受限存储环境的写入失败
  }
}

interface MotionSettingsStore {
  mode: MotionMode
  setMode: (mode: MotionMode) => void
  reset: () => void
}

export const useMotionSettingsStore = create<MotionSettingsStore>((set) => ({
  mode: readMotionMode(),
  setMode: (next) => {
    const sanitized = sanitizeMotionMode(next)
    set({ mode: sanitized })
    persistMotionMode(sanitized)
  },
  reset: () => {
    set({ mode: MOTION_MODE_DEFAULT })
    persistMotionMode(MOTION_MODE_DEFAULT)
  }
}))

/**
 * 解析当前生效的动效档位：
 * - `'os-reduced'`：系统开启了「减少动态效果」，遵循无障碍极简过渡
 * - `'reduced'`：用户在设置中选择了「更少动画」，使用轻盈淡入淡出
 * - `'full'`：默认「完整动画」，保留形变展开/收起动效
 */
export function useEffectiveMotionMode(): EffectiveMotionMode {
  const osReduced = useReducedMotion()
  const appMode = useMotionSettingsStore((s) => s.mode)
  if (osReduced) return 'os-reduced'
  return appMode
}
