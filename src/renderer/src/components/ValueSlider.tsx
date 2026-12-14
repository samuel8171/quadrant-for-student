import * as Slider from '@radix-ui/react-slider'
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform, useVelocity } from 'motion/react'
import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import '../styles/value-slider.css'

interface Props {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  onCommit?: (value: number) => void
  format?: (value: number) => string
  color?: string
  variant?: 'default' | 'metric'
  disabled?: boolean
}

// Travel is nearly critically damped. Only the grip has a little rebound.
const travel = { stiffness: 3000, damping: 60, mass: .3, restDelta: .005, restSpeed: .08 }
const grip = { stiffness: 420, damping: 26, mass: .55 }

const tipPosition = (p: number): string => `clamp(28px, ${p}%, 100% - 28px)`

const SliderVisual = memo(function SliderVisual({ percent, text, pressed, hover, reduced }: {
  percent: number; text: string; pressed: boolean; hover: boolean; reduced: boolean
}) {
  const target = useMotionValue(percent)
  const position = useSpring(target, travel)
  const speed = useVelocity(position)
  const stretch = useSpring(useTransform(speed, v => Math.min(Math.abs(v) / 600, 1)), travel)
  const pressure = useSpring(0, grip)
  const x = useTransform(position, p => `${Math.max(0, Math.min(100, p))}%`)
  const tip = useTransform(position, tipPosition)
  const scaleX = useTransform(() => 1 + pressure.get() * (.4 + stretch.get() * .09))
  const scaleY = useTransform(() => 1 + pressure.get() * (.16 - stretch.get() * .05))

  useLayoutEffect(() => {
    target.set(percent)
    if (reduced) position.jump(percent)
  }, [percent, reduced, target, position])
  useLayoutEffect(() => {
    if (reduced) pressure.jump(0)
    else pressure.set(pressed ? 1 : hover ? .2 : 0)
  }, [pressed, hover, reduced, pressure])

  // Translate a rail-width sibling. Radix owns the real thumb and its 44px hit box.
  return <>
    <span aria-hidden="true" className="value-window">
      <motion.span className="value-visual" style={{ x: reduced ? `${percent}%` : x }}>
        <motion.span className="value-knob" style={reduced ? undefined : { scaleX, scaleY }} />
      </motion.span>
    </span>
    <motion.span aria-hidden="true" className="value-tip" style={{ left: reduced ? tipPosition(percent) : tip }}
      initial={false} animate={{ opacity: pressed ? 1 : 0, y: pressed || reduced ? 0 : 3 }}
      transition={{ duration: reduced ? 0 : .1 }}>{text}</motion.span>
  </>
})

export default function ValueSlider({
  label, value, min, max, step, onChange, onCommit, color = 'var(--accent)',
  format = String, variant = 'default', disabled = false
}: Props): JSX.Element {
  const reduced = useReducedMotion()
  const start = useRef<number | null>(null)
  const [pressed, setPressed] = useState(false)
  const [hover, setHover] = useState(false)
  const text = format(value)
  const percent = 100 * (value - min) / (max - min)
  function cancel(event: React.PointerEvent): void {
    if (!event.isPrimary) return
    if (start.current !== null) onChange(start.current)
    start.current = null
    setPressed(false)
  }

  return <Slider.Root className={`value-slider value-slider--${variant}`}
    style={{ '--slider-color': color, '--slider-position': `${percent}%` } as CSSProperties} disabled={disabled}
    min={min} max={max} step={step} value={[value]}
    onValueChange={([next]) => {
      onChange(next)
      // Radix emits keyboard commits before the controlled change. Keep callbacks in preview → commit order.
      if (start.current === null) onCommit?.(next)
    }}
    onPointerDown={event => {
      if (disabled || event.button !== 0 || !event.isPrimary) { event.preventDefault(); return }
      start.current = value
      setPressed(true)
    }}
    onPointerUp={event => {
      if (!event.isPrimary) return
      if (start.current !== null && value !== start.current) onCommit?.(value)
      start.current = null
      setPressed(false)
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel}>
    <Slider.Track className="value-rail"><Slider.Range className="value-fill" /></Slider.Track>
    <Slider.Thumb className="value-thumb" aria-label={label} aria-valuetext={text} aria-disabled={disabled}
      onPointerEnter={event => setHover(event.pointerType !== 'touch')} onPointerLeave={() => setHover(false)} />
    <SliderVisual percent={percent} text={text} pressed={pressed} hover={hover} reduced={!!reduced || disabled} />
  </Slider.Root>
}
