import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { AppIconStyle } from '../lib/iconSettings'
import {
  MODERN_CENTER_NORM,
  MODERN_GAP_RATIO,
  MODERN_RADIUS_RATIO,
  MODERN_TILE_BANDS,
  MODERN_TILE_RATIO,
  type ModernTileId
} from '../lib/modernIconSpec'

export type SplashTilePosition = ModernTileId

export interface SplashScreenProps {
  /** 动画全部结束时的回调，用于卸载开屏组件 */
  onComplete?: () => void
  /** 执行弹簧铺满全屏的方块位置，默认 'bottom-left' */
  expandTile?: SplashTilePosition
  /** 图标与开屏风格，默认 'modern'（现代波纹），可选 'classic'（经典蓝格高光） */
  iconStyle?: AppIconStyle
  /** 开屏背景色，默认 '#181A1F' */
  backgroundColor?: string
  /** 展开后最终过渡到的目标主界面背景色，默认 '#0F1115' */
  targetBackgroundColor?: string
  /** 图标尺寸（px），默认 160 */
  iconSize?: number
  /** 波纹/高光流动速度倍率，默认 1 */
  rippleSpeed?: number
  /** 展开前的展示时长（ms），默认 1700 */
  holdDuration?: number
}

type Phase = 'enter' | 'ripple' | 'anticipate' | 'expand' | 'done'

interface TileDef {
  id: SplashTilePosition
  col: 0 | 1
  row: 0 | 1
  isMainDiagonal: boolean
  bandColor: string
  bandPeakOpacity: number
  expandColor: string
  pullX: number
  pullY: number
}

const ENTER_MS = 500
const ANTICIPATE_MS = 150
const EXPAND_SETTLE_MS = 620
const REDUCED_MOTION_MS = 260
const RIPPLE_COUNT = 4

const TILE_DEFS: readonly TileDef[] = [
  {
    id: 'top-left',
    col: 0,
    row: 0,
    isMainDiagonal: true,
    bandColor: '#CBEFFF',
    bandPeakOpacity: 0.22,
    expandColor: 'linear-gradient(45deg, #08339E 0%, #128DFE 55%, #3DB9FF 100%)',
    pullX: 6,
    pullY: 6
  },
  {
    id: 'top-right',
    col: 1,
    row: 0,
    isMainDiagonal: false,
    bandColor: '#E7F4FF',
    bandPeakOpacity: 0.26,
    expandColor: 'linear-gradient(45deg, #2A4E77 0%, #4983BB 55%, #B3D8F2 100%)',
    pullX: -5,
    pullY: 5
  },
  {
    id: 'bottom-left',
    col: 0,
    row: 1,
    isMainDiagonal: false,
    bandColor: '#C4D9F0',
    bandPeakOpacity: 0.16,
    expandColor: 'linear-gradient(45deg, #24344B 0%, #346499 65%, #437FB9 100%)',
    pullX: 6,
    pullY: -6
  },
  {
    id: 'bottom-right',
    col: 1,
    row: 1,
    isMainDiagonal: true,
    bandColor: '#CBEFFF',
    bandPeakOpacity: 0.22,
    expandColor: 'linear-gradient(45deg, #08339E 0%, #128DFE 55%, #3DB9FF 100%)',
    pullX: -6,
    pullY: -6
  }
]

