/**
 * Adapted from DawnUI (wheel-picker: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/wheel-picker.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Clock } from 'lucide-react'
import { GLASS_MODAL_SPRING } from '../../lib/motion'
import { useEffectiveMotionMode } from '../../lib/motionSettings'
import {
  DimSpring,
  SettlingLoop,
  VelocityTrack,
  clamp,
  isReducedMotion,
  projectVelocity
} from './springPhysics'

export interface WheelColumnOption {
  value: string | number
  label: string
}

export interface WheelColumnConfig {
  id: string
  options: readonly WheelColumnOption[]
  value: string | number
  loop?: boolean
  ariaLabel?: string
  width?: number
}

const POOL_SIZE = 11
const SLOT_DEG = 19

/** Compute exact 3D cylinder radius so adjacent items sit tangent on the drum. */
export function wheelCylinderRadius(itemHeight: number, degPerSlot = SLOT_DEG): number {
  return itemHeight / 2 / Math.tan(((degPerSlot / 2) * Math.PI) / 180)
}

/** Wrap arbitrary integer index cleanly into [0, length - 1]. */
export function wrapIndex(index: number, length: number): number {
  if (length <= 0) return 0
  return ((index % length) + length) % length
}

export interface WheelPickerProps {
  columns: readonly WheelColumnConfig[]
  onChange: (columnId: string, value: string | number, index: number) => void
  /** Separator string rendered between columns (e.g. ':') */
  separator?: string
  /** Height of each item slot in px (default 34) */
  itemHeight?: number
  /** Total visible drum height in px (default 178) */
  height?: number
  className?: string
  ariaLabel?: string
}

interface WheelColumnInternalProps {
  col: WheelColumnConfig
  itemHeight: number
  height: number
  onCommit: (value: string | number, index: number) => void
}

