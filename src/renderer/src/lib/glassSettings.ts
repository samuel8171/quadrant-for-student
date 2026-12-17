import { create } from 'zustand'

/*
 * ============================================================ 液态玻璃外观设置
 *
 * 参数名与语义**一一对应 liquid-glass-react 的 props**，不做二次封装改名——
 * 上游库一旦升级、或需要对着它的文档排查，命名一致能省掉一次翻译。
 *
 * 持久化走 localStorage 而不是 AppData，理由是**外观属于设备级偏好**：
 *   · 引擎不同 → 可调项不同。Chromium 能调折射，WebKit 只能调模糊与圆角，
 *     一套数值同步过去，其中一半在另一台设备上是无效的。
 *   · 尺寸不同 → 合适的位移与圆角不同。390px 的手机与 1440px 的桌面
 *     共用 118 的位移量必然有一端不合适。
 *   · 代价：不跨设备同步。这是刻意的取舍，不是遗漏。
 *
 * 另一层考虑：写进 AppData 就要同时改 `shared/types.ts` 与
 * `platformApi.validAppData` 两处校验，漏一处会静默丢字段；而外观设置
 * 完全没有跨端同步的价值，不值得去碰那条最易出错的链路。
 */

export type RefractionMode = 'standard' | 'polar' | 'prominent'

/**
 * 渲染引擎。只区分「能折射」与「不能折射」两档，不区分具体浏览器：
 * 目标是**能力**而不是品牌——Firefox 与 Safari 在这件事上是同一档。
 */
export type GlassEngine = 'chromium' | 'fallback'

export interface GlassSettings {
  /** 折射模式。仅 Chromium 生效 */
  mode: RefractionMode
  /** 边缘位移强度。仅 Chromium 生效 */
  displacementScale: number
  /** 背景模糊量。库的语义是系数，实际像素 = 基础值 + 本值 × 32 */
  blurAmount: number
  /** 背景饱和度百分比。两引擎均生效 */
  saturation: number
  /** RGB 通道分离强度。仅 Chromium 生效 */
  aberrationIntensity: number
  /** 预览玻璃朝指针移动的幅度。仅 Chromium 生效 */
  elasticity: number
  /** 圆角像素。两引擎均生效 */
  cornerRadius: number
  /** 引擎覆盖，用于在桌面浏览器里预览 iOS 降级效果 */
  forceEngine: 'auto' | GlassEngine
  /** 全局面板透明度（0%=最实色，50%=各主题默认，100%=极致通透；作用于全部面板与玻璃浮层） */
  panelTransparency: number
  /** 全局页面面板磨砂度（0%=近乎无磨砂的纯透玻璃，60%=默认，100%=强柔焦磨砂） */
  panelFrost: number
  /** 全局玻璃高光边缘强度（0%=极简无高光，55%=默认，100%=强液态高光描边） */
  panelSpecular: number
}

export const GLASS_DEFAULTS: GlassSettings = {
  mode: 'standard',
  displacementScale: 118,
  blurAmount: 0.4,
  saturation: 140,
  aberrationIntensity: 3,
  elasticity: 0.1,
  cornerRadius: 32,
  forceEngine: 'auto',
  panelTransparency: 50,
  panelFrost: 60,
  panelSpecular: 55
}

export type GlobalGlassSliderKey = 'panelTransparency' | 'panelFrost' | 'panelSpecular'

export interface GlassSlider {
  key: keyof Pick<
    GlassSettings,
    | 'displacementScale'
    | 'blurAmount'
    | 'saturation'
    | 'aberrationIntensity'
    | 'elasticity'
    | 'cornerRadius'
    | GlobalGlassSliderKey
  >
  label: string
  min: number
  max: number
  step: number
  /** 数值读数的后缀 */
  suffix: string
  /** 参数的作用说明 */
  hint: string
  /** 是否只有 Chromium 引擎会响应（降级引擎下置灰并标注） */
  chromiumOnly?: boolean
}

export const GLOBAL_GLASS_SLIDERS: (GlassSlider & { key: GlobalGlassSliderKey })[] = [
  {
    key: 'panelTransparency',
    label: '全局透明度',
    min: 0,
    max: 100,
    step: 1,
    suffix: '%',
    hint: '统一调节全部页面卡片、侧栏、底栏与液态玻璃浮层的通透程度。50% 为主题默认，越大越透明。'
  },
  {
    key: 'panelFrost',
    label: '全局磨砂度',
    min: 0,
    max: 100,
    step: 1,
    suffix: '%',
    hint: '调节全局页面面板的背景虚化强度。调低可减少磨砂雾感、突出液态玻璃通透度。'
  },
  {
    key: 'panelSpecular',
    label: '高光边缘',
    min: 0,
    max: 100,
    step: 1,
    suffix: '%',
    hint: '调节面板边缘的镜面高光与液态玻璃立体光泽强度。'
  }
]

