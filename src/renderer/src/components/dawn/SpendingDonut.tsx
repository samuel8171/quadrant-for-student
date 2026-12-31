/**
 * Adapted from DawnUI (spending-donut: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/spending-donut.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useEffect, useState } from 'react'

export interface SpendingDonutSegment {
  id: string
  label: string
  /** Exact share in [0, 100] */
  percent: number
  /** Formatted duration or metric text (e.g. "6.5h", "45m") */
  valueText: string
  /** Accent hex color of this segment */
  color: string
  /** Category icon rendered inside legend badge & center readout */
  icon?: React.ReactNode
  /** High-contrast foreground ink for icon on solid segment color */
  iconInk?: string
}

export interface SpendingDonutProps {
  segments: readonly SpendingDonutSegment[]
  /** Fallback text when there are no segments */
  emptyText?: string
  /** Accessible name for the chart */
  ariaLabel?: string
  className?: string
}

const RADIUS = 42
const CENTER = 60

export function SpendingDonut({
  segments,
  emptyText = '暂无数据',
  ariaLabel = '分类占比环形图',
  className = ''
}: SpendingDonutProps): JSX.Element {
  const [selectedId, setSelectedId] = useState<string | null>(() => segments[0]?.id ?? null)

  // Keep selectedId valid when segment list changes
  useEffect(() => {
    if (segments.length === 0) {
      if (selectedId !== null) setSelectedId(null)
      return
    }
    if (!selectedId || !segments.some((s) => s.id === selectedId)) {
      setSelectedId(segments[0].id)
    }
  }, [segments, selectedId])

  if (segments.length === 0) {
    return (
      <div className={`dawn-donut dawn-donut--empty${className ? ` ${className}` : ''}`}>
        <div className="dawn-donut-ring-wrap" aria-hidden="true">
          <svg viewBox="0 0 120 120" className="dawn-donut-svg">
            <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" className="dawn-donut-track" strokeWidth="11" />
          </svg>
          <output className="dawn-donut-output">
            <strong className="dawn-donut-pct">—</strong>
          </output>
        </div>
        <p className="dawn-donut-empty-text">{emptyText}</p>
      </div>
    )
  }

  const activeSeg = segments.find((s) => s.id === selectedId) ?? segments[0]
  const gap = segments.length > 1 ? 1.3 : 0

  let runningOffset = 0
  const arcs = segments.map((seg) => {
    const startOffset = runningOffset
    runningOffset += seg.percent
    const dashLen = Math.max(0.6, seg.percent - gap)
    return { seg, startOffset, dashLen }
  })

  return (
    <div
      className={`dawn-donut${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={ariaLabel}
    >
      <div className="dawn-donut-ring-wrap">
        <svg viewBox="0 0 120 120" className="dawn-donut-svg" aria-hidden="true">
          <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" className="dawn-donut-track" strokeWidth="11" />
          {arcs.map(({ seg, startOffset, dashLen }) => {
            const isSelected = seg.id === activeSeg.id
            return (
              <circle
                key={seg.id}
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                fill="none"
                stroke={seg.color}
                pathLength={100}
                strokeDasharray={`${dashLen.toFixed(2)} 100`}
                strokeDashoffset={(-startOffset).toFixed(2)}
                strokeLinecap="butt"
                transform={`rotate(-90 ${CENTER} ${CENTER})`}
                className={`dawn-donut-arc${isSelected ? ' is-active' : ''}`}
                style={{
                  strokeWidth: isSelected ? 17 : 11,
                  opacity: isSelected ? 1 : 0.45
                }}
                onClick={() => setSelectedId(seg.id)}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setSelectedId(seg.id)
                }}
              />
            )
          })}
        </svg>

        <output className="dawn-donut-output" aria-live="polite" aria-label={`${activeSeg.label} ${Math.round(activeSeg.percent)}%`}>
          <strong className="dawn-donut-pct">{Math.round(activeSeg.percent)}%</strong>
        </output>
      </div>

      <div className="dawn-donut-legend" role="list" aria-label="分类图例">
        {segments.map((seg) => {
          const isSelected = seg.id === activeSeg.id
          return (
            <button
              key={seg.id}
              type="button"
              role="listitem"
              className={`dawn-donut-legend-btn${isSelected ? ' is-active' : ''}`}
              aria-pressed={isSelected}
              onClick={() => setSelectedId(seg.id)}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'touch') setSelectedId(seg.id)
              }}
            >
              <span
                className="dawn-donut-badge"
                style={{
                  backgroundColor: seg.color,
                  color: seg.iconInk ?? '#12161F'
                }}
                aria-hidden="true"
              >
                {seg.icon ?? <i className="dawn-donut-dot" style={{ backgroundColor: seg.iconInk ?? '#ffffff' }} />}
              </span>
              <span className="dawn-donut-name">{seg.label}</span>
              <span className="dawn-donut-meta">
                <span className="dawn-donut-val">{seg.valueText}</span>
                <span className="dawn-donut-share">{Math.round(seg.percent)}%</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default SpendingDonut
