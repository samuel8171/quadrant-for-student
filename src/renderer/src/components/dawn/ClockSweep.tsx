/**
 * Adapted from DawnUI (clock-sweep: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/clock-sweep.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useEffect, useRef } from 'react'
import { isReducedMotion } from './springPhysics'

export interface ClockSweepProps {
  /** Dial diameter in CSS px (default 96) */
  size?: number
  /** Pause animation when off-screen or inactive tab */
  paused?: boolean
  /** Optional external date override (for static previews/tests) */
  date?: Date
  /** Smooth sweeping second hand (default true) vs 1Hz crisp tick */
  smoothSeconds?: boolean
  className?: string
  ariaLabel?: string
}

export function computeClockAngles(d: Date, smoothSeconds: boolean): {
  hourDeg: number
  minDeg: number
  secDeg: number
} {
  const ms = smoothSeconds ? d.getMilliseconds() / 1000 : 0
  const sec = d.getSeconds() + ms
  const min = d.getMinutes() + sec / 60
  const hour = (d.getHours() % 12) + min / 60
  return {
    hourDeg: hour * 30,
    minDeg: min * 6,
    secDeg: sec * 6
  }
}

const TICKS = Array.from({ length: 12 }, (_, i) => ({
  angle: i * 30,
  cardinal: i % 3 === 0
}))

export function ClockSweep({
  size = 96,
  paused = false,
  date,
  smoothSeconds = true,
  className = '',
  ariaLabel = '模拟时钟'
}: ClockSweepProps): JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null)
  const hourRef = useRef<HTMLSpanElement>(null)
  const minRef = useRef<HTMLSpanElement>(null)
  const secRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let lastWholeSec = -1
    const paint = (d: Date, smooth: boolean, forceAll = false): void => {
      const { hourDeg, minDeg, secDeg } = computeClockAngles(d, smooth)
      const wholeSec = d.getSeconds() + d.getMinutes() * 60 + d.getHours() * 3600
      if (forceAll || wholeSec !== lastWholeSec) {
        lastWholeSec = wholeSec
        if (hourRef.current) hourRef.current.style.transform = `rotate(${hourDeg.toFixed(2)}deg)`
        if (minRef.current) minRef.current.style.transform = `rotate(${minDeg.toFixed(2)}deg)`
      }
      if (secRef.current) secRef.current.style.transform = `rotate(${secDeg.toFixed(2)}deg)`
    }

    if (date) {
      paint(date, smoothSeconds, true)
      return
    }

    const reduced = isReducedMotion()
    paint(new Date(), smoothSeconds && !reduced, true)
    if (paused) return

    let inView = true
    let rafId = 0
    let intervalId = 0
    let lastFrameMs = 0
    const MIN_FRAME_MS = 40 // ~25fps smooth sweep: crisp motion with low active CPU

    const stopAll = (): void => {
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
      if (intervalId) {
        window.clearInterval(intervalId)
        intervalId = 0
      }
    }

    const frame = (nowMs: number): void => {
      rafId = 0
      if (document.hidden || !inView) return
      if (nowMs - lastFrameMs >= MIN_FRAME_MS) {
        lastFrameMs = nowMs
        paint(new Date(), true)
      }
      rafId = requestAnimationFrame(frame)
    }

    const startIfActive = (): void => {
      if (document.hidden || !inView) {
        stopAll()
        return
      }
      if (reduced || !smoothSeconds) {
        if (!intervalId) {
          paint(new Date(), false, true)
          intervalId = window.setInterval(() => {
            if (!document.hidden && inView) paint(new Date(), false)
          }, 1000)
        }
      } else if (!rafId) {
        lastFrameMs = 0
        paint(new Date(), true, true)
        rafId = requestAnimationFrame(frame)
      }
    }

    const onVis = (): void => {
      if (document.hidden) stopAll()
      else startIfActive()
    }
    document.addEventListener('visibilitychange', onVis)

    let io: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined' && rootRef.current) {
      io = new IntersectionObserver(
        (entries) => {
          inView = entries.some((entry) => entry.isIntersecting)
          if (!inView) stopAll()
          else startIfActive()
        },
        { threshold: 0.01 }
      )
      io.observe(rootRef.current)
    }

    startIfActive()

    return () => {
      document.removeEventListener('visibilitychange', onVis)
      io?.disconnect()
      stopAll()
    }
  }, [paused, date, smoothSeconds])

  return (
    <div
      ref={rootRef}
      className={`dawn-clk${className ? ` ${className}` : ''}`}
      style={{ '--dawn-clk-size': `${size}px` } as React.CSSProperties}
      role="img"
      aria-label={ariaLabel}
    >
      {TICKS.map((t) => (
        <i
          key={t.angle}
          className={`dawn-clk-tick${t.cardinal ? ' is-cardinal' : ''}`}
          style={{ '--a': `${t.angle}deg` } as React.CSSProperties}
          aria-hidden="true"
        />
      ))}
      <span ref={hourRef} className="dawn-clk-hand dawn-clk-h" aria-hidden="true" />
      <span ref={minRef} className="dawn-clk-hand dawn-clk-m" aria-hidden="true" />
      <span ref={secRef} className="dawn-clk-hand dawn-clk-s" aria-hidden="true" />
      <span className="dawn-clk-pin" aria-hidden="true" />
    </div>
  )
}

export default ClockSweep
