import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import lottie, { type AnimationItem } from 'lottie-web/build/player/lottie_light'
import type { AppIconStyle } from '../lib/iconSettings'
import type { ModernTileId } from '../lib/modernIconSpec'
import {
  computeSplashViewportLayout,
  LOTTIE_STAGE_HEIGHT,
  LOTTIE_STAGE_WIDTH,
  type SplashViewportInput
} from '../lib/splashLayout'
import classicSplashJson from '../assets/lottie/quadrant_splash.json'
import modernRippleSplashJson from '../assets/lottie/quadrant_ripple_splash.json'

export type SplashTilePosition = ModernTileId

export interface SplashScreenProps {
  /** 动画全部结束时的回调，用于卸载开屏组件 */
  onComplete?: () => void
  /** 图标与开屏风格，默认 'modern'（VisionOS 同心波纹），可选 'classic'（经典象限聚变） */
  iconStyle?: AppIconStyle
  /** 开屏底色覆盖；默认按风格采用 #080B12 (modern) / #0A0D14 (classic) */
  backgroundColor?: string
  /** 兼容既有接口：主界面目标背景色 */
  targetBackgroundColor?: string
  /** 动画播放倍速，默认 1 */
  rippleSpeed?: number
  /** 可选：限制渲染在指定容器内（用于多屏幕尺寸模拟预览）；默认覆盖全屏视口 */
  contained?: boolean
  /** 以下属性保留以兼容既有调用方 */
  expandTile?: SplashTilePosition
  iconSize?: number
  holdDuration?: number
}

interface RawLottieLayer {
  nm?: string
  [key: string]: unknown
}

interface RawLottieData {
  fr: number
  ip: number
  op: number
  w: number
  h: number
  layers: RawLottieLayer[]
  [key: string]: unknown
}

interface SplashPreset {
  data: RawLottieData
  defaultBg: string
  ambientPrimary: string
  ambientSecondary: string
  primaryAnchor: string
  secondaryAnchor: string
  exitFrames: number
  reducedHoldFrame: number
}

const SPLASH_PRESETS: Record<AppIconStyle, SplashPreset> = {
  modern: {
    data: modernRippleSplashJson as unknown as RawLottieData,
    defaultBg: '#080B12',
    ambientPrimary: 'rgba(111, 208, 255, 0.11)',
    ambientSecondary: 'rgba(21, 116, 245, 0.12)',
    primaryAnchor: '58% 42%',
    secondaryAnchor: '38% 64%',
    exitFrames: 18,
    reducedHoldFrame: 118
  },
  classic: {
    data: classicSplashJson as unknown as RawLottieData,
    defaultBg: '#0A0D14',
    ambientPrimary: 'rgba(77, 163, 255, 0.11)',
    ambientSecondary: 'rgba(30, 78, 140, 0.13)',
    primaryAnchor: '46% 44%',
    secondaryAnchor: '58% 60%',
    exitFrames: 18,
    reducedHoldFrame: 108
  }
}

const REDUCED_MOTION_MS = 260
const EXIT_SAFETY_BUFFER_MS = 650

