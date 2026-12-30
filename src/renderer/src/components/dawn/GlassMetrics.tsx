/**
 * Adapted from DawnUI (glass-metrics: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/glass-metrics.html)
 * & Fluid Glass UI (https://github.com/csuyincs-creator/fluidglass-ui)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * DawnUI: PolyForm Noncommercial License 1.0.0 (https://polyformproject.org/licenses/noncommercial/1.0.0)
 * Fluid Glass UI: Apache License 2.0 — Copyright 2026 csuyincs-creator (清晨方白晓), modified for Quadrant.
 */
import type { ReactNode } from 'react'
import { useCallback, useRef } from 'react'
import { clamp, isReducedMotion } from './springPhysics'

export type GlassMetricsTone = 'accent' | 'cyan' | 'warm' | 'violet' | 'neutral'

export interface GlassMetricsProps {
  /** Optional eyebrow micro-label */
  eyebrow?: ReactNode
  /** Optional card title */
  title?: ReactNode
  /** Optional primary metric value */
  value?: ReactNode
  /** Optional unit beside value */
  unit?: ReactNode
  /** Optional delta / footer caption */
  footer?: ReactNode
  /** Fluid color aura preset */
  tone?: GlassMetricsTone
  /** Enable pointer-tracking specular sheen (auto-disabled in reduced motion) */
  interactive?: boolean
  /** Custom children rendered inside the content layer */
  children?: ReactNode
  className?: string
  onClick?: () => void
  ariaLabel?: string
  dataTutorialId?: string
}

/**
 * Fluid liquid-glass surface card inspired by DawnUI `glass-metrics`.
 * Uses lightweight CSS multi-lobe aura + micro-noise + pointer specular highlight (zero WebGL context cost)
 * and never wraps a `.gs-plate` inside a transformed container.
 */
export function GlassMetrics({
  eyebrow,
  title,
  value,
  unit,
  footer,
  tone = 'accent',
  interactive = true,
  children,
  className = '',
  onClick,
  ariaLabel,
  dataTutorialId
}: GlassMetricsProps): JSX.Element {
  const cardRef = useRef<HTMLDivElement>(null)

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!interactive || isReducedMotion()) return
      const el = cardRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const x = clamp((e.clientX - rect.left) / rect.width, 0, 1) * 100
      const y = clamp((e.clientY - rect.top) / rect.height, 0, 1) * 100
      el.style.setProperty('--dawn-gm-px', `${x.toFixed(1)}%`)
      el.style.setProperty('--dawn-gm-py', `${y.toFixed(1)}%`)
      el.style.setProperty('--dawn-gm-hot', '1')
    },
    [interactive]
  )

  const handlePointerLeave = useCallback(() => {
    const el = cardRef.current
    if (!el) return
    el.style.setProperty('--dawn-gm-hot', '0')
  }, [])

  const clickable = Boolean(onClick)

  return (
    <div
      ref={cardRef}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={ariaLabel}
      data-tutorial-id={dataTutorialId}
      className={`dawn-gm dawn-gm--${tone}${clickable ? ' is-clickable' : ''}${className ? ` ${className}` : ''}`}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={onClick}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onClick?.()
              }
            }
          : undefined
      }
    >
      <div className="dawn-gm-aura" aria-hidden="true" />
      <div className="dawn-gm-scrim" aria-hidden="true" />
      <div className="dawn-gm-noise" aria-hidden="true" />
      <div className="dawn-gm-specular" aria-hidden="true" />
      <div className="dawn-gm-content">
        {eyebrow && <div className="dawn-gm-eyebrow">{eyebrow}</div>}
        {title && <div className="dawn-gm-title">{title}</div>}
        {value !== undefined && (
          <div className="dawn-gm-val-row">
            <span className="dawn-gm-value">{value}</span>
            {unit && <span className="dawn-gm-unit">{unit}</span>}
          </div>
        )}
        {children}
        {footer && <div className="dawn-gm-footer">{footer}</div>}
      </div>
    </div>
  )
}

export default GlassMetrics
