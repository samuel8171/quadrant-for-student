/**
 * Adapted from DawnUI (budget-gauge: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/budget-gauge.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { EASE, SettlingLoop, clamp, isReducedMotion } from './springPhysics'

export type BudgetGaugeTone = 'normal' | 'warning' | 'overrun'

export interface BudgetGaugeGeometry {
  cx: number
  cy: number
  r: number
  a0: number
  a1: number
}

export const BUDGET_GAUGE_ARC: BudgetGaugeGeometry = {
  cx: 100,
  cy: 100,
  r: 82,
  a0: 200,
  a1: -20
}

/** Polar projection on SVG y-down coordinates. */
export function gaugePolar(deg: number, radius: number, g = BUDGET_GAUGE_ARC): [number, number] {
  const rad = (deg * Math.PI) / 180
  return [g.cx + radius * Math.cos(rad), g.cy - radius * Math.sin(rad)]
}

/** Classify utilization ratio (%) into normal, amber warning, or red overrun. */
export function classifyBudgetTone(percent: number, warningThreshold = 90): BudgetGaugeTone {
  if (percent > 100) return 'overrun'
  if (percent >= warningThreshold) return 'warning'
  return 'normal'
}

export interface GaugeTickSegment {
  x1: number
  y1: number
  x2: number
  y2: number
  k: number
  opacity: number
}

/** Compute DawnUI's 72-degree tapered comet-tail radial ticks behind the current needle angle. */
export function buildBudgetTicks(percent: number, g = BUDGET_GAUGE_ARC): GaugeTickSegment[] {
  const clamped = clamp(percent, 0, 100)
  const end = g.a0 - ((g.a0 - g.a1) * clamped) / 100
  const tail = 72
  const out: GaugeTickSegment[] = []
  for (let a = end + tail; a >= end - 0.01; a -= 2.4) {
    if (a > g.a0) continue
    const k = clamp(1 - (a - end) / tail, 0, 1)
    const [x1, y1] = gaugePolar(a, g.r - 9, g)
    const [x2, y2] = gaugePolar(a, g.r - 9 - 6 - k * 9, g)
    out.push({ x1, y1, x2, y2, k, opacity: 0.25 + 0.75 * k })
  }
  return out
}

const OUTER_DOTS = (() => {
  const dots: Array<[number, number]> = []
  for (let a = BUDGET_GAUGE_ARC.a0; a >= BUDGET_GAUGE_ARC.a1 - 0.01; a -= 4) {
    dots.push(gaugePolar(a, BUDGET_GAUGE_ARC.r))
  }
  return dots
})()