function readCssPxVar(style: CSSStyleDeclaration, name: string): number {
  const raw = style.getPropertyValue(name).trim()
  const parsed = Number.parseFloat(raw)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

function readWindowViewport(): SplashViewportInput {
  if (typeof window === 'undefined') return { width: 1280, height: 800 }
  const vv = window.visualViewport
  const width = Math.max(window.innerWidth, vv?.width ?? 0)
  const height = Math.max(window.innerHeight, vv?.height ?? 0)
  let safeTop = 0
  let safeBottom = 0
  let safeLeft = 0
  let safeRight = 0
  if (typeof document !== 'undefined') {
    const rootStyle = getComputedStyle(document.documentElement)
    safeTop = readCssPxVar(rootStyle, '--safe-top')
    safeBottom = readCssPxVar(rootStyle, '--safe-bottom')
    safeLeft = readCssPxVar(rootStyle, '--safe-left')
    safeRight = readCssPxVar(rootStyle, '--safe-right')
  }
  return { width, height, safeTop, safeBottom, safeLeft, safeRight }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Evaluates cubic-bezier(0.4, 0, 0.2, 1) — matching the exact exit fade curve
 * encoded inside both Lottie files so the full-bleed curtain dissolves in
 * perfect lockstep with the foreground SVG with zero double-alpha seam.
 */
function evalExitEase(x: number): number {
  const clamped = Math.max(0, Math.min(1, x))
  let t = clamped
  for (let i = 0; i < 6; i++) {
    const u = 1 - t
    const bx = 3 * u * u * t * 0.4 + 3 * u * t * t * 0.2 + t * t * t
    const dbx = 3 * u * u * 0.4 + 6 * u * t * (0.2 - 0.4) + 3 * t * t * (1 - 0.2)
    if (Math.abs(dbx) < 1e-6) break
    t = Math.max(0, Math.min(1, t - (bx - clamped) / dbx))
  }
  const u = 1 - t
  return 3 * u * t * t + t * t * t
}

/**
 * Removes the internal 1080x1920 Deep Space Background solid rect layer so the
 * full-bleed responsive curtain handles edge-to-edge background + ambient aurora
 * fill & unified exit fade cleanly on every screen aspect ratio (22:9 to 32:9).
 */
function stripInternalBackgroundLayer(raw: RawLottieData): RawLottieData {
  return {
    ...raw,
    layers: raw.layers.filter((layer) => !(typeof layer.nm === 'string' && layer.nm.startsWith('Deep Space Background')))
  }
}

export default function SplashScreen({
  onComplete,
  iconStyle = 'modern',
  backgroundColor,
  rippleSpeed = 1,
  contained = false
}: SplashScreenProps): JSX.Element {
  const preset = SPLASH_PRESETS[iconStyle] ?? SPLASH_PRESETS.modern
  const resolvedBg = backgroundColor ?? preset.defaultBg
  const safeSpeed = Math.max(0.2, rippleSpeed)

  const rootRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const curtainRef = useRef<HTMLDivElement | null>(null)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  const [viewport, setViewport] = useState<SplashViewportInput>(readWindowViewport)
  const [phase, setPhase] = useState<'playing' | 'exiting' | 'done'>('playing')

  const overlayData = useMemo(() => stripInternalBackgroundLayer(preset.data), [preset.data])
  const layout = useMemo(() => computeSplashViewportLayout(viewport), [viewport])

  // Track window resize, phone orientation change, mobile dynamic visualViewport, or contained host ResizeObserver
  useEffect(() => {
    if (contained) {
      const node = rootRef.current
      if (!node) return
      const updateFromBox = (): void => {
        const rect = node.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          setViewport({ width: rect.width, height: rect.height })
        }
      }
      updateFromBox()
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(updateFromBox)
        ro.observe(node)
        return () => ro.disconnect()
      }
      window.addEventListener('resize', updateFromBox)
      return () => window.removeEventListener('resize', updateFromBox)
    }

    const onViewportChange = (): void => setViewport(readWindowViewport())
    onViewportChange()
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('orientationchange', onViewportChange)
    window.visualViewport?.addEventListener('resize', onViewportChange)
    return () => {
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('orientationchange', onViewportChange)
      window.visualViewport?.removeEventListener('resize', onViewportChange)
    }
  }, [contained])

  // Mount Lottie once per animation/speed — resizing or rotating screen NEVER restarts playback!
  useEffect(() => {
    const container = stageRef.current
    if (!container) return

    let cancelled = false
    let completed = false
    let safetyTimer: number | undefined
    let reducedTimer: number | undefined

    const finish = (): void => {
      if (cancelled || completed) return
      completed = true
      setPhase('done')
      onCompleteRef.current?.()
    }

    const totalFrames = preset.data.op - preset.data.ip
    const exitStartFrame = Math.max(0, totalFrames - preset.exitFrames)
    const reduced = prefersReducedMotion()

    if (curtainRef.current) {
      curtainRef.current.style.opacity = '1'
    }
    setPhase('playing')

    const animationData = JSON.parse(JSON.stringify(overlayData)) as RawLottieData

    const anim: AnimationItem = lottie.loadAnimation({
      container,
      renderer: 'svg',
      loop: false,
      autoplay: !reduced,
      animationData,
      rendererSettings: {
        preserveAspectRatio: 'xMidYMid meet',
        progressiveLoad: false
      }
    })

    // Render SVG at exact intrinsic 1080x1920 with overflow visible AND strip lottie-web's
    // root composition <g clip-path="url(#__lottie_element_...)"> so oversized radial aurora
    // glows and expanding concentric ripples bleed seamlessly to all edges of widescreen /
    // ultrawide / tall displays without vertical or horizontal cutoff seams.
    const unclipComposition = (): void => {
      const svgEl = container.querySelector('svg')
      if (!svgEl) return
      svgEl.style.overflow = 'visible'
      svgEl.style.width = `${LOTTIE_STAGE_WIDTH}px`
      svgEl.style.height = `${LOTTIE_STAGE_HEIGHT}px`
      svgEl.style.display = 'block'
      const rootGroup = svgEl.querySelector(':scope > g[clip-path]')
      if (rootGroup) {
        rootGroup.removeAttribute('clip-path')
      }
    }
    unclipComposition()
    anim.addEventListener('DOMLoaded', unclipComposition)

    anim.setSpeed(safeSpeed)

    const onEnterFrame = (ev: { currentTime?: number }): void => {
      if (cancelled) return
      const currentFrame = typeof ev?.currentTime === 'number' ? ev.currentTime : anim.currentFrame
      if (currentFrame >= exitStartFrame) {
        const progress = (currentFrame - exitStartFrame) / Math.max(1, preset.exitFrames)
        const eased = evalExitEase(progress)
        if (curtainRef.current) {
          curtainRef.current.style.opacity = String(Math.max(0, 1 - eased))
        }
        setPhase((prev) => (prev === 'playing' ? 'exiting' : prev))
      } else if (curtainRef.current && curtainRef.current.style.opacity !== '1') {
        curtainRef.current.style.opacity = '1'
      }
    }

    const onAnimComplete = (): void => {
      if (curtainRef.current) {
        curtainRef.current.style.opacity = '0'
      }
      finish()
    }

    anim.addEventListener('enterFrame', onEnterFrame)
    anim.addEventListener('complete', onAnimComplete)

    if (reduced) {
      anim.goToAndStop(preset.reducedHoldFrame, true)
      reducedTimer = window.setTimeout(finish, REDUCED_MOTION_MS)
    } else {
      const expectedMs = ((totalFrames / Math.max(1, preset.data.fr)) / safeSpeed) * 1000
      safetyTimer = window.setTimeout(finish, expectedMs + EXIT_SAFETY_BUFFER_MS)
    }

    return () => {
      cancelled = true
      if (safetyTimer !== undefined) window.clearTimeout(safetyTimer)
      if (reducedTimer !== undefined) window.clearTimeout(reducedTimer)
      anim.removeEventListener('DOMLoaded', unclipComposition)
      anim.removeEventListener('enterFrame', onEnterFrame)
      anim.removeEventListener('complete', onAnimComplete)
      anim.destroy()
    }
  }, [overlayData, preset.data.fr, preset.data.ip, preset.data.op, preset.exitFrames, preset.reducedHoldFrame, safeSpeed])

  const ambientCurtainBg = useMemo(
    () => [
      `radial-gradient(${layout.ambientPrimaryRadiusX}% ${layout.ambientPrimaryRadiusY}% at ${preset.primaryAnchor}, ${preset.ambientPrimary} 0%, transparent 72%)`,
      `radial-gradient(${layout.ambientSecondaryRadiusX}% ${layout.ambientSecondaryRadiusY}% at ${preset.secondaryAnchor}, ${preset.ambientSecondary} 0%, transparent 75%)`,
      resolvedBg
    ].join(', '),
    [
      layout.ambientPrimaryRadiusX,
      layout.ambientPrimaryRadiusY,
      layout.ambientSecondaryRadiusX,
      layout.ambientSecondaryRadiusY,
      preset.ambientPrimary,
      preset.ambientSecondary,
      preset.primaryAnchor,
      preset.secondaryAnchor,
      resolvedBg
    ]
  )

  return (
    <motion.div
      ref={rootRef}
      data-testid="splash-screen"
      data-phase={phase}
      data-icon-style={iconStyle}
      data-splash-engine="lottie"
      data-screen-profile={layout.profile}
      data-stage-scale={layout.stageScale}
      role="status"
      aria-label="正在启动象限"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.16, ease: 'easeOut' } }}
      style={{
        position: contained ? 'absolute' : 'fixed',
        inset: 0,
        width: contained ? '100%' : '100vw',
        height: contained ? '100%' : '100dvh',
        minHeight: contained ? '100%' : '100%',
        zIndex: 1400,
        overflow: 'hidden',
        pointerEvents: phase === 'exiting' || phase === 'done' ? 'none' : 'auto',
        userSelect: 'none',
        WebkitUserSelect: 'none'
      }}
    >
      {/* Full-bleed adaptive polar-night & wide-field ambient aurora curtain (zero seams from 22:9 to 32:9) */}
      <div
        ref={curtainRef}
        data-testid="splash-backdrop"
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background: ambientCurtainBg,
          opacity: 1,
          willChange: 'opacity',
          pointerEvents: 'none'
        }}
      />

      {/* Intrinsic 1080x1920 Lottie stage uniformly scaled around optical safe-area center */}
      <div
        ref={stageRef}
        data-testid="splash-lottie-stage"
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          zIndex: 1,
          width: LOTTIE_STAGE_WIDTH,
          height: LOTTIE_STAGE_HEIGHT,
          transform: `translate3d(calc(-50% + ${layout.offsetX}px), calc(-50% + ${layout.offsetY}px), 0) scale(${layout.stageScale})`,
          transformOrigin: 'center center',
          willChange: 'transform',
          pointerEvents: 'none'
        }}
      />
    </motion.div>
  )
}
