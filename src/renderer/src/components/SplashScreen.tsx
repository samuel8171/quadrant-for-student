import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import lottie, { type AnimationItem } from 'lottie-web/build/player/lottie_light_canvas'
import type { AppIconStyle } from '../lib/iconSettings'
import type { ModernTileId } from '../lib/modernIconSpec'
import {
  computeSplashViewportLayout,
  type SplashViewportInput
} from '../lib/splashLayout'
import classicSplashJson from '../assets/lottie/quadrant_splash.json'
import modernRippleSplashJson from '../assets/lottie/quadrant_ripple_splash.json'

export type SplashTilePosition = ModernTileId

export interface SplashScreenProps {
  /** 动画全部结束时的回调，用于卸载开屏组件 */
  onComplete?: () => void
  /** 开屏进入静态停留阶段（离场淡出前约 500ms）触发，便于宿主在无动画竞争时安静挂载主工作区 */
  onReadyToMountApp?: () => void
  /** 当主工作区仍在进行分片预加载时，暂停在定格帧并以纯 GPU 蓝色呼吸辉光平滑延展，直至预加载完成或达到上限 */
  holdForPreload?: boolean
  /** 预加载延展最长停留时间（毫秒），默认 1500ms，兼顾预加载完整度与启动流畅度 */
  maxHoldMs?: number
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
  ind?: number
  ty?: number
  nm?: string
  parent?: number
  ks?: {
    p?: { a?: number; k?: unknown }
    [key: string]: unknown
  }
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
  focusGlowColor: string
}

const SPLASH_PRESETS: Record<AppIconStyle, SplashPreset> = {
  modern: {
    data: modernRippleSplashJson as unknown as RawLottieData,
    defaultBg: '#080B12',
    ambientPrimary: 'rgba(111, 208, 255, 0.14)',
    ambientSecondary: 'rgba(21, 116, 245, 0.15)',
    primaryAnchor: '58% 42%',
    secondaryAnchor: '38% 64%',
    exitFrames: 18,
    reducedHoldFrame: 118,
    focusGlowColor: 'rgba(111, 208, 255, 0.24)'
  },
  classic: {
    data: classicSplashJson as unknown as RawLottieData,
    defaultBg: '#0A0D14',
    ambientPrimary: 'rgba(77, 163, 255, 0.14)',
    ambientSecondary: 'rgba(30, 78, 140, 0.16)',
    primaryAnchor: '46% 44%',
    secondaryAnchor: '58% 60%',
    exitFrames: 18,
    reducedHoldFrame: 108,
    focusGlowColor: 'rgba(77, 163, 255, 0.24)'
  }
}

const REDUCED_MOTION_MS = 260
const EXIT_SAFETY_BUFFER_MS = 650

/**
 * Hero-only Lottie composition bounds in original Lottie coordinates (centered on (540, 960)).
 * Covers 100% of icon base (280x280), flying tiles, lifted icon (-100px), ambient shadow (364x344),
 * Singularity Core at (102,-102), and "象限 / QUADRANT" title (540px wide) even at 104% exit scale.
 * Shrinking the Lottie Canvas from full-viewport to this tight 600x640 hero box cuts every
 * per-frame Alpha Matte offscreen canvas by ~8-12x while wide glows & ripples run on GPU.
 */
const HERO_COMP_WIDTH = 600
const HERO_COMP_HEIGHT = 640
const MAX_HERO_CANVAS_DPR = 1.75
const TAU = Math.PI * 2

/** Exact parameters of Modern Ripple Waves 1..4 from quadrant_ripple_splash.json */
const MODERN_RIPPLES = [
  { start: 24, peak: 31, end: 68, maxAlpha: 0.62, stroke: '185, 215, 242', width: 2.4, glow: '111, 208, 255', glowAlpha: 0.22, glowWidth: 10 },
  { start: 30, peak: 37, end: 74, maxAlpha: 0.48, stroke: '111, 208, 255', width: 2.0, glow: null, glowAlpha: 0, glowWidth: 0 },
  { start: 36, peak: 43, end: 80, maxAlpha: 0.38, stroke: '48, 166, 255', width: 1.7, glow: null, glowAlpha: 0, glowWidth: 0 },
  { start: 42, peak: 49, end: 84, maxAlpha: 0.28, stroke: '21, 116, 245', width: 1.5, glow: null, glowAlpha: 0, glowWidth: 0 }
] as const

