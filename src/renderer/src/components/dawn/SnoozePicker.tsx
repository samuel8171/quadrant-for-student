/**
 * Adapted from DawnUI (snooze-picker: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/snooze-picker.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bell, Calendar } from 'lucide-react'
import { ShootDays, formatDateKeyUtc, parseDateKeyUtc } from './ShootDays'
import { SettlingLoop, W7Spring, clamp, isReducedMotion } from './springPhysics'

export interface SnoozeZone {
  id: 'today' | 'tomorrow' | 'week' | 'nextWeek'
  label: string
  fromH: number
  toH: number
  fromX: number
  toX: number
  stepMin: number
  curve: number
}

export interface SnoozeSuggestion {
  id: string
  hours: number
  shortLabel: string
  label: string
}

const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

/**
 * Build DawnUI's 4-zone non-linear snooze ruler from a given `now` Date:
 * Today (0..36%, concave curve 0.5, 15m step), Tomorrow (36..60%, 30m step),
 * This week (60..84%, 60m step), Next week (84..100%, 60m step, up to 168h).
 */
export function buildSnoozeZones(now: Date): SnoozeZone[] {
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const hEndToday = Math.max(1, (24 * 60 - nowMin) / 60)
  const hEndTomorrow = hEndToday + 24
  const monBasedDow = (now.getDay() + 6) % 7 // 0=Mon .. 6=Sun
  const daysLeftThisWeek = Math.max(2, 7 - monBasedDow)
  const hEndThisWeek = Math.min(156, Math.max(hEndTomorrow + 12, hEndToday + (daysLeftThisWeek - 1) * 24))
  return [
    { id: 'today', label: '今天', fromH: 0, toH: hEndToday, fromX: 0, toX: 0.36, stepMin: 15, curve: 0.5 },
    { id: 'tomorrow', label: '明天', fromH: hEndToday, toH: hEndTomorrow, fromX: 0.36, toX: 0.6, stepMin: 30, curve: 1 },
    { id: 'week', label: '本周', fromH: hEndTomorrow, toH: hEndThisWeek, fromX: 0.6, toX: 0.84, stepMin: 60, curve: 1 },
    { id: 'nextWeek', label: '下周', fromH: hEndThisWeek, toH: 168, fromX: 0.84, toX: 1, stepMin: 60, curve: 1 }
  ]
}

/** Map hours-from-now [0..168] -> normalized ruler position [0..1]. */
export function snoozeHoursToX(h: number, zones: readonly SnoozeZone[]): number {
  const clamped = clamp(h, 0, 168)
  for (const z of zones) {
    if (clamped <= z.toH) {
      const span = Math.max(1e-6, z.toH - z.fromH)
      return z.fromX + (z.toX - z.fromX) * Math.pow(clamp((clamped - z.fromH) / span, 0, 1), z.curve)
    }
  }
  return 1
}

/** Map normalized ruler position [0..1] -> hours-from-now [0..168]. */
export function snoozeXToHours(x: number, zones: readonly SnoozeZone[]): number {
  const clamped = clamp(x, 0, 1)
  for (const z of zones) {
    if (clamped <= z.toX) {
      const span = Math.max(1e-6, z.toX - z.fromX)
      return z.fromH + (z.toH - z.fromH) * Math.pow(clamp((clamped - z.fromX) / span, 0, 1), 1 / z.curve)
    }
  }
  return 168
}

/** Snap hours-from-now to the active zone's wall-clock step (15m / 30m / 60m). */
export function snapSnoozeHours(h: number, now: Date, zones: readonly SnoozeZone[]): number {
  const clamped = clamp(h, 0, 168)
  const zone = zones.find((z) => clamped <= z.toH) ?? zones[zones.length - 1]
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const absMin = nowMin + clamped * 60
  const snappedAbs = Math.round(absMin / zone.stepMin) * zone.stepMin
  return clamp((snappedAbs - nowMin) / 60, 0, 168)
}

/** Returns true if `now + h` falls inside quiet night hours [22:00, 07:00). */
export function isSnoozeNight(h: number, now: Date): boolean {
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const m = (((nowMin + h * 60) % 1440) + 1440) % 1440
  return m >= 22 * 60 || m < 7 * 60
}