function readViewport(): { w: number; h: number } {
  if (typeof window === 'undefined') return { w: 1280, h: 800 }
  return { w: window.innerWidth, h: window.innerHeight }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function SplashScreen({
  onComplete,
  expandTile = 'bottom-left',
  iconStyle = 'modern',
  backgroundColor = '#181A1F',
  targetBackgroundColor = '#0F1115',
  iconSize = 160,
  rippleSpeed = 1,
  holdDuration = 1700
}: SplashScreenProps): JSX.Element {
  const rawUid = useId()
  const uid = useMemo(() => rawUid.replace(/[^a-zA-Z0-9_-]/g, ''), [rawUid])

  const [phase, setPhase] = useState<Phase>('enter')
  const [viewport, setViewport] = useState<{ w: number; h: number }>(readViewport)

  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  const completedRef = useRef(false)
  const reducedRef = useRef<boolean>(prefersReducedMotion())

  useEffect(() => {
    const onResize = (): void => setViewport(readViewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    completedRef.current = false
    const reduced = prefersReducedMotion()
    reducedRef.current = reduced
    const timers: number[] = []
    let cancelled = false

    const finish = (): void => {
      if (cancelled || completedRef.current) return
      completedRef.current = true
      setPhase('done')
      onCompleteRef.current?.()
    }

    if (reduced) {
      setPhase('enter')
      timers.push(window.setTimeout(finish, REDUCED_MOTION_MS))
    } else {
      setPhase('enter')
      const safeHold = Math.max(0, holdDuration)
      timers.push(window.setTimeout(() => {
        if (!cancelled) setPhase('ripple')
      }, ENTER_MS))
      timers.push(window.setTimeout(() => {
        if (!cancelled) setPhase('anticipate')
      }, ENTER_MS + safeHold))
      timers.push(window.setTimeout(() => {
        if (!cancelled) setPhase('expand')
      }, ENTER_MS + safeHold + ANTICIPATE_MS))
      timers.push(window.setTimeout(finish, ENTER_MS + safeHold + ANTICIPATE_MS + EXPAND_SETTLE_MS))
    }

    return () => {
      cancelled = true
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [holdDuration])

  const isClassic = iconStyle === 'classic'

  // Exact tile proportions & common concentric arc center measured from New icon.png
  const tileSize = iconSize * MODERN_TILE_RATIO
  const gap = iconSize * MODERN_GAP_RATIO
  const tileRadius = tileSize * MODERN_RADIUS_RATIO
  const strokeWidth = 1.1

  const rippleCx = iconSize * MODERN_CENTER_NORM.cx
  const rippleCy = iconSize * MODERN_CENTER_NORM.cy
  const maxR = iconSize * 1.65
  const safeSpeed = Math.max(0.2, rippleSpeed)
  const rippleDuration = 3.2 / safeSpeed
  const bandStrokeWidth = tileSize * 0.24
  const sheenDuration = 0.68 / safeSpeed
  const sheenDelay = 0.32 / safeSpeed

  const selectedDef = TILE_DEFS.find((t) => t.id === expandTile) ?? TILE_DEFS[2]
  const selectedLocalX = selectedDef.col * (tileSize + gap)
  const selectedLocalY = selectedDef.row * (tileSize + gap)
  const originLeft = viewport.w / 2 - iconSize / 2 + selectedLocalX
  const originTop = viewport.h / 2 - iconSize / 2 + selectedLocalY

  const isLaunching = phase === 'anticipate' || phase === 'expand' || phase === 'done'
  const isExpanding = phase === 'expand' || phase === 'done'
  const reduced = reducedRef.current

  const expandBackground = isClassic
    ? (selectedDef.isMainDiagonal ? '#4DA3FF' : 'rgba(77, 163, 255, 0.55)')
    : selectedDef.expandColor

  return (
    <motion.div
      data-testid="splash-screen"
      data-phase={phase}
      data-expand-tile={expandTile}
      data-icon-style={iconStyle}
      role="status"
      aria-label="正在启动象限"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.22, ease: 'easeOut' } }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1400,
        display: 'grid',
        placeItems: 'center',
        backgroundColor: isExpanding ? targetBackgroundColor : backgroundColor,
        transition: isExpanding ? 'background-color 280ms ease 260ms' : 'none',
        overflow: 'hidden',
        userSelect: 'none',
        WebkitUserSelect: 'none'
      }}
    >
      <motion.svg
        width={iconSize}
        height={iconSize}
        viewBox={`0 0 ${iconSize} ${iconSize}`}
        initial={reduced ? { opacity: 0, scale: 1 } : { opacity: 0, scale: 0.92 }}
        animate={reduced ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1 }}
        transition={{ duration: reduced ? 0.18 : ENTER_MS / 1000, ease: [0.22, 1, 0.36, 1] }}
        style={{
          display: 'block',
          overflow: 'visible',
          pointerEvents: 'none'
        }}
        aria-hidden="true"
      >
        <defs>
          {TILE_DEFS.map((tile) => {
            const tx = tile.col * (tileSize + gap)
            const ty = tile.row * (tileSize + gap)
            return (
              <clipPath key={`clip-${tile.id}`} id={`${uid}-clip-${tile.id}`}>
                <rect x={tx} y={ty} width={tileSize} height={tileSize} rx={tileRadius} ry={tileRadius} />
              </clipPath>
            )
          })}

          <linearGradient id={`${uid}-modern-depth`} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.07)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.05)" />
          </linearGradient>

          <linearGradient id={`${uid}-edge-stroke`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.26)" />
            <stop offset="55%" stopColor="rgba(255,255,255,0.12)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.06)" />
          </linearGradient>

          <linearGradient id={`${uid}-sheen-v`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0)" />
            <stop offset="32%" stopColor="rgba(234,246,255,0.06)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.46)" />
            <stop offset="68%" stopColor="rgba(234,246,255,0.06)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
        </defs>

        {TILE_DEFS.map((tile) => {
          const tx = tile.col * (tileSize + gap)
          const ty = tile.row * (tileSize + gap)
          const isSelected = tile.id === expandTile
          const hideForOverlay = isSelected && isLaunching
          const fadeOutOther = !isSelected && isLaunching
          const modernSpec = MODERN_TILE_BANDS[tile.id]
          const tileMaterial = isClassic
            ? (tile.isMainDiagonal ? 'classic-primary' : 'classic-secondary')
            : 'modern-ripple'

          return (
            <motion.g
              key={tile.id}
              data-tile={tile.id}
              data-tile-material={tileMaterial}
              style={{
                transformOrigin: `${tx + tileSize / 2}px ${ty + tileSize / 2}px`
              }}
              animate={
                hideForOverlay
                  ? { opacity: 0, scale: 1 }
                  : fadeOutOther
                    ? { opacity: 0, scale: 0.88 }
                    : { opacity: 1, scale: 1 }
              }
              transition={
                hideForOverlay
                  ? { duration: 0 }
                  : { duration: 0.16, ease: [0.32, 0, 0.67, 0] }
              }
            >
              <g clipPath={`url(#${uid}-clip-${tile.id})`}>
                {isClassic ? (
                  <rect
                    x={tx}
                    y={ty}
                    width={tileSize}
                    height={tileSize}
                    rx={tileRadius}
                    ry={tileRadius}
                    fill="#4DA3FF"
                    fillOpacity={tile.isMainDiagonal ? 1 : 0.55}
                  />
                ) : (
                  <>
                    <rect
                      x={tx}
                      y={ty}
                      width={tileSize}
                      height={tileSize}
                      rx={tileRadius}
                      ry={tileRadius}
                      fill={modernSpec.baseColor}
                    />

                    {/* Exact concentric filled circular zones connecting seamlessly across all 4 tiles */}
                    {modernSpec.rings.map((ring) => (
                      <circle
                        key={`band-${tile.id}-${ring.rNorm}`}
                        cx={rippleCx}
                        cy={rippleCy}
                        r={ring.rNorm * iconSize}
                        fill={ring.color}
                      />
                    ))}

                    <rect
                      x={tx}
                      y={ty}
                      width={tileSize}
                      height={tileSize}
                      rx={tileRadius}
                      ry={tileRadius}
                      fill={`url(#${uid}-modern-depth)`}
                    />

                    {/* Slow concentric ripple waves radiating from the exact same center */}
                    {!reduced && Array.from({ length: RIPPLE_COUNT }, (_, idx) => {
                      const delay = -(idx * (rippleDuration / RIPPLE_COUNT))
                      return (
                        <motion.circle
                          key={`wave-${tile.id}-${idx}`}
                          cx={rippleCx}
                          cy={rippleCy}
                          fill="none"
                          stroke={tile.bandColor}
                          strokeWidth={bandStrokeWidth}
                          initial={{ r: 0, opacity: 0 }}
                          animate={{
                            r: [0, maxR],
                            opacity: [0, tile.bandPeakOpacity, tile.bandPeakOpacity * 0.72, 0]
                          }}
                          transition={{
                            duration: rippleDuration,
                            repeat: Infinity,
                            ease: 'linear',
                            delay,
                            times: [0, 0.12, 0.72, 1]
                          }}
                        />
                      )
                    })}
                  </>
                )}

                {/* Diagonal highlight sheen sweeping from top-right to bottom-left (~1s average period) */}
                {!reduced && (
                  <motion.g
                    data-splash-sheen="true"
                    opacity={isClassic ? (tile.isMainDiagonal ? 0.92 : 0.45) : (tile.id === 'bottom-left' ? 0.7 : 1)}
                    initial={{ x: iconSize * 1.15, y: -iconSize * 1.15 }}
                    animate={{
                      x: [iconSize * 1.15, -iconSize * 1.15],
                      y: [-iconSize * 1.15, iconSize * 1.15]
                    }}
                    transition={{
                      duration: sheenDuration,
                      repeat: Infinity,
                      repeatDelay: sheenDelay,
                      ease: [0.35, 0, 0.2, 1]
                    }}
                  >
                    <g transform={`translate(${iconSize / 2}, ${iconSize / 2}) rotate(45)`}>
                      <rect
                        x={-iconSize * 1.25}
                        y={-iconSize * 0.20}
                        width={iconSize * 2.5}
                        height={iconSize * 0.40}
                        fill={`url(#${uid}-sheen-v)`}
                      />
                    </g>
                  </motion.g>
                )}
              </g>

              {!isClassic && (
                <rect
                  x={tx + strokeWidth / 2}
                  y={ty + strokeWidth / 2}
                  width={tileSize - strokeWidth}
                  height={tileSize - strokeWidth}
                  rx={tileRadius - strokeWidth / 2}
                  ry={tileRadius - strokeWidth / 2}
                  fill="none"
                  stroke={`url(#${uid}-edge-stroke)`}
                  strokeWidth={strokeWidth}
                />
              )}
            </motion.g>
          )
        })}
      </motion.svg>

      {/* Seamless fixed-layer handoff for anticipation pullback + spring launch to full viewport */}
      {isLaunching && (
        <motion.div
          data-testid="splash-expand-tile"
          data-expand-phase={phase}
          initial={{
            left: originLeft,
            top: originTop,
            width: tileSize,
            height: tileSize,
            borderRadius: tileRadius,
            scale: 1,
            x: 0,
            y: 0
          }}
          animate={
            phase === 'anticipate'
              ? {
                  left: originLeft,
                  top: originTop,
                  width: tileSize,
                  height: tileSize,
                  borderRadius: tileRadius,
                  scale: 0.90,
                  x: selectedDef.pullX,
                  y: selectedDef.pullY
                }
              : {
                  left: 0,
                  top: 0,
                  width: viewport.w,
                  height: viewport.h,
                  borderRadius: 0,
                  scale: 1,
                  x: 0,
                  y: 0
                }
          }
          transition={
            phase === 'anticipate'
              ? { duration: ANTICIPATE_MS / 1000, ease: [0.32, 0, 0.67, 0] }
              : {
                  type: 'spring',
                  stiffness: 260,
                  damping: 24,
                  mass: 0.9
                }
          }
          style={{
            position: 'fixed',
            overflow: 'hidden',
            background: expandBackground,
            boxShadow: isExpanding || isClassic
              ? 'none'
              : 'inset 0 0 0 1px rgba(255,255,255,0.20)',
            willChange: 'transform, width, height, left, top, border-radius',
            pointerEvents: 'none'
          }}
          aria-hidden="true"
        >
          {/* Final 30% crossfade into the destination app background color */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: isExpanding ? 1 : 0 }}
            transition={
              isExpanding
                ? { delay: 0.34, duration: 0.22, ease: 'easeInOut' }
                : { duration: 0 }
            }
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: targetBackgroundColor
            }}
          />
        </motion.div>
      )}
    </motion.div>
  )
}
