/**
 * Adapted from DawnUI (star-spark: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/star-spark.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import React, { useEffect, useRef } from 'react'
import { isReducedMotion } from './gesturePhysics'

export interface StarSparkProps {
  starred: boolean
  onToggle: (nextStarred: boolean) => void
  size?: number
  label?: string
  disabled?: boolean
  className?: string
}

const STAR_PATH = 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z'
const SPARK_ANGLES = [0, 72, 144, 216, 288] as const

export function StarSpark({
  starred,
  onToggle,
  size = 20,
  label,
  disabled = false,
  className
}: StarSparkProps): JSX.Element {
  const sparkRefs = useRef<(HTMLElement | null)[]>([])
  const prevStarredRef = useRef(starred)

  useEffect(() => {
    const justStarred = starred && !prevStarredRef.current
    prevStarredRef.current = starred
    if (!justStarred || isReducedMotion()) return

    const rStart = Math.round(size * 0.72)
    const rEnd = Math.round(size * 1.28)
    for (let k = 0; k < SPARK_ANGLES.length; k++) {
      const el = sparkRefs.current[k]
      if (!el || typeof el.animate !== 'function') continue
      const deg = SPARK_ANGLES[k]
      el.animate(
        [
          {
            transform: `rotate(${deg}deg) translateY(${-rStart}px) scaleY(1)`,
            opacity: 1
          },
          {
            transform: `rotate(${deg}deg) translateY(${-rEnd}px) scaleY(0.2)`,
            opacity: 0
          }
        ],
        {
          duration: 520,
          delay: 110,
          easing: 'ease-out',
          fill: 'both'
        }
      )
    }
  }, [starred, size])

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation()
    if (disabled) return
    onToggle(!starred)
  }

  return (
    <button
      type="button"
      className={`dawn-star-btn${starred ? ' is-starred' : ''}${className ? ` ${className}` : ''}`}
      aria-pressed={starred}
      aria-label={label ?? (starred ? '取消星标' : '加星标')}
      title={label ?? (starred ? '取消星标' : '加星标')}
      disabled={disabled}
      onClick={handleClick}
      style={{ '--dawn-star-size': `${size}px` } as React.CSSProperties}
    >
      <span className="dawn-star-stack" aria-hidden="true">
        <svg
          className="dawn-star-outline"
          viewBox="0 0 24 24"
          width={size}
          height={size}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        >
          <path d={STAR_PATH} />
        </svg>
        <svg
          className="dawn-star-fill"
          viewBox="0 0 24 24"
          width={size}
          height={size}
          fill="currentColor"
        >
          <path d={STAR_PATH} />
        </svg>
        {SPARK_ANGLES.map((deg, idx) => (
          <i
            key={deg}
            ref={(node) => {
              sparkRefs.current[idx] = node
            }}
            className="dawn-star-spark"
          />
        ))}
      </span>
    </button>
  )
}

export default StarSpark