/** Build sensible magnetic suggestions relative to `now`. */
export function buildSnoozeSuggestions(now: Date): SnoozeSuggestion[] {
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const list: SnoozeSuggestion[] = [
    { id: '1h', hours: 1, shortLabel: '1h', label: '1 小时后' }
  ]
  // Tonight 18:00 or 20:00 if still ahead by >= 45m
  const eveningMin = nowMin < 17 * 60 + 15 ? 18 * 60 : nowMin < 19 * 60 + 15 ? 20 * 60 : null
  if (eveningMin !== null) {
    const hh = eveningMin / 60
    list.push({
      id: 'evening',
      hours: (eveningMin - nowMin) / 60,
      shortLabel: `${hh}:00`,
      label: `今晚 ${hh}:00`
    })
  }
  // Tomorrow 09:00
  const tom9 = (24 * 60 + 9 * 60 - nowMin) / 60
  list.push({ id: 'tom9', hours: tom9, shortLabel: '明早 9:00', label: '明天 09:00' })

  // Next Monday 09:00
  const daysToMon = ((8 - now.getDay()) % 7) || 7
  const mon9 = (daysToMon * 24 * 60 + 9 * 60 - nowMin) / 60
  if (mon9 <= 168) {
    list.push({ id: 'nextMon', hours: mon9, shortLabel: '下周一', label: '下周一 09:00' })
  }
  return list
}

/** Compute night [fromX, toX] intervals across the 168h ruler for hatched shading. */
export function buildNightBands(now: Date, zones: readonly SnoozeZone[]): Array<{ leftPct: number; widthPct: number }> {
  const nowH = now.getHours() + now.getMinutes() / 60
  const bands: Array<{ leftPct: number; widthPct: number }> = []
  for (let d = -1; d < 8; d++) {
    const a = d * 24 + 22 - nowH
    const b = a + 9 // 22:00 -> 07:00
    if (b > 0 && a < 168) {
      const xa = snoozeHoursToX(Math.max(0, a), zones)
      const xb = snoozeHoursToX(Math.min(168, b), zones)
      if (xb > xa) {
        bands.push({ leftPct: xa * 100, widthPct: (xb - xa) * 100 })
      }
    }
  }
  return bands
}

export function formatSnoozeReadout(h: number, now: Date): string {
  if (h < 0.125) return '现在'
  const totalMin = Math.round(h * 60)
  if (totalMin < 60) return `${totalMin} 分钟后`
  const target = new Date(now.getTime() + totalMin * 60_000)
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const targetStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime()
  const diffDays = Math.round((targetStart - todayStart) / 86_400_000)
  const hh = String(target.getHours()).padStart(2, '0')
  const mm = String(target.getMinutes()).padStart(2, '0')
  const dayStr =
    diffDays === 0
      ? '今天'
      : diffDays === 1
        ? '明天'
        : diffDays >= 7
          ? `下${WEEKDAY_ZH[target.getDay()]}`
          : WEEKDAY_ZH[target.getDay()]
  return `${dayStr} ${hh}:${mm}`
}

export interface SnoozeSelection {
  iso: string
  dateKey: string
  label: string
  hoursFromNow: number
}

export interface SnoozePickerProps {
  /** Optional subject title shown at top */
  title?: string
  /** Optional fixed reference time (defaults to current wall clock) */
  now?: Date
  /** Called when user releases drag past 15m, taps a preset, or confirms custom date */
  onSnooze: (selection: SnoozeSelection) => void
  /** Optional undo callback shown after selection */
  onUndo?: () => void
  /** Allow switching to custom date picker via ShootDays (default true) */
  allowCustomDate?: boolean
  className?: string
}