function WheelColumn({ col, itemHeight, height, onCommit }: WheelColumnInternalProps): JSX.Element {
  const cy = height / 2
  const radius = wheelCylinderRadius(itemHeight, SLOT_DEG)
  const count = col.options.length
  const loop = col.loop ?? count >= 6

  const selectedIndex = Math.max(
    0,
    col.options.findIndex((o) => o.value === col.value)
  )

  const slotRefs = useRef<Array<HTMLSpanElement | null>>([])
  const springRef = useRef<DimSpring>(new DimSpring(selectedIndex, 150, 20))
  const trackRef = useRef<VelocityTrack>(new VelocityTrack())
  const grabRef = useRef<{ pointerId: number; y0: number; p0: number; moved: boolean } | null>(null)
  const lastCommittedRef = useRef<number>(selectedIndex)
  const colRef = useRef(col)
  colRef.current = col
  const onCommitRef = useRef(onCommit)
  onCommitRef.current = onCommit

  const paintSlots = useCallback(
    (pos: number) => {
      const opts = colRef.current.options
      const n = opts.length
      if (n === 0) return
      const base = Math.floor(pos) - Math.floor(POOL_SIZE / 2)
      for (let k = 0; k < POOL_SIZE; k++) {
        const el = slotRefs.current[k]
        if (!el) continue
        const virtIdx = base + k
        const d = virtIdx - pos
        const deg = d * SLOT_DEG
        if (Math.abs(deg) > 88 || (!loop && (virtIdx < 0 || virtIdx >= n))) {
          el.style.visibility = 'hidden'
          continue
        }
        el.style.visibility = 'visible'
        const actualIdx = loop ? wrapIndex(virtIdx, n) : virtIdx
        const label = opts[actualIdx]?.label ?? ''
        if (el.textContent !== label) el.textContent = label
        el.style.transform = `translateZ(${(-radius).toFixed(2)}px) rotateX(${(-deg).toFixed(2)}deg) translateZ(${radius.toFixed(2)}px)`
        const near = clamp(1 - Math.abs(d) * 1.35, 0, 1)
        const opacity = clamp(Math.cos((deg * Math.PI) / 180) * 1.25 - 0.15, 0, 1)
        el.style.opacity = opacity.toFixed(3)
        el.dataset.active = near > 0.65 ? 'true' : 'false'
      }
    },
    [loop, radius]
  )

  const settleTarget = useCallback(
    (rawTarget: number) => {
      const opts = colRef.current.options
      const n = opts.length
      if (n === 0) return
      const clampedTarget = loop ? Math.round(rawTarget) : clamp(Math.round(rawTarget), 0, n - 1)
      springRef.current.set(clampedTarget)
      const actualIdx = loop ? wrapIndex(clampedTarget, n) : clampedTarget
      if (actualIdx !== lastCommittedRef.current) {
        lastCommittedRef.current = actualIdx
        onCommitRef.current(opts[actualIdx].value, actualIdx)
      }
    },
    [loop]
  )

  const loopDriverRef = useRef<SettlingLoop | null>(null)
  useEffect(() => {
    const driver = new SettlingLoop((dt) => {
      const sp = springRef.current
      if (!grabRef.current) {
        sp.step(dt, isReducedMotion())
      }
      paintSlots(sp.x)
      return Boolean(grabRef.current) || !sp.rest
    })
    loopDriverRef.current = driver
    paintSlots(springRef.current.x)
    return () => {
      driver.dispose()
      loopDriverRef.current = null
    }
  }, [paintSlots])

  // Sync external controlled value
  useEffect(() => {
    if (grabRef.current) return
    const n = col.options.length
    if (n === 0) return
    lastCommittedRef.current = selectedIndex
    const curWrapped = loop ? wrapIndex(Math.round(springRef.current.to), n) : Math.round(springRef.current.to)
    if (curWrapped !== selectedIndex) {
      // Shortest circular distance when looping
      let delta = selectedIndex - curWrapped
      if (loop && Math.abs(delta) > n / 2) {
        delta -= Math.sign(delta) * n
      }
      const nextTo = loop ? Math.round(springRef.current.to) + delta : selectedIndex
      if (isReducedMotion()) {
        springRef.current.snap(nextTo)
        paintSlots(nextTo)
      } else {
        springRef.current.set(nextTo)
        loopDriverRef.current?.wake()
      }
    } else {
      paintSlots(springRef.current.x)
    }
  }, [selectedIndex, col.options, loop, paintSlots])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    e.stopPropagation()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Synthetic event fallback
    }
    const sp = springRef.current
    grabRef.current = { pointerId: e.pointerId, y0: e.clientY, p0: sp.x, moved: false }
    trackRef.current.reset()
    trackRef.current.push(0, e.clientY, performance.now() / 1000)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const g = grabRef.current
    if (!g || g.pointerId !== e.pointerId) return
    const dy = e.clientY - g.y0
    if (Math.abs(dy) > 3) g.moved = true
    const rawPos = g.p0 - dy / itemHeight
    const pos = loop ? rawPos : clamp(rawPos, -0.6, Math.max(0, count - 1) + 0.6)
    springRef.current.snap(pos)
    paintSlots(pos)
    trackRef.current.push(0, e.clientY, performance.now() / 1000)
  }

  const finishGrab = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const g = grabRef.current
    if (!g || g.pointerId !== e.pointerId) return
    grabRef.current = null
    const sp = springRef.current
    if (cancelled) {
      settleTarget(Math.round(sp.x))
      loopDriverRef.current?.wake()
      return
    }
    if (!g.moved) {
      // Tap on an off-center slot rolls it cleanly into the selection band
      const rect = e.currentTarget.getBoundingClientRect()
      const localY = e.clientY - rect.top
      const offsetSlots = Math.round((localY - cy) / itemHeight)
      settleTarget(Math.round(sp.x) + offsetSlots)
    } else {
      const velItems = -trackRef.current.vel().y / itemHeight
      sp.v = velItems
      settleTarget(Math.round(sp.x + projectVelocity(velItems) * 1.3))
    }
    loopDriverRef.current?.wake()
  }

  const onWheel = (e: React.WheelEvent<HTMLDivElement>): void => {
    e.preventDefault()
    e.stopPropagation()
    const step = Math.sign(e.deltaY)
    if (!step) return
    settleTarget(Math.round(springRef.current.to) + step)
    loopDriverRef.current?.wake()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    let delta = 0
    if (e.key === 'ArrowUp') delta = -1
    else if (e.key === 'ArrowDown') delta = 1
    else if (e.key === 'PageUp') delta = -5
    else if (e.key === 'PageDown') delta = 5
    else return
    e.preventDefault()
    e.stopPropagation()
    settleTarget(Math.round(springRef.current.to) + delta)
    loopDriverRef.current?.wake()
  }

  const currentOpt = col.options[selectedIndex]

  return (
    <div
      className="dawn-wp-col"
      style={{ width: col.width ?? 68, height }}
      role="spinbutton"
      tabIndex={0}
      aria-label={col.ariaLabel ?? col.id}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, count - 1)}
      aria-valuenow={selectedIndex}
      aria-valuetext={currentOpt?.label ?? ''}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finishGrab(e, false)}
      onPointerCancel={(e) => finishGrab(e, true)}
      onWheel={onWheel}
      onKeyDown={onKeyDown}
    >
      {Array.from({ length: POOL_SIZE }, (_, k) => (
        <span
          key={k}
          ref={(el) => {
            slotRefs.current[k] = el
          }}
          className="dawn-wp-item"
          style={{ top: cy - itemHeight / 2, height: itemHeight, lineHeight: `${itemHeight}px` }}
          aria-hidden="true"
        />
      ))}
    </div>
  )
}