const BASE_ARC_PATH = (() => {
  const [sx, sy] = gaugePolar(BUDGET_GAUGE_ARC.a0, BUDGET_GAUGE_ARC.r - 12)
  const [ex, ey] = gaugePolar(BUDGET_GAUGE_ARC.a1, BUDGET_GAUGE_ARC.r - 12)
  const r = BUDGET_GAUGE_ARC.r - 12
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r} ${r} 0 1 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`
})()

export interface BudgetGaugeProps {
  /** Utilization percentage (can exceed 100 to enter overrun red state) */
  percent: number
  /** Warning threshold percentage (default 90 -> shifts to amber) */
  warningThreshold?: number
  /** Title shown above or as aria-label */
  title?: string
  /** Optional formatted spent / budget summary (e.g. "已用 390 / 500") */
  subtitle?: string
  /** Short semantic label directly beneath the percentage inside the arc (e.g. "已消耗", "已超支") */
  caption?: string
  /** Optional center readout override (defaults to rounded percent) */
  valueLabel?: string
  /** Unit next to readout (default '%') */
  unit?: string
  /** Compact mode for KPI cards / SettleFooter */
  size?: 'compact' | 'full'
  /** Optional end-cap glyphs (defaults to '0' and '100') */
  endLabels?: readonly [string, string]
  /** Whether to show start/end cap badges (defaults to true in full size, false in compact size to avoid tiny blur) */
  showEndLabels?: boolean
  className?: string
  ariaLabel?: string
}

export function BudgetGauge({
  percent,
  warningThreshold = 90,
  title,
  subtitle,
  caption,
  valueLabel,
  unit = '%',
  size = 'full',
  endLabels = ['0', '100'],
  showEndLabels,
  className = '',
  ariaLabel
}: BudgetGaugeProps): JSX.Element {
  const safeTarget = Number.isFinite(percent) ? Math.max(0, percent) : 0
  const [shownPct, setShownPct] = useState(safeTarget)
  const animRef = useRef({ from: safeTarget, to: safeTarget, t0: 0, dur: 0.65, current: safeTarget })
  const loopRef = useRef<SettlingLoop | null>(null)

  useEffect(() => {
    const driver = new SettlingLoop((_dt, nowSec) => {
      const a = animRef.current
      const k = clamp((nowSec - a.t0) / a.dur, 0, 1)
      const val = a.from + (a.to - a.from) * EASE.out(k)
      a.current = val
      setShownPct(val)
      return k < 1
    })
    loopRef.current = driver
    return () => {
      driver.dispose()
      loopRef.current = null
    }
  }, [])

  useEffect(() => {
    if (isReducedMotion()) {
      animRef.current.current = safeTarget
      setShownPct(safeTarget)
      return
    }
    if (Math.abs(safeTarget - animRef.current.to) < 0.05) return
    animRef.current = {
      from: animRef.current.current,
      to: safeTarget,
      t0: performance.now() / 1000,
      dur: 0.65,
      current: animRef.current.current
    }
    loopRef.current?.wake()
  }, [safeTarget])

  const tone = classifyBudgetTone(safeTarget, warningThreshold)
  const ticks = useMemo(() => buildBudgetTicks(shownPct), [shownPct])
  const renderEnds = showEndLabels ?? size !== 'compact'
  const startCap = gaugePolar(BUDGET_GAUGE_ARC.a0, BUDGET_GAUGE_ARC.r)
  const endCap = gaugePolar(BUDGET_GAUGE_ARC.a1, BUDGET_GAUGE_ARC.r)

  const displayNum = valueLabel ?? String(Math.round(shownPct))
  const startLabelW = Math.max(20, endLabels[0].length * 6.2 + 10)
  const endLabelW = Math.max(20, endLabels[1].length * 6.2 + 10)
  const endCapYOffset = size === 'compact' ? 10 : 6
  const viewBox = renderEnds ? '-12 4 224 148' : '8 10 184 118'

  return (
    <div
      className={`dawn-bg dawn-bg--${size} is-${tone}${caption ? ' has-caption' : ''}${className ? ` ${className}` : ''}`}
      role="meter"
      aria-label={ariaLabel ?? title ?? '预算仪表'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(safeTarget)}
    >
      {title && <div className="dawn-bg-head">{title}</div>}
      <div className="dawn-bg-dial">
        <svg viewBox={viewBox} className="dawn-bg-svg" aria-hidden="true">
          <path d={BASE_ARC_PATH} className="dawn-bg-base-arc" />
          <g className="dawn-bg-dots">
            {OUTER_DOTS.map(([x, y], i) => (
              <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={size === 'compact' ? '1.75' : '1.5'} />
            ))}
          </g>
          <g className="dawn-bg-ticks">
            {ticks.map((tk, i) => (
              <line
                key={i}
                x1={tk.x1.toFixed(1)}
                y1={tk.y1.toFixed(1)}
                x2={tk.x2.toFixed(1)}
                y2={tk.y2.toFixed(1)}
                className="dawn-bg-tick"
                style={{ opacity: tk.opacity.toFixed(2) }}
              />
            ))}
          </g>
          {renderEnds && (
            <g className="dawn-bg-ends">
              <rect
                x={(startCap[0] - startLabelW / 2).toFixed(1)}
                y={(startCap[1] + endCapYOffset - 9).toFixed(1)}
                width={startLabelW.toFixed(1)}
                height="18"
                rx="9"
                ry="9"
              />
              <text x={startCap[0].toFixed(1)} y={(startCap[1] + endCapYOffset + 3.4).toFixed(1)}>
                {endLabels[0]}
              </text>
              <rect
                x={(endCap[0] - endLabelW / 2).toFixed(1)}
                y={(endCap[1] + endCapYOffset - 9).toFixed(1)}
                width={endLabelW.toFixed(1)}
                height="18"
                rx="9"
                ry="9"
              />
              <text x={endCap[0].toFixed(1)} y={(endCap[1] + endCapYOffset + 3.4).toFixed(1)}>
                {endLabels[1]}
              </text>
            </g>
          )}
        </svg>

        <div className="dawn-bg-value">
          <div className="dawn-bg-num">
            <span>{displayNum}</span>
            {unit && <small>{unit}</small>}
          </div>
          {caption && <span className="dawn-bg-caption">{caption}</span>}
        </div>
      </div>

      {subtitle && <div className="dawn-bg-sub">{subtitle}</div>}
    </div>
  )
}

export default BudgetGauge