export const GLASS_SLIDERS: GlassSlider[] = [
  {
    key: 'displacementScale',
    label: '位移强度',
    min: 0,
    max: 200,
    step: 1,
    suffix: '',
    hint: '控制玻璃边缘偏移背景纹理的幅度。设为 0 可关闭折射。',
    chromiumOnly: true
  },
  {
    key: 'blurAmount',
    label: '模糊量',
    min: 0,
    max: 1,
    step: 0.01,
    suffix: '',
    hint: '磨砂粗细。实际像素 = 4 + 本值 × 32，所以 0.4 等于 16.8px。',
  },
  {
    key: 'saturation',
    label: '饱和度',
    min: 100,
    max: 220,
    step: 1,
    suffix: '%',
    hint: '调整玻璃背后颜色的鲜艳程度，100% 为背景原色。',
  },
  {
    key: 'aberrationIntensity',
    label: '色差',
    min: 0,
    max: 10,
    step: 0.1,
    suffix: '',
    hint: '控制玻璃边缘的红、绿、蓝通道分离量，位移强度大于 0 时可见。',
    chromiumOnly: true
  },
  {
    key: 'elasticity',
    label: '弹性',
    min: 0,
    max: 1,
    step: 0.01,
    suffix: '',
    hint: '移动指针或触摸预览，观察玻璃跟随的幅度。',
    chromiumOnly: true
  },
  {
    key: 'cornerRadius',
    label: '圆角',
    min: 0,
    max: 64,
    step: 1,
    suffix: 'px',
    hint: '玻璃切边圆角。胶囊形控件要接近其高度的一半。',
  }
]

export const GLASS_MODES: { value: RefractionMode; label: string; hint: string }[] = [
  { value: 'standard', label: 'Standard', hint: '标准折射贴图，最通用' },
  { value: 'polar', label: 'Polar', hint: '极坐标贴图，边缘弯曲更均匀' },
  { value: 'prominent', label: 'Prominent', hint: '位移幅度更大，折射更抢眼' }
]

/**
 * 引擎判定。
 *
 * 判据是 liquid-glass-react 的核心机制：位移滤镜通过 `filter: url(#svg)`
 * 叠在 `backdrop-filter` 之上，**只有 Chromium 会这样合成**。
 * 上游 README 自己写着 「Safari and Firefox only partially support the effect
 * (displacement will not be visible)」。
 *
 * iOS 上所有浏览器（包括 CriOS / FxiOS / EdgiOS）都被强制使用 WebKit，
 * 所以必须**先判 iOS 再判品牌**——只看 UA 里的 "Chrome" 会把 iOS 版 Chrome
 * 误判成 Chromium，然后在真机上什么折射都看不到。
 */
export function detectGlassEngine(): GlassEngine {
  if (typeof navigator === 'undefined') return 'fallback'
  const ua = navigator.userAgent
  const touchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  if (/iPad|iPhone|iPod/.test(ua) || touchMac) return 'fallback'
  if (/firefox|fxios/i.test(ua)) return 'fallback'
  // Edge / Opera / Brave 都是 Chromium，一律归于可折射档
  if (/chrome|chromium|crios|edg\//i.test(ua)) return 'chromium'
  return 'fallback'
}

/** 库的模糊语义：overLight 为 false 时实际像素 = 4 + blurAmount × 32 */
export function effectiveBlurPx(blurAmount: number): number {
  return 4 + blurAmount * 32
}

/**
 * 全局透明度（0~100%）→ 面板与浮层底色不透明度乘数。
 * 50% 恒为 1.0（保留各主题标定好的默认观感）；
 * 0% 拉升到 1.85（接近实色），100% 降到 0.12（极致清透，仍保留极淡玻璃质感）。
 */
export function glassOpacityScale(panelTransparency: number): number {
  const t = Math.min(100, Math.max(0, panelTransparency)) / 100
  const raw = t <= 0.5 ? 1 + (0.5 - t) * 1.7 : 1 - (t - 0.5) * 1.76
  return Math.round(raw * 1000) / 1000
}

/** 全局磨砂度（0~100%）→ 页面玻璃模糊半径乘数（60% 为默认 1.0，0% 为 0.08 极清透，100% 为 1.65）。 */
export function glassFrostScale(panelFrost: number): number {
  const f = Math.min(100, Math.max(0, panelFrost)) / 100
  const raw = f <= 0.6 ? 0.08 + (f / 0.6) * 0.92 : 1 + ((f - 0.6) / 0.4) * 0.65
  return Math.round(raw * 1000) / 1000
}

/** 全局高光边缘（0~100%）→ 镜面边与内高光不透明度乘数（55% 为默认 1.0，0% 为 0，100% 为 1.85）。 */
export function glassSpecularScale(panelSpecular: number): number {
  const sp = Math.min(100, Math.max(0, panelSpecular)) / 100
  const raw = sp <= 0.55 ? sp / 0.55 : 1 + ((sp - 0.55) / 0.45) * 0.85
  return Math.round(raw * 1000) / 1000
}

const STORE_KEY = 'quadrant-glass-v1'

function read(): GlassSettings {
  if (typeof localStorage === 'undefined') return { ...GLASS_DEFAULTS }
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (!raw) return { ...GLASS_DEFAULTS }
    const parsed = JSON.parse(raw) as Partial<GlassSettings>
    return sanitize(parsed)
  } catch {
    return { ...GLASS_DEFAULTS }
  }
}