const MODERN_EPICENTER_X = 102
const MODERN_EPICENTER_Y = -102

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

/** Generic cubic-bezier evaluator for matching exact Lottie keyframe curves. */
function evalCubicBezier(x: number, x1: number, y1: number, x2: number, y2: number): number {
  const clamped = Math.max(0, Math.min(1, x))
  if (clamped === 0 || clamped === 1) return clamped
  let t = clamped
  for (let i = 0; i < 6; i++) {
    const u = 1 - t
    const bx = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t
    const dbx = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2)
    if (Math.abs(dbx) < 1e-6) break
    t = Math.max(0, Math.min(1, t - (bx - clamped) / dbx))
  }
  const u = 1 - t
  return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t
}

/** Exit ease cubic-bezier(0.4, 0, 0.2, 1) matching both Lottie JSON files. */
function evalExitEase(x: number): number {
  return evalCubicBezier(x, 0.4, 0, 0.2, 1)
}

function cloneLottieData(raw: RawLottieData): RawLottieData {
  if (typeof structuredClone === 'function') return structuredClone(raw)
  return JSON.parse(JSON.stringify(raw)) as RawLottieData
}

function isOffloadedWideLayer(layer: RawLottieLayer): boolean {
  const nm = typeof layer.nm === 'string' ? layer.nm : ''
  return (
    nm.startsWith('Deep Space Background') ||
    nm.startsWith('Aurora Glow') ||
    nm.startsWith('Ripple Wave') ||
    nm.startsWith('Crosshair Radial Fade Matte') ||
    nm.startsWith('Quadrant Coordinate Crosshair')
  )
}

/**
 * Builds a tight 600x640 hero-only Lottie payload by stripping full-viewport background,
 * aurora, ripple, and crosshair layers (which are rendered on dedicated GPU layers) and
 * re-centering `Root Master` (ind=1) at (300, 320).
 */
function prepareHeroLottieData(raw: RawLottieData): RawLottieData {
  const cloned = cloneLottieData(raw)
  cloned.w = HERO_COMP_WIDTH
  cloned.h = HERO_COMP_HEIGHT
  cloned.layers = cloned.layers.filter((layer) => !isOffloadedWideLayer(layer))
  const rootMaster = cloned.layers.find((layer) => layer.ind === 1)
  if (rootMaster?.ks?.p) {
    rootMaster.ks.p = { a: 0, k: [HERO_COMP_WIDTH / 2, HERO_COMP_HEIGHT / 2, 0] }
  }
  return cloned
}

function drawModernRipples(
  ctx: CanvasRenderingContext2D,
  frame: number,
  epicenterX: number,
  epicenterY: number,
  scale: number
): boolean {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  if (frame < 24 || frame > 85) return false

  let drewAny = false
  for (const wave of MODERN_RIPPLES) {
    if (frame < wave.start || frame >= wave.end) continue
    const radiusT = evalCubicBezier((frame - wave.start) / (wave.end - wave.start), 0.14, 0.92, 0.26, 1)
    const radius = (12 + (1250 - 12) * radiusT) * scale
    let alpha: number
    if (frame <= wave.peak) {
      const inT = evalCubicBezier((frame - wave.start) / (wave.peak - wave.start), 0.16, 1, 0.3, 1)
      alpha = wave.maxAlpha * inT
    } else {
      const outT = evalCubicBezier((frame - wave.peak) / (wave.end - wave.peak), 0.37, 0, 0.63, 1)
      alpha = wave.maxAlpha * (1 - outT)
    }
    if (alpha <= 0.004 || radius <= 0.5) continue

    if (wave.glow) {
      ctx.beginPath()
      ctx.arc(epicenterX, epicenterY, radius, 0, TAU)
      ctx.strokeStyle = `rgba(${wave.glow}, ${(alpha * wave.glowAlpha).toFixed(4)})`
      ctx.lineWidth = Math.max(1.5, wave.glowWidth * scale)
      ctx.stroke()
    }

    ctx.beginPath()
    ctx.arc(epicenterX, epicenterY, radius, 0, TAU)
    ctx.strokeStyle = `rgba(${wave.stroke}, ${alpha.toFixed(4)})`
    ctx.lineWidth = Math.max(1, wave.width * scale)
    ctx.stroke()
    drewAny = true
  }
  return drewAny
}

