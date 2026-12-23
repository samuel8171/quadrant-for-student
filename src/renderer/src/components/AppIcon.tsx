import { useId, useMemo } from 'react'
import { useIconStore, type AppIconStyle } from '../lib/iconSettings'
import {
  MODERN_CENTER_NORM,
  MODERN_GAP_RATIO,
  MODERN_RADIUS_RATIO,
  MODERN_TILE_BANDS,
  MODERN_TILE_RATIO,
  type ModernTileId
} from '../lib/modernIconSpec'

interface AppIconProps {
  className?: string
  size?: number
  /** 可选覆盖图标风格；未传入时自动跟随全局设置 */
  variant?: AppIconStyle
}

const MARGIN = 3.0
const SPAN = 94.0
const TILE_SIZE = SPAN * MODERN_TILE_RATIO
const GAP = SPAN * MODERN_GAP_RATIO
const TILE_RX = TILE_SIZE * MODERN_RADIUS_RATIO
const STROKE_W = 1.1
const ARC_CX = MARGIN + MODERN_CENTER_NORM.cx * SPAN
const ARC_CY = MARGIN + MODERN_CENTER_NORM.cy * SPAN

const TILES: ReadonlyArray<{ id: ModernTileId; x: number; y: number; classicOpacity: number }> = [
  { id: 'top-left', x: MARGIN, y: MARGIN, classicOpacity: 1 },
  { id: 'top-right', x: MARGIN + TILE_SIZE + GAP, y: MARGIN, classicOpacity: 0.55 },
  { id: 'bottom-left', x: MARGIN, y: MARGIN + TILE_SIZE + GAP, classicOpacity: 0.55 },
  { id: 'bottom-right', x: MARGIN + TILE_SIZE + GAP, y: MARGIN + TILE_SIZE + GAP, classicOpacity: 1 }
]

export default function AppIcon({ className = 'brand-logo', size, variant }: AppIconProps): JSX.Element {
  const rawUid = useId()
  const uid = useMemo(() => rawUid.replace(/[^a-zA-Z0-9_-]/g, ''), [rawUid])
  const storeStyle = useIconStore((s) => s.style)
  const effectiveVariant = variant ?? storeStyle

  return (
    <span
      className={className}
      data-icon-variant={effectiveVariant}
      style={size ? { width: size, height: size } : undefined}
      aria-hidden="true"
    >
      {effectiveVariant === 'classic' ? (
        <svg
          viewBox="0 0 100 100"
          width="100%"
          height="100%"
          xmlns="http://www.w3.org/2000/svg"
          style={{ display: 'block', overflow: 'visible' }}
        >
          {TILES.map((tile) => (
            <rect
              key={tile.id}
              x={tile.x}
              y={tile.y}
              width={TILE_SIZE}
              height={TILE_SIZE}
              rx={TILE_RX}
              ry={TILE_RX}
              fill="#4DA3FF"
              opacity={tile.classicOpacity}
            />
          ))}
        </svg>
      ) : (
        <svg
          viewBox="0 0 100 100"
          width="100%"
          height="100%"
          xmlns="http://www.w3.org/2000/svg"
          style={{ display: 'block', overflow: 'visible' }}
        >
          <defs>
            {TILES.map((tile) => (
              <clipPath key={`clip-${tile.id}`} id={`${uid}-clip-${tile.id}`}>
                <rect x={tile.x} y={tile.y} width={TILE_SIZE} height={TILE_SIZE} rx={TILE_RX} ry={TILE_RX} />
              </clipPath>
            ))}
            <linearGradient id={`${uid}-sheen`} x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.07)" />
              <stop offset="50%" stopColor="rgba(255,255,255,0)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.05)" />
            </linearGradient>
            <linearGradient id={`${uid}-edge`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.26)" />
              <stop offset="55%" stopColor="rgba(255,255,255,0.12)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0.06)" />
            </linearGradient>
          </defs>

          {TILES.map((tile) => {
            const spec = MODERN_TILE_BANDS[tile.id]
            return (
              <g key={tile.id}>
                <g clipPath={`url(#${uid}-clip-${tile.id})`}>
                  <rect
                    x={tile.x}
                    y={tile.y}
                    width={TILE_SIZE}
                    height={TILE_SIZE}
                    rx={TILE_RX}
                    ry={TILE_RX}
                    fill={spec.baseColor}
                  />
                  {spec.rings.map((ring) => (
                    <circle
                      key={`${tile.id}-${ring.rNorm}`}
                      cx={ARC_CX}
                      cy={ARC_CY}
                      r={ring.rNorm * SPAN}
                      fill={ring.color}
                    />
                  ))}
                  <rect
                    x={tile.x}
                    y={tile.y}
                    width={TILE_SIZE}
                    height={TILE_SIZE}
                    rx={TILE_RX}
                    ry={TILE_RX}
                    fill={`url(#${uid}-sheen)`}
                  />
                </g>
                <rect
                  x={tile.x + STROKE_W / 2}
                  y={tile.y + STROKE_W / 2}
                  width={TILE_SIZE - STROKE_W}
                  height={TILE_SIZE - STROKE_W}
                  rx={TILE_RX - STROKE_W / 2}
                  ry={TILE_RX - STROKE_W / 2}
                  fill="none"
                  stroke={`url(#${uid}-edge)`}
                  strokeWidth={STROKE_W}
                />
              </g>
            )
          })}
        </svg>
      )}
    </span>
  )
}