/**
 * 逐字段收敛。不能直接展开解析结果：localStorage 是用户可改的，
 * 一个字符串型数值传进库会拼出 `blur(NaNpx)`，整块玻璃静默失效。
 */
export function sanitize(input: Partial<GlassSettings>): GlassSettings {
  const out = { ...GLASS_DEFAULTS }
  const num = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback
  const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

  out.mode = GLASS_MODES.some((m) => m.value === input.mode) ? (input.mode as RefractionMode) : 'standard'
  for (const s of [...GLASS_SLIDERS, ...GLOBAL_GLASS_SLIDERS]) {
    out[s.key] = clamp(num(input[s.key], GLASS_DEFAULTS[s.key]), s.min, s.max)
  }
  out.forceEngine =
    input.forceEngine === 'chromium' || input.forceEngine === 'fallback'
      ? input.forceEngine
      : 'auto'
  return out
}

/**
 * 把设置同步成根节点上的 CSS 自定义属性。
 *
 * 为什么需要：有些样式无法从组件侧传下去——例如底部 dock 的指示块圆角
 * 必须比容器圆角小一圈（`calc(var(--gs-radius) - 11px)`），而容器圆角
 * 是用户可调的设置值。走全局变量可以保持「一个数字一份定义」，
 * 不必在 CSS 里写死一个 21px 再靠注释提醒同步。
 */
export function syncGlassCssVars(s: GlassSettings): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const style = root.style
  style.setProperty('--gs-radius', `${s.cornerRadius}px`)
  style.setProperty('--gs-blur', `${effectiveBlurPx(s.blurAmount)}px`)
  style.setProperty('--gs-sat', `${s.saturation}%`)
  style.setProperty('--glass-opacity-scale', String(glassOpacityScale(s.panelTransparency)))
  style.setProperty('--glass-frost-scale', String(glassFrostScale(s.panelFrost)))
  style.setProperty('--glass-specular-scale', String(glassSpecularScale(s.panelSpecular)))
  const customized =
    s.panelTransparency !== GLASS_DEFAULTS.panelTransparency ||
    s.panelFrost !== GLASS_DEFAULTS.panelFrost ||
    s.panelSpecular !== GLASS_DEFAULTS.panelSpecular
  root.toggleAttribute('data-glass-custom-opacity', customized)
}

interface GlassStore extends GlassSettings {
  set: (patch: Partial<GlassSettings>) => void
  reset: () => void
  /** 真实生效的引擎（已把 forceEngine 覆盖算进去） */
  engine: GlassEngine
}

function persist(s: GlassSettings): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s))
  } catch {
    // 存不下不影响本次会话的观感，不做任何上报
  }
}

const pick = (s: GlassSettings): GlassSettings => ({
  mode: s.mode,
  displacementScale: s.displacementScale,
  blurAmount: s.blurAmount,
  saturation: s.saturation,
  aberrationIntensity: s.aberrationIntensity,
  elasticity: s.elasticity,
  cornerRadius: s.cornerRadius,
  forceEngine: s.forceEngine,
  panelTransparency: s.panelTransparency,
  panelFrost: s.panelFrost,
  panelSpecular: s.panelSpecular
})

export const useGlassStore = create<GlassStore>((set, get) => {
  const initial = read()
  syncGlassCssVars(initial)
  return {
    ...initial,
    engine: initial.forceEngine === 'auto' ? detectGlassEngine() : initial.forceEngine,
    set: (patch) => {
      set(patch)
      const next = pick(get())
      persist(next)
      syncGlassCssVars(next)
      if (patch.forceEngine !== undefined) {
        set({ engine: patch.forceEngine === 'auto' ? detectGlassEngine() : patch.forceEngine })
      }
    },
    reset: () => {
      const engine =
        GLASS_DEFAULTS.forceEngine === 'auto' ? detectGlassEngine() : GLASS_DEFAULTS.forceEngine
      set({ ...GLASS_DEFAULTS, engine })
      persist(GLASS_DEFAULTS)
      syncGlassCssVars(GLASS_DEFAULTS)
    }
  }
})

/** 供非 React 上下文（探针、日志）读取当前设置 */
export function currentGlassSettings(): GlassSettings {
  return pick(useGlassStore.getState())
}