export function WheelPicker({
  columns,
  onChange,
  separator,
  itemHeight = 34,
  height = 178,
  className = '',
  ariaLabel = '滚轮选择器'
}: WheelPickerProps): JSX.Element {
  const cy = height / 2
  return (
    <div
      className={`dawn-wp${className ? ` ${className}` : ''}`}
      style={{ height, perspective: `${Math.round(height * 2.2)}px`, perspectiveOrigin: `50% ${cy}px` }}
      role="group"
      aria-label={ariaLabel}
    >
      <span
        className="dawn-wp-band"
        style={{ top: cy - itemHeight / 2 - 2, height: itemHeight + 4 }}
        aria-hidden="true"
      />
      <div className="dawn-wp-cols">
        {columns.map((col, idx) => (
          <div key={col.id} className="dawn-wp-col-wrap">
            {idx > 0 && separator && (
              <span
                className="dawn-wp-sep"
                style={{ top: cy - itemHeight / 2, height: itemHeight, lineHeight: `${itemHeight}px` }}
                aria-hidden="true"
              >
                {separator}
              </span>
            )}
            <WheelColumn
              col={col}
              itemHeight={itemHeight}
              height={height}
              onCommit={(val, i) => onChange(col.id, val, i)}
            />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Parse 'HH:MM' (supporting '24:00') into total minutes. */
export function parseTimeToMin(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h < 0 || h > 24 || min < 0 || min > 59) return null
  if (h === 24 && min !== 0) return null
  return h * 60 + min
}

export function formatMinToTime(totalMin: number): string {
  const clamped = clamp(Math.round(totalMin), 0, 24 * 60)
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export interface TimeWheelPickerProps {
  /** 'HH:MM' formatted string (supports '24:00' when `endHour24` is true) */
  value: string
  onChange: (nextTime: string) => void
  /** Minimum selectable time 'HH:MM' (default '00:00') */
  minTime?: string
  /** Maximum selectable time 'HH:MM' (default '23:55' or '24:00' when endHour24) */
  maxTime?: string
  /** Minute increment step (default 5) */
  stepMin?: number
  /** Allow selecting 24:00 (locks minute wheel to '00' when hour === 24) */
  endHour24?: boolean
  /** Optional discrete options override (e.g. NIGHT_END_OPTIONS) */
  discreteOptions?: readonly WheelColumnOption[]
  disabled?: boolean
  placeholder?: string
  name?: string
  id?: string
  triggerClassName?: string
  ariaLabel?: string
  /** Inline mode renders the wheel directly without dropdown trigger */
  inline?: boolean
}

/**
 * Global expanded-menu time picker powered by DawnUI `wheel-picker`.
 * Renders an inline trigger button that opens a portaled dual-wheel curved 3D menu.
 */
export function TimeWheelPicker({
  value,
  onChange,
  minTime = '00:00',
  maxTime,
  stepMin = 5,
  endHour24 = false,
  discreteOptions,
  disabled = false,
  placeholder = '选择时间',
  name,
  id,
  triggerClassName = '',
  ariaLabel = '选择时间',
  inline = false
}: TimeWheelPickerProps): JSX.Element {
  const [open, setOpen] = useState(false)
  const motionMode = useEffectiveMotionMode()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; openAbove: boolean }>({
    top: 0,
    left: 0,
    openAbove: false
  })
  const popoverId = useId()

  const minTotal = parseTimeToMin(minTime) ?? 0
  const maxTotal = parseTimeToMin(maxTime ?? (endHour24 ? '24:00' : '23:55')) ?? (endHour24 ? 1440 : 1435)
  const minH = Math.floor(minTotal / 60)
  const maxH = Math.min(endHour24 ? 24 : 23, Math.floor(maxTotal / 60))

  const curTotal = clamp(parseTimeToMin(value) ?? minTotal, minTotal, maxTotal)
  const curH = Math.floor(curTotal / 60)
  const curM = curH === 24 ? 0 : Math.round((curTotal % 60) / stepMin) * stepMin % 60

  const hourOptions = useMemo<WheelColumnOption[]>(() => {
    const out: WheelColumnOption[] = []
    for (let h = minH; h <= maxH; h++) {
      out.push({ value: h, label: String(h).padStart(2, '0') })
    }
    return out
  }, [minH, maxH])

  const minuteOptions = useMemo<WheelColumnOption[]>(() => {
    if (curH === 24) return [{ value: 0, label: '00' }]
    const out: WheelColumnOption[] = []
    for (let m = 0; m < 60; m += stepMin) {
      const total = curH * 60 + m
      if (total >= minTotal && total <= maxTotal) {
        out.push({ value: m, label: String(m).padStart(2, '0') })
      }
    }
    return out.length ? out : [{ value: 0, label: '00' }]
  }, [curH, stepMin, minTotal, maxTotal])

  const columns = useMemo<WheelColumnConfig[]>(() => {
    if (discreteOptions) {
      return [
        {
          id: 'discrete',
          options: discreteOptions,
          value,
          loop: false,
          width: 128,
          ariaLabel
        }
      ]
    }
    return [
      {
        id: 'hour',
        options: hourOptions,
        value: curH,
        loop: hourOptions.length >= 12 && !endHour24 && minH === 0 && maxH === 23,
        width: 66,
        ariaLabel: '小时'
      },
      {
        id: 'minute',
        options: minuteOptions,
        value: minuteOptions.some((o) => o.value === curM) ? curM : (minuteOptions[0]?.value ?? 0),
        loop: minuteOptions.length >= 6 && curH !== 24,
        width: 66,
        ariaLabel: '分钟'
      }
    ]
  }, [discreteOptions, value, ariaLabel, hourOptions, curH, endHour24, minH, maxH, minuteOptions, curM])

  const handleWheelChange = useCallback(
    (colId: string, val: string | number) => {
      if (colId === 'discrete') {
        onChange(String(val))
        return
      }
      if (colId === 'hour') {
        const nextH = Number(val)
        const nextM = nextH === 24 ? 0 : curM
        const clamped = clamp(nextH * 60 + nextM, minTotal, maxTotal)
        onChange(formatMinToTime(clamped))
      } else if (colId === 'minute') {
        const nextM = Number(val)
        const clamped = clamp(curH * 60 + nextM, minTotal, maxTotal)
        onChange(formatMinToTime(clamped))
      }
    },
    [curH, curM, minTotal, maxTotal, onChange]
  )

  const computePos = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const popW = discreteOptions ? 168 : 196
    const popH = 228
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8))
    const spaceBelow = window.innerHeight - rect.bottom - 10
    const openAbove = !(spaceBelow >= popH || spaceBelow >= rect.top)
    const top = openAbove
      ? Math.max(8, rect.top - popH - 6)
      : Math.min(rect.bottom + 6, window.innerHeight - popH - 8)
    setPos({ top, left, openAbove })
  }, [discreteOptions])

  useEffect(() => {
    if (!open || inline) return
    computePos()
    const onOutside = (e: PointerEvent): void => {
      const t = e.target as Node | null
      if (!t) return
      if (triggerRef.current?.contains(t) || popRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    window.addEventListener('pointerdown', onOutside, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', computePos)
    window.addEventListener('scroll', computePos, true)
    return () => {
      window.removeEventListener('pointerdown', onOutside, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', computePos)
      window.removeEventListener('scroll', computePos, true)
    }
  }, [open, inline, computePos])

  const displayLabel = discreteOptions
    ? (discreteOptions.find((o) => String(o.value) === String(value))?.label ?? value)
    : value

  if (inline) {
    return (
      <div className="dawn-wp-inline">
        {name && <input type="hidden" name={name} value={value} />}
        <WheelPicker
          columns={columns}
          separator={discreteOptions ? undefined : ':'}
          onChange={handleWheelChange}
          ariaLabel={ariaLabel}
        />
      </div>
    )
  }

  return (
    <span className="dawn-wp-picker-wrap">
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        className={`dawn-wp-trigger${!displayLabel ? ' is-placeholder' : ''}${open ? ' is-open' : ''}${triggerClassName ? ` ${triggerClassName}` : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
      >
        <Clock size={14} className="dawn-wp-trigger-icon" aria-hidden="true" />
        <span className="dawn-wp-trigger-text">{displayLabel || placeholder}</span>
      </button>
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                key="dawn-wp-pop"
                ref={popRef}
                id={popoverId}
                className="dawn-wp-popover"
                style={{
                  top: pos.top,
                  left: pos.left,
                  transformOrigin: pos.openAbove ? 'bottom left' : 'top left'
                }}
                initial={
                  motionMode === 'os-reduced'
                    ? false
                    : motionMode === 'reduced'
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.9, y: pos.openAbove ? 6 : -6 }
                }
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={
                  motionMode === 'os-reduced'
                    ? { opacity: 0, transition: { duration: 0 } }
                    : motionMode === 'reduced'
                      ? { opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } }
                      : { opacity: 0, scale: 0.92, y: pos.openAbove ? 4 : -4, transition: { duration: 0.13, ease: 'easeIn' } }
                }
                transition={
                  motionMode === 'os-reduced'
                    ? { duration: 0 }
                    : motionMode === 'reduced'
                      ? { duration: 0.15, ease: 'easeOut' }
                      : GLASS_MODAL_SPRING
                }
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="dawn-wp-popover-head">
                  <span>{ariaLabel}</span>
                  <button type="button" className="dawn-wp-done" onClick={() => setOpen(false)}>
                    完成
                  </button>
                </div>
                <WheelPicker
                  columns={columns}
                  separator={discreteOptions ? undefined : ':'}
                  onChange={handleWheelChange}
                  ariaLabel={ariaLabel}
                />
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </span>
  )
}

export default WheelPicker
