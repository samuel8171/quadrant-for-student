import { motion, useIsPresent } from 'motion/react'
import { useState, type HTMLAttributes } from 'react'
import { GLASS_MODAL_SPRING } from '../../lib/motion'
import { useEffectiveMotionMode } from '../../lib/motionSettings'

const FULLSCREEN_CLIP = 'inset(0px 0px 0px 0px round 0px)'

export interface FullscreenOrigin {
  trigger: HTMLElement
  bounds: DOMRect
  radius: string
}

export function fullscreenOrigin(trigger: HTMLElement): FullscreenOrigin {
  return { trigger, bounds: trigger.getBoundingClientRect(), radius: getComputedStyle(trigger).borderTopLeftRadius }
}

function originClip(origin?: FullscreenOrigin): string {
  const bounds = origin?.trigger.isConnected ? origin.trigger.getBoundingClientRect() : origin?.bounds
  const width = window.innerWidth
  const height = window.innerHeight
  const centerX = bounds ? Math.min(Math.max(bounds.left + bounds.width / 2, 0), width) : width / 2
  const centerY = bounds ? Math.min(Math.max(bounds.top + bounds.height / 2, 0), height) : height / 2
  const halfWidth = (bounds?.width || 40) / 2
  const halfHeight = (bounds?.height || 40) / 2
  const left = Math.max(0, centerX - halfWidth)
  const right = Math.max(0, width - centerX - halfWidth)
  const top = Math.max(0, centerY - halfHeight)
  const bottom = Math.max(0, height - centerY - halfHeight)
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${origin?.radius || '12px'})`
}

/** Full-screen surfaces keep their content at its normal size during the morph (or fade in reduced mode). */
export default function FullscreenMorph({ origin, children, className, ...props }: HTMLAttributes<HTMLDivElement> & {
  origin?: FullscreenOrigin
}): JSX.Element {
  const isPresent = useIsPresent()
  const motionMode = useEffectiveMotionMode()
  const isFull = motionMode === 'full'
  const isOsReduced = motionMode === 'os-reduced'
  const [start] = useState(() => originClip(origin))

  if (!isFull) {
    const fadeDur = isOsReduced ? 0 : 0.16
    const exitDur = isOsReduced ? 0 : 0.12
    return <div {...props} className={className} ref={(element) => { if (element) element.inert = !isPresent }}
      style={{ ...props.style, pointerEvents: isPresent ? props.style?.pointerEvents : 'none' }}>
      <motion.div className="fullscreen-morph-surface" aria-hidden="true"
        initial={isOsReduced ? false : { opacity: 0 }} animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: exitDur, ease: 'easeIn' } }}
        transition={{ duration: fadeDur, ease: 'easeOut' }} />
      <motion.div className="fullscreen-morph-content"
        initial={isOsReduced ? false : { opacity: 0 }} animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: exitDur, ease: 'easeIn' } }}
        transition={{ duration: fadeDur, ease: 'easeOut' }}>
        {children}
      </motion.div>
    </div>
  }

  return <div {...props} className={className} ref={(element) => { if (element) element.inert = !isPresent }}
    style={{ ...props.style, pointerEvents: isPresent ? props.style?.pointerEvents : 'none' }}>
    <motion.div className="fullscreen-morph-surface" aria-hidden="true"
      initial={{ clipPath: start }} animate={{ clipPath: FULLSCREEN_CLIP }}
      exit={{
        clipPath: originClip(origin),
        transition: { ...GLASS_MODAL_SPRING, delay: 0.035, restDelta: 0.8, restSpeed: 12 }
      }}
      transition={{ ...GLASS_MODAL_SPRING, restDelta: 0.8, restSpeed: 12 }} />
    <motion.div className="fullscreen-morph-content"
      initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.18, duration: 0.12 } }}
      exit={{ opacity: 0, transition: { duration: 0.07 } }}>
      {children}
    </motion.div>
  </div>
}
