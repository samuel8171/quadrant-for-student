/**
 * Adapted from DawnUI (tide-progress: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/tide-progress.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useEffect, useId, useRef, useState } from 'react'
import { clamp, isReducedMotion } from './springPhysics'

export interface TideProgressProps {
  /** Progress percentage 0..100 */
  percent: number
  /** Visual geometry: circular vessel (DawnUI default) or horizontal bar */
  variant?: 'circle' | 'bar'
  /** Circle diameter in px (when variant === 'circle', default 112) */
  size?: number
  /** Pause wave translation immediately when inactive/hidden */
  paused?: boolean
  /** Primary display text override (defaults to rounded `${percent}%`) */
  label?: string
  /** Optional subtitle below label */
  subtitle?: string
  className?: string
  ariaLabel?: string
}

/** Build DawnUI's seamless double-period sine wave path (232x140 tile). */
export function buildTideWavePath(width = 116, height = 140, baseline = 8, amplitude = 5): string {
  const doubleW = width * 2
  let d = `M0 ${height} L0 ${baseline}`
  for (let x = 0; x <= doubleW; x += 4) {
    const y = baseline + amplitude * Math.sin((x / width) * Math.PI * 2)
    d += ` L${x} ${y.toFixed(2)}`
  }
  d += ` L${doubleW} ${height} Z`
  return d
}

// Precomputed static double-period sine path (zero per-render/per-frame path generation)
const STATIC_TIDE_WAVE_PATH = buildTideWavePath(116, 140, 8, 5)

export function TideProgress({
  percent,
  variant = 'circle',
  size = 112,
  paused = false,
  label,
  subtitle,
  className = '',
  ariaLabel = '进度'
}: TideProgressProps): JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null)
  const [docHidden, setDocHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  )
  const [inView, setInView] = useState(true)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const onVis = (): void => setDocHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => setInView(entries.some((e) => e.isIntersecting)),
      { threshold: 0.01 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const isPaused = paused || docHidden || !inView || isReducedMotion()
  const p = clamp(Number.isFinite(percent) ? percent : 0, 0, 100)
  const shownLabel = label ?? `${Math.round(p)}%`
  const clipId = useId()

  if (variant === 'bar') {
    return (
      <div
        ref={rootRef}
        className={`dawn-tide-bar${isPaused ? ' is-paused' : ''}${className ? ` ${className}` : ''}`}
        role="progressbar"
        aria-valuenow={Math.round(p)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={ariaLabel}
      >
        <div
          className="dawn-tide-bar-fill"
          style={{ transform: `scaleX(${(p / 100).toFixed(4)})` }}
        >
          <svg
            className="dawn-tide-bar-wave"
            viewBox="0 0 232 140"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d={STATIC_TIDE_WAVE_PATH} />
          </svg>
        </div>
        <div className="dawn-tide-bar-copy">
          <strong>{shownLabel}</strong>
          {subtitle && <span>{subtitle}</span>}
        </div>
      </div>
    )
  }

  // Keep .dawn-tide-level height = 100% so translate3d(% of self) aligns 1:1 with clipPath inset(% of orb)
  const yOffsetPct = (1 - p / 100) * 100
  // Wave baseline sits ~4% below top of .dawn-tide-level; push white clip slightly inside liquid so white never washes out above the crest in light mode
  const whiteClipPct = clamp(yOffsetPct + 4, 0, 100)

  return (
    <div
      ref={rootRef}
      className={`dawn-tide${isPaused ? ' is-paused' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--dawn-tide-size': `${size}px` } as React.CSSProperties}
      role="progressbar"
      aria-valuenow={Math.round(p)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel}
    >
      <div
        className="dawn-tide-level"
        style={{ transform: `translate3d(0, calc(${yOffsetPct.toFixed(2)}% - 3px), 0)` }}
        aria-hidden="true"
      >
        <svg className="dawn-tide-svg dawn-tide-svg--back" viewBox="0 0 232 140" preserveAspectRatio="none">
          <path d={STATIC_TIDE_WAVE_PATH} />
        </svg>
        <svg className="dawn-tide-svg dawn-tide-svg--front" viewBox="0 0 232 140" preserveAspectRatio="none">
          <path d={STATIC_TIDE_WAVE_PATH} />
        </svg>
      </div>

      {/* Two-layer high-contrast text: crisp var(--text) above liquid & pure white strictly inside liquid */}
      <div className="dawn-tide-readout" aria-hidden="true">
        <strong className="dawn-tide-val">{shownLabel}</strong>
        {subtitle && <small className="dawn-tide-sub">{subtitle}</small>}
      </div>
      <div
        className="dawn-tide-readout dawn-tide-readout--inverted"
        style={{ clipPath: `inset(${whiteClipPct.toFixed(2)}% 0 0 0)` }}
        data-clip-id={clipId}
        aria-hidden="true"
      >
        <strong className="dawn-tide-val">{shownLabel}</strong>
        {subtitle && <small className="dawn-tide-sub">{subtitle}</small>}
      </div>
    </div>
  )
}

export default TideProgress