export function SnoozePicker({
  title,
  now: nowProp,
  onSnooze,
  onUndo,
  allowCustomDate = true,
  className = ''
}: SnoozePickerProps): JSX.Element {
  const [now] = useState(() => nowProp ?? new Date())
  const zones = useMemo(() => buildSnoozeZones(now), [now])
  const suggestions = useMemo(() => buildSnoozeSuggestions(now), [now])
  const nightBands = useMemo(() => buildNightBands(now, zones), [now, zones])

  const [hours, setHours] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [committed, setCommitted] = useState<SnoozeSelection | null>(null)
  const [showCustomDate, setShowCustomDate] = useState(false)

  const trackRef = useRef<HTMLDivElement>(null)
  const fillRef = useRef<HTMLSpanElement>(null)
  const thumbRef = useRef<HTMLSpanElement>(null)
  const bubbleRef = useRef<HTMLSpanElement>(null)
  const springRef = useRef<W7Spring>(new W7Spring(0, 0.22, 0.82))
  const loopRef = useRef<SettlingLoop | null>(null)
  const hoursRef = useRef(0)

  const trackWidthRef = useRef(0)

  const paintThumb = useCallback((xRatio: number) => {
    const clamped = clamp(xRatio, 0, 1)
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${clamped.toFixed(4)})`
    const w = trackWidthRef.current || trackRef.current?.clientWidth || 0
    if (w > 0) {
      trackWidthRef.current = w
      const thumbPx = clamped * w
      if (thumbRef.current) thumbRef.current.style.translate = `${thumbPx.toFixed(2)}px 0`
      if (bubbleRef.current) {
        const bubblePx = clamp(clamped, 0.14, 0.86) * w
        bubbleRef.current.style.translate = `${bubblePx.toFixed(2)}px 0`
      }
    }
  }, [])

  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const syncWidth = (): void => {
      trackWidthRef.current = el.clientWidth
      paintThumb(springRef.current.v)
    }
    syncWidth()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(syncWidth)
    ro.observe(el)
    return () => ro.disconnect()
  }, [paintThumb, showCustomDate])

  useEffect(() => {
    const driver = new SettlingLoop((dt) => {
      const sp = springRef.current
      sp.step(dt, isReducedMotion())
      paintThumb(sp.v)
      return !sp.rest
    })
    loopRef.current = driver
    paintThumb(0)
    return () => {
      driver.dispose()
      loopRef.current = null
    }
  }, [paintThumb])

  const applyHours = useCallback(
    (rawH: number, magnet = true) => {
      let nextH = clamp(rawH, 0, 168)
      if (magnet) {
        const x = snoozeHoursToX(nextH, zones)
        const hit = suggestions.find((s) => Math.abs(snoozeHoursToX(s.hours, zones) - x) < 0.032)
        nextH = hit ? hit.hours : snapSnoozeHours(nextH, now, zones)
      }
      hoursRef.current = nextH
      setHours(nextH)
      const targetX = snoozeHoursToX(nextH, zones)
      if (isReducedMotion()) {
        springRef.current.jump(targetX)
        paintThumb(targetX)
      } else {
        springRef.current.to(targetX)
        loopRef.current?.wake()
      }
    },
    [zones, suggestions, now, paintThumb]
  )

  const commitHours = useCallback(
    (hVal: number) => {
      if (hVal < 0.25 - 1e-6) {
        applyHours(0, false)
        return
      }
      const targetDate = new Date(now.getTime() + Math.round(hVal * 60) * 60_000)
      const localKey = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`
      const sel: SnoozeSelection = {
        iso: targetDate.toISOString(),
        dateKey: localKey,
        label: formatSnoozeReadout(hVal, now),
        hoursFromNow: hVal
      }
      setCommitted(sel)
      onSnooze(sel)
    },
    [now, applyHours, onSnooze]
  )

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    e.stopPropagation()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Synthetic fallback
    }
    setCommitted(null)
    setDragging(true)
    const rect = e.currentTarget.getBoundingClientRect()
    const xRatio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1)
    applyHours(snoozeXToHours(xRatio, zones), true)
  }

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragging) return
    const rect = e.currentTarget.getBoundingClientRect()
    const xRatio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1)
    applyHours(snoozeXToHours(xRatio, zones), true)
  }

  const handleTrackPointerUp = (): void => {
    if (!dragging) return
    setDragging(false)
    commitHours(hoursRef.current)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const dir = e.key === 'ArrowRight' ? 1 : -1
      const z = zones.find((zz) => hoursRef.current + dir * 0.01 <= zz.toH) ?? zones[zones.length - 1]
      applyHours(snapSnoozeHours(hoursRef.current + (dir * z.stepMin) / 60, now, zones), false)
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const hit =
        e.key === 'ArrowUp'
          ? suggestions.find((s) => s.hours > hoursRef.current + 1e-4)
          : [...suggestions].reverse().find((s) => s.hours < hoursRef.current - 1e-4)
      if (hit) applyHours(hit.hours, false)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      commitHours(hoursRef.current)
    } else if ((e.key === 'z' || e.key === 'Z') && committed) {
      e.preventDefault()
      setCommitted(null)
      onUndo?.()
    }
  }

  const readout = formatSnoozeReadout(hours, now)
  const night = hours > 0 && isSnoozeNight(hours, now)
  const activeZoneIdx = hours > 0 ? zones.findIndex((z) => hours <= z.toH) : -1
  const activeSugId = suggestions.find((s) => Math.abs(s.hours - hours) < 0.02)?.id ?? null

  return (
    <div className={`dawn-sn${className ? ` ${className}` : ''}`}>
      <div className="dawn-sn-head">
        <div className="dawn-sn-title-wrap">
          <Bell size={14} aria-hidden="true" />
          <strong>{title ?? '稍后提醒 / 推迟'}</strong>
        </div>
        {allowCustomDate && (
          <button
            type="button"
            className={`dawn-sn-custom-btn${showCustomDate ? ' is-active' : ''}`}
            onClick={() => setShowCustomDate((v) => !v)}
          >
            <Calendar size={12} aria-hidden="true" />
            <span>{showCustomDate ? '返回标尺' : '自选日期'}</span>
          </button>
        )}
      </div>

      {committed && (
        <div className="dawn-sn-done" role="status">
          <span>
            已推迟至 <b>{committed.label}</b>
          </span>
          {onUndo && (
            <button
              type="button"
              className="dawn-sn-undo"
              onClick={() => {
                setCommitted(null)
                onUndo()
              }}
            >
              撤销
            </button>
          )}
        </div>
      )}

      {showCustomDate ? (
        <div className="dawn-sn-calendar">
          <ShootDays
            compact
            minDate={formatDateKeyUtc(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))}
            onChange={(dateKey) => {
              const ts = parseDateKeyUtc(dateKey)
              if (ts === null) return
              const d = new Date(ts)
              const target = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 9, 0, 0)
              const diffH = Math.max(0.25, (target.getTime() - now.getTime()) / 3_600_000)
              const sel: SnoozeSelection = {
                iso: target.toISOString(),
                dateKey,
                label: `${dateKey} 09:00`,
                hoursFromNow: diffH
              }
              setCommitted(sel)
              setShowCustomDate(false)
              onSnooze(sel)
            }}
          />
        </div>
      ) : (
        <>
          <div className="dawn-sn-ruler-stage">
            <span
              ref={bubbleRef}
              className={`dawn-sn-bubble${dragging || (hours > 0 && !committed) ? ' is-on' : ''}${night ? ' is-night' : ''}`}
              aria-hidden="true"
            >
              <span>{readout}</span>
              {night && <em> · 夜间</em>}
            </span>
            {!dragging && hours === 0 && (
              <span className="dawn-sn-hint">向右拖动铃铛推迟，或点下方快捷时间</span>
            )}

            <div
              ref={trackRef}
              className="dawn-sn-track-hit"
              role="slider"
              tabIndex={0}
              aria-label="推迟时间标尺"
              aria-valuemin={0}
              aria-valuemax={168}
              aria-valuenow={Math.round(hours)}
              aria-valuetext={readout}
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              onPointerCancel={handleTrackPointerUp}
              onKeyDown={handleKeyDown}
            >
              <div className="dawn-sn-track">
                <span ref={fillRef} className="dawn-sn-fill" />
                {nightBands.map((b, i) => (
                  <i
                    key={i}
                    className="dawn-sn-night"
                    style={{ left: `${b.leftPct.toFixed(2)}%`, width: `${b.widthPct.toFixed(2)}%` }}
                    title="夜间时段（22:00–07:00）"
                  />
                ))}
              </div>
              {zones.slice(1).map((z) => (
                <i
                  key={z.id}
                  className="dawn-sn-sep"
                  style={{ left: `${(z.fromX * 100).toFixed(2)}%` }}
                  aria-hidden="true"
                />
              ))}
              <span
                ref={thumbRef}
                className={`dawn-sn-thumb${dragging ? ' is-drag' : ''}`}
                aria-hidden="true"
              >
                <Bell size={10} strokeWidth={2.5} />
              </span>
            </div>

            <div className="dawn-sn-zones" aria-hidden="true">
              {zones.map((z, i) => (
                <span
                  key={z.id}
                  className={`dawn-sn-zone-lbl${i === activeZoneIdx ? ' is-on' : ''}`}
                  style={{ left: `${(((z.fromX + z.toX) / 2) * 100).toFixed(1)}%` }}
                >
                  {z.label}
                </span>
              ))}
            </div>
          </div>

          <div className="dawn-sn-presets">
            {suggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`dawn-sn-preset${activeSugId === s.id ? ' is-active' : ''}`}
                onClick={() => {
                  applyHours(s.hours, false)
                  commitHours(s.hours)
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default SnoozePicker