function evalClassicCrosshair(frame: number): { opacity: number; lengthScale: number } {
  if (frame < 2 || frame >= 41) return { opacity: 0, lengthScale: 0 }
  let opacity = 0
  if (frame <= 7) {
    opacity = 0.96 * evalCubicBezier((frame - 2) / 5, 0.16, 1, 0.3, 1)
  } else if (frame <= 25) {
    opacity = 0.96 - 0.04 * evalCubicBezier((frame - 7) / 18, 0.37, 0, 0.63, 1)
  } else if (frame <= 39) {
    opacity = 0.92 * (1 - evalCubicBezier((frame - 25) / 14, 0.55, 0, 0.2, 1))
  }
  let lengthScale = 0
  if (frame <= 23) {
    lengthScale = evalCubicBezier((frame - 2) / 21, 0.16, 1, 0.3, 1)
  } else if (frame <= 26) {
    lengthScale = 1
  } else if (frame <= 39) {
    lengthScale = 1 - evalCubicBezier((frame - 26) / 13, 0.55, 0, 0.2, 1)
  }
  return { opacity, lengthScale }
}

export default function SplashScreen({
  onComplete,
  onReadyToMountApp,
  holdForPreload = false,
  maxHoldMs = 1500,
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const focusGlowRef = useRef<HTMLDivElement | null>(null)
  const crosshairWrapRef = useRef<HTMLDivElement | null>(null)
  const crosshairXRef = useRef<HTMLDivElement | null>(null)
  const crosshairYRef = useRef<HTMLDivElement | null>(null)
  const curtainRef = useRef<HTMLDivElement | null>(null)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete
  const onReadyToMountAppRef = useRef(onReadyToMountApp)
  onReadyToMountAppRef.current = onReadyToMountApp
  const holdForPreloadRef = useRef(Boolean(holdForPreload))
  const isHoldingRef = useRef(false)
  const resumeExitRef = useRef<(() => void) | null>(null)

  const [viewport, setViewport] = useState<SplashViewportInput>(readWindowViewport)
  const [phase, setPhase] = useState<'playing' | 'breathing' | 'exiting' | 'done'>('playing')

  useEffect(() => {
    holdForPreloadRef.current = Boolean(holdForPreload)
    if (!holdForPreload && isHoldingRef.current) {
      resumeExitRef.current?.()
    }
  }, [holdForPreload])

  const heroData = useMemo(() => prepareHeroLottieData(preset.data), [preset.data])
  const layout = useMemo(() => computeSplashViewportLayout(viewport), [viewport])

  // Snapshot initial mount stageScale so live window resize scales smoothly on GPU without restarting Lottie.
  const mountScaleRef = useRef<number | null>(null)
  if (mountScaleRef.current === null) {
    mountScaleRef.current = layout.stageScale
  }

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

  // Mount tight Hero Canvas Lottie once per style/speed — resizing NEVER restarts playback.
  useEffect(() => {
    const canvas = canvasRef.current
    const root = rootRef.current
    if (!canvas) return

    let cancelled = false
    let completed = false
    let mountNotified = false
    let holdStarted = false
    let holdReleased = false
    let safetyTimer: number | undefined
    let holdMaxTimer: number | undefined
    let reducedTimer: number | undefined

    const notifyMountReady = (): void => {
      if (cancelled || mountNotified) return
      mountNotified = true
      onReadyToMountAppRef.current?.()
    }

    const finish = (): void => {
      if (cancelled || completed) return
      completed = true
      isHoldingRef.current = false
      if (holdMaxTimer !== undefined) {
        window.clearTimeout(holdMaxTimer)
        holdMaxTimer = undefined
      }
      notifyMountReady()
      setPhase('done')
      onCompleteRef.current?.()
    }

    const totalFrames = preset.data.op - preset.data.ip
    const exitStartFrame = Math.max(0, totalFrames - preset.exitFrames)
    const holdPauseFrame = Math.max(0, exitStartFrame - 2)
    const holdMountFrame = Math.max(0, exitStartFrame - 34)
    const reduced = prefersReducedMotion()

    if (curtainRef.current) {
      curtainRef.current.style.opacity = '1'
    }
    setPhase('playing')

    const rect = contained && root ? root.getBoundingClientRect() : null
    const cssW = Math.max(200, Math.round(rect && rect.width > 0 ? rect.width : viewport.width))
    const cssH = Math.max(200, Math.round(rect && rect.height > 0 ? rect.height : viewport.height))
    const initialLayout = computeSplashViewportLayout({
      width: cssW,
      height: cssH,
      safeTop: viewport.safeTop,
      safeBottom: viewport.safeBottom,
      safeLeft: viewport.safeLeft,
      safeRight: viewport.safeRight
    })
    mountScaleRef.current = initialLayout.stageScale

    // Hero canvas is tightly bounded to 600x640 * stageScale -> ~8-12x fewer Alpha Matte pixels!
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_HERO_CANVAS_DPR)
    const heroCssW = Math.max(120, Math.round(HERO_COMP_WIDTH * initialLayout.stageScale))
    const heroCssH = Math.max(120, Math.round(HERO_COMP_HEIGHT * initialLayout.stageScale))
    canvas.width = Math.max(1, Math.round(heroCssW * dpr))
    canvas.height = Math.max(1, Math.round(heroCssH * dpr))

    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) {
      finish()
      return
    }

    // Optional lightweight 1x-DPR full-viewport canvas ONLY for Modern's 4 stroked ripple arcs (frames 24..85).
    const fxCanvas = iconStyle === 'modern' ? fxCanvasRef.current : null
    let fxCtx: CanvasRenderingContext2D | null = null
    let fxDirty = false
    if (fxCanvas) {
      fxCanvas.width = cssW
      fxCanvas.height = cssH
      fxCtx = fxCanvas.getContext('2d', { alpha: true })
      fxCtx?.clearRect(0, 0, cssW, cssH)
    }
    const epicenterX = cssW / 2 + initialLayout.offsetX + MODERN_EPICENTER_X * initialLayout.stageScale
    const epicenterY = cssH / 2 + initialLayout.offsetY + MODERN_EPICENTER_Y * initialLayout.stageScale

    const anim: AnimationItem = lottie.loadAnimation<'canvas'>({
      renderer: 'canvas',
      loop: false,
      autoplay: !reduced,
      animationData: cloneLottieData(heroData),
      rendererSettings: {
        context: ctx,
        clearCanvas: true,
        preserveAspectRatio: 'xMidYMid meet',
        dpr: 1
      }
    } as unknown as Parameters<typeof lottie.loadAnimation<'canvas'>>[0])

    anim.setSpeed(safeSpeed)

    const releaseHold = (): void => {
      if (cancelled || completed || !holdStarted || holdReleased) return
      holdReleased = true
      isHoldingRef.current = false
      if (holdMaxTimer !== undefined) {
        window.clearTimeout(holdMaxTimer)
        holdMaxTimer = undefined
      }
      if (safetyTimer !== undefined) window.clearTimeout(safetyTimer)
      const remainingExitMs = ((preset.exitFrames / Math.max(1, preset.data.fr)) / safeSpeed) * 1000
      safetyTimer = window.setTimeout(finish, remainingExitMs + EXIT_SAFETY_BUFFER_MS)
      setPhase('exiting')
      anim.play()
    }
    resumeExitRef.current = releaseHold

    const onEnterFrame = (ev: { currentTime?: number }): void => {
      if (cancelled) return
      const currentFrame = typeof ev?.currentTime === 'number' ? ev.currentTime : anim.currentFrame

      if (!mountNotified && currentFrame >= holdMountFrame) {
        notifyMountReady()
      }

      // If main workspace is still running time-sliced preloading when hero settles,
      // pause Lottie on the clean settled frame and breathe the existing blue glow on GPU.
      if (!reduced && !holdStarted && !holdReleased && currentFrame >= holdPauseFrame && holdForPreloadRef.current) {
        holdStarted = true
        isHoldingRef.current = true
        if (safetyTimer !== undefined) {
          window.clearTimeout(safetyTimer)
          safetyTimer = undefined
        }
        anim.goToAndStop(holdPauseFrame, true)
        if (focusGlowRef.current) {
          focusGlowRef.current.style.opacity = ''
          focusGlowRef.current.style.transform = ''
        }
        setPhase('breathing')
        holdMaxTimer = window.setTimeout(releaseHold, Math.max(300, maxHoldMs))
        return
      }

      // 1. Unified exit dissolve on full-bleed curtain & ambient glow
      if (currentFrame >= exitStartFrame) {
        const progress = (currentFrame - exitStartFrame) / Math.max(1, preset.exitFrames)
        const eased = evalExitEase(progress)
        if (curtainRef.current) {
          curtainRef.current.style.opacity = String(Math.max(0, 1 - eased))
        }
        setPhase((prev) => (prev === 'playing' || prev === 'breathing' ? 'exiting' : prev))
      } else if (curtainRef.current && curtainRef.current.style.opacity !== '1') {
        curtainRef.current.style.opacity = '1'
      }

      // 2. GPU-composited center focus aurora pulse (zero canvas fill)
      if (focusGlowRef.current && !isHoldingRef.current) {
        const pulse =
          currentFrame < 44
            ? 0.45 + 0.55 * evalCubicBezier(currentFrame / 44, 0.16, 1, 0.3, 1)
            : currentFrame >= exitStartFrame
              ? Math.max(0, 1 - evalExitEase((currentFrame - exitStartFrame) / Math.max(1, preset.exitFrames)))
              : 0.92 + 0.08 * Math.sin(((currentFrame - 44) / 48) * Math.PI)
        focusGlowRef.current.style.opacity = pulse.toFixed(3)
        focusGlowRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${(0.72 + 0.32 * pulse).toFixed(3)})`
      }

      // 3. Wide-field effect layer (Modern: 4 expanding ripple rings; Classic: GPU coordinate crosshair)
      if (iconStyle === 'modern' && fxCtx) {
        if (currentFrame >= 24 && currentFrame <= 85) {
          fxDirty = drawModernRipples(fxCtx, currentFrame, epicenterX, epicenterY, initialLayout.stageScale)
        } else if (fxDirty) {
          fxCtx.clearRect(0, 0, fxCtx.canvas.width, fxCtx.canvas.height)
          fxDirty = false
        }
      } else if (iconStyle === 'classic' && crosshairWrapRef.current && crosshairXRef.current && crosshairYRef.current) {
        const { opacity, lengthScale } = evalClassicCrosshair(currentFrame)
        crosshairWrapRef.current.style.opacity = opacity.toFixed(3)
        crosshairXRef.current.style.transform = `translate3d(-50%, -50%, 0) scaleX(${lengthScale.toFixed(4)})`
        crosshairYRef.current.style.transform = `translate3d(-50%, -50%, 0) scaleY(${lengthScale.toFixed(4)})`
      }
    }

    const onAnimComplete = (): void => {
      if (curtainRef.current) {
        curtainRef.current.style.opacity = '0'
      }
      if (fxCtx && fxDirty) {
        fxCtx.clearRect(0, 0, fxCtx.canvas.width, fxCtx.canvas.height)
        fxDirty = false
      }
      finish()
    }

    anim.addEventListener('enterFrame', onEnterFrame)
    anim.addEventListener('complete', onAnimComplete)

    if (reduced) {
      notifyMountReady()
      anim.goToAndStop(preset.reducedHoldFrame, true)
      reducedTimer = window.setTimeout(finish, REDUCED_MOTION_MS)
    } else {
      const expectedMs = ((totalFrames / Math.max(1, preset.data.fr)) / safeSpeed) * 1000
      safetyTimer = window.setTimeout(finish, expectedMs + EXIT_SAFETY_BUFFER_MS)
    }

    return () => {
      cancelled = true
      isHoldingRef.current = false
      resumeExitRef.current = null
      if (safetyTimer !== undefined) window.clearTimeout(safetyTimer)
      if (holdMaxTimer !== undefined) window.clearTimeout(holdMaxTimer)
      if (reducedTimer !== undefined) window.clearTimeout(reducedTimer)
      anim.removeEventListener('enterFrame', onEnterFrame)
      anim.removeEventListener('complete', onAnimComplete)
      anim.destroy()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      fxCtx?.clearRect(0, 0, fxCtx.canvas.width, fxCtx.canvas.height)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroData, iconStyle, maxHoldMs, preset.data.fr, preset.data.ip, preset.data.op, preset.exitFrames, preset.reducedHoldFrame, safeSpeed, contained])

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

  const mountScale = mountScaleRef.current || layout.stageScale
  const heroBoxW = Math.max(120, Math.round(HERO_COMP_WIDTH * mountScale))
  const heroBoxH = Math.max(120, Math.round(HERO_COMP_HEIGHT * mountScale))
  const resizeScale = mountScale > 0 ? layout.stageScale / mountScale : 1
  const focusGlowSize = Math.round(980 * layout.stageScale)

  return (
    <motion.div
      ref={rootRef}
      data-testid="splash-screen"
      data-phase={phase}
      data-icon-style={iconStyle}
      data-splash-engine="lottie"
      data-splash-renderer="canvas-hero"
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
        WebkitUserSelect: 'none',
        contain: 'layout style paint'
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
      >
        <div
          ref={focusGlowRef}
          data-testid="splash-focus-glow"
          className={phase === 'breathing' ? 'splash-focus-glow--breathing' : undefined}
          style={{
            position: 'absolute',
            left: `calc(50% + ${layout.offsetX}px)`,
            top: `calc(50% + ${layout.offsetY}px)`,
            width: focusGlowSize,
            height: focusGlowSize,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${preset.focusGlowColor} 0%, transparent 66%)`,
            transform: 'translate3d(-50%, -50%, 0) scale(0.78)',
            opacity: 0.5,
            willChange: 'transform, opacity',
            pointerEvents: 'none'
          }}
        />
      </div>

      {/* Lightweight wide-field effect layer: 4 stroked arcs (modern) or GPU crosshair (classic) */}
      {iconStyle === 'modern' ? (
        <canvas
          ref={fxCanvasRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            zIndex: 1,
            pointerEvents: 'none'
          }}
        />
      ) : (
        <div
          ref={crosshairWrapRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: `calc(50% + ${layout.offsetX}px)`,
            top: `calc(50% + ${layout.offsetY}px)`,
            width: Math.round(1040 * layout.stageScale),
            height: Math.round(1460 * layout.stageScale),
            transform: 'translate3d(-50%, -50%, 0)',
            zIndex: 1,
            opacity: 0,
            pointerEvents: 'none',
            willChange: 'opacity',
            WebkitMaskImage: 'radial-gradient(ellipse 50% 50% at 50% 50%, #000 0%, #000 45%, transparent 100%)',
            maskImage: 'radial-gradient(ellipse 50% 50% at 50% 50%, #000 0%, #000 45%, transparent 100%)'
          }}
        >
          <div
            ref={crosshairXRef}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: '100%',
              height: Math.max(1.5, 2 * layout.stageScale),
              background: 'rgba(116, 184, 255, 0.85)',
              boxShadow: '0 0 8px rgba(77, 163, 255, 0.55)',
              transform: 'translate3d(-50%, -50%, 0) scaleX(0)',
              willChange: 'transform'
            }}
          />
          <div
            ref={crosshairYRef}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: Math.max(1.5, 2 * layout.stageScale),
              height: '100%',
              background: 'rgba(116, 184, 255, 0.85)',
              boxShadow: '0 0 8px rgba(77, 163, 255, 0.55)',
              transform: 'translate3d(-50%, -50%, 0) scaleY(0)',
              willChange: 'transform'
            }}
          />
        </div>
      )}

      {/* Tight hero-bounded 2D Canvas Lottie stage (600x640 logical -> ~8-12x less Alpha Matte fill) */}
      <div
        ref={stageRef}
        data-testid="splash-lottie-stage"
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          zIndex: 2,
          width: heroBoxW,
          height: heroBoxH,
          transform: `translate3d(calc(-50% + ${layout.offsetX}px), calc(-50% + ${layout.offsetY}px), 0) scale(${resizeScale})`,
          transformOrigin: 'center center',
          willChange: 'transform',
          pointerEvents: 'none'
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            display: 'block',
            width: '100%',
            height: '100%'
          }}
        />
      </div>
    </motion.div>
  )
}
