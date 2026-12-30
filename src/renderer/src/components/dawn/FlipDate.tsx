/**
 * Adapted from DawnUI (flip-date: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/flip-date.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useEffect, useRef, useState } from 'react'
import { isReducedMotion } from './springPhysics'

export interface FlipDateProps {
  /** Primary displayed day number or 1-2 character label (e.g. 14 or "08") */
  day: number | string
  /** Header label above the flap (e.g. "十二月" or "2026年12月") */
  monthLabel?: string
  /** Optional subtitle below the flap (e.g. "星期三") */
  weekdayLabel?: string
  /** Visual size preset */
  size?: 'sm' | 'md' | 'lg'
  className?: string
  onClick?: () => void
  ariaLabel?: string
}

export function FlipDate({
  day,
  monthLabel,
  weekdayLabel,
  size = 'md',
  className = '',
  onClick,
  ariaLabel
}: FlipDateProps): JSX.Element {
  const nextText = typeof day === 'number' ? String(day).padStart(2, '0') : String(day)
  const [shown, setShown] = useState(nextText)
  const [flippingFrom, setFlippingFrom] = useState<string | null>(null)
  const topFlapRef = useRef<HTMLDivElement>(null)
  const botFlapRef = useRef<HTMLDivElement>(null)
  const prevRef = useRef(nextText)

  useEffect(() => {
    if (prevRef.current === nextText) return
    const fromVal = prevRef.current
    prevRef.current = nextText

    if (isReducedMotion() || typeof Element === 'undefined' || !topFlapRef.current?.animate) {
      setFlippingFrom(null)
      setShown(nextText)
      return
    }

    let cancelled = false
    setFlippingFrom(fromVal)
    setShown(nextText)

    let animTop: Animation | undefined
    let animBot: Animation | undefined
    let timerBot = 0
    let timerEnd = 0

    // Run after the new DOM text commits on the next frame
    const raf = requestAnimationFrame(() => {
      if (cancelled) return
      const ft = topFlapRef.current
      const fb = botFlapRef.current
      if (!ft || !fb) {
        setFlippingFrom(null)
        return
      }
      animTop = ft.animate(
        [{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }],
        { duration: 260, easing: 'ease-in', fill: 'forwards' }
      )
      timerBot = window.setTimeout(() => {
        if (cancelled || !botFlapRef.current) return
        animBot = botFlapRef.current.animate(
          [
            { transform: 'rotateX(90deg)' },
            { transform: 'rotateX(-14deg)', offset: 0.7 },
            { transform: 'rotateX(0deg)' }
          ],
          { duration: 420, easing: 'ease-out', fill: 'forwards' }
        )
        timerEnd = window.setTimeout(() => {
          if (cancelled) return
          animTop?.cancel()
          animBot?.cancel()
          setFlippingFrom(null)
        }, 430)
      }, 260)
    })

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      window.clearTimeout(timerBot)
      window.clearTimeout(timerEnd)
      animTop?.cancel()
      animBot?.cancel()
    }
  }, [nextText])

  const upperStatic = shown
  const lowerStatic = flippingFrom ?? shown
  const upperFlap = flippingFrom ?? shown
  const lowerFlap = shown

  const Tag = onClick ? 'button' : 'div'
  const label = ariaLabel ?? [monthLabel, `${shown}日`, weekdayLabel].filter(Boolean).join(' ')

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`dawn-fd dawn-fd--${size}${onClick ? ' is-interactive' : ''}${className ? ` ${className}` : ''}`}
      onClick={onClick}
      aria-label={label}
    >
      {monthLabel && <span className="dawn-fd-mon">{monthLabel}</span>}
      <div className={`dawn-fd-card${flippingFrom !== null ? ' is-flipping' : ''}`} aria-hidden="true">
        <div className="dawn-fd-face dawn-fd-top">
          <span>{upperStatic}</span>
        </div>
        <div className="dawn-fd-face dawn-fd-bot">
          <span>{lowerStatic}</span>
        </div>
        <div ref={topFlapRef} className="dawn-fd-face dawn-fd-ft">
          <span>{upperFlap}</span>
        </div>
        <div ref={botFlapRef} className="dawn-fd-face dawn-fd-fb">
          <span>{lowerFlap}</span>
        </div>
      </div>
      {weekdayLabel && <span className="dawn-fd-week">{weekdayLabel}</span>}
    </Tag>
  )
}

export default FlipDate
