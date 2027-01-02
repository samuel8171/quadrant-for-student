/**
 * Adapted from DawnUI (fullscreen: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/fullscreen.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import type { CSSProperties, ReactNode } from 'react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { GLASS_MODAL_SPRING } from '../../lib/motion'
import { useEffectiveMotionMode } from '../../lib/motionSettings'
import { readGlassTrigger, releaseGlassTrigger, type GlassTrigger } from '../glass/glassTrigger'

interface FullscreenMorphDelta {
  x: number
  y: number
  scaleX: number
  scaleY: number
  radius: number
}

function readDesktopTitlebarHeight(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--desktop-titlebar-height').trim()
  const px = parseFloat(raw)
  return Number.isFinite(px) && px > 0 ? px : 0
}

function computeFullscreenMorphDelta(trigger: GlassTrigger): FullscreenMorphDelta {
  const titlebarH = readDesktopTitlebarHeight()
  const liveRect = trigger.element?.isConnected ? trigger.element.getBoundingClientRect() : trigger.rect
  const bounds = liveRect && liveRect.width > 0 && liveRect.height > 0 ? liveRect : trigger.rect
  const width = window.innerWidth || 1280
  const height = Math.max(1, (window.innerHeight || 720) - titlebarH)
  const relTop = bounds.top - titlebarH
  const bw = Math.max(24, bounds.width)
  const bh = Math.max(24, bounds.height)
  const srcCx = Math.min(Math.max(bounds.left + bw / 2, 0), width)
  const srcCy = Math.min(Math.max(relTop + bh / 2, 0), height)
  return {
    x: srcCx - width / 2,
    y: srcCy - height / 2,
    scaleX: Math.max(0.03, Math.min(1, bw / width)),
    scaleY: Math.max(0.03, Math.min(1, bh / height)),
    radius: Math.max(10, Math.round(trigger.radius || 14))
  }
}

export interface FullscreenToggleButtonProps {
  expanded: boolean
  onToggle: () => void
  size?: number
  className?: string
  ariaLabel?: string
  title?: string
}

/**
 * Animated 4-corner push-out/retract bracket button directly adapted from DawnUI `fullscreen`.
 * Corners stagger clockwise (0ms, 50ms, 100ms, 150ms) with elastic overshoot.
 */
export function FullscreenToggleButton({
  expanded,
  onToggle,
  size = 34,
  className = '',
  ariaLabel,
  title
}: FullscreenToggleButtonProps): JSX.Element {
  const label = ariaLabel ?? (expanded ? '退出全屏' : '进入全屏')
  return (
    <button
      type="button"
      className={`dawn-fs-btn${expanded ? ' is-big' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--dawn-fs-btn-size': `${size}px` } as CSSProperties}
      aria-pressed={expanded}
      aria-label={label}
      title={title ?? label}
      onClick={onToggle}
    >
      <span className="dawn-fs-glyph" aria-hidden="true">
        <span className="dawn-fs-core" />
        <i className="dawn-fs-corner dawn-fs-c1" />
        <i className="dawn-fs-corner dawn-fs-c2" />
        <i className="dawn-fs-corner dawn-fs-c3" />
        <i className="dawn-fs-corner dawn-fs-c4" />
      </span>
    </button>
  )
}

export interface FullscreenFrameProps {
  /** Whether the frame is currently expanded to full-viewport immersive mode */
  expanded: boolean
  /** Callback to exit immersive mode (triggered on Escape key or corner exit) */
  onClose?: () => void
  /** Content rendered inside the fullscreen viewport */
  children: ReactNode
  /** Optional class on the full-viewport surface */
  className?: string
  /** Optional aria-label for dialog semantics */
  ariaLabel?: string
  /** Portal to document.body when expanded (default true; prevents breaking `.gs-plate` ancestors) */
  portal?: boolean
  /** Disable Escape-to-close while a nested modal/sheet is open above this frame */
  disableEscape?: boolean
}

function FullscreenFrameBody({
  children,
  className,
  ariaLabel
}: {
  children: ReactNode
  className: string
  ariaLabel: string
}): JSX.Element {
  const isPresent = useIsPresent()
  const motionMode = useEffectiveMotionMode()
  const [trigger] = useState<GlassTrigger>(readGlassTrigger)
  useLayoutEffect(() => releaseGlassTrigger(trigger), [trigger])
  const [delta] = useState(() => computeFullscreenMorphDelta(trigger))

  const isFull = motionMode === 'full'
  const isOsReduced = motionMode === 'os-reduced'

  if (!isFull) {
    const fadeIn = isOsReduced ? 0 : 0.16
    const fadeOut = isOsReduced ? 0 : 0.12
    return (
      <div
        className={`dawn-fs-overlay is-expanded${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        style={{ pointerEvents: isPresent ? undefined : 'none' }}
      >
        <motion.div
          className="dawn-fs-backdrop"
          aria-hidden="true"
          initial={isOsReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: fadeOut, ease: 'easeIn' } }}
          transition={{ duration: fadeIn, ease: 'easeOut' }}
        />
        <motion.div
          className="dawn-fs-surface"
          initial={isOsReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: fadeOut, ease: 'easeIn' } }}
          transition={{ duration: fadeIn, ease: 'easeOut' }}
        >
          {children}
        </motion.div>
      </div>
    )
  }

  return (
    <div
      className={`dawn-fs-overlay is-expanded${className ? ` ${className}` : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      style={{ pointerEvents: isPresent ? undefined : 'none' }}
    >
      <motion.div
        className="dawn-fs-backdrop"
        aria-hidden="true"
        initial={{
          x: delta.x,
          y: delta.y,
          scaleX: delta.scaleX,
          scaleY: delta.scaleY,
          opacity: 0.72,
          borderRadius: delta.radius
        }}
        animate={{ x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1, borderRadius: 0 }}
        exit={{
          x: delta.x,
          y: delta.y,
          scaleX: delta.scaleX,
          scaleY: delta.scaleY,
          opacity: 0,
          borderRadius: delta.radius,
          transition: {
            ...GLASS_MODAL_SPRING,
            delay: 0.06,
            opacity: { duration: 0.14, delay: 0.1, ease: 'easeIn' },
            restDelta: 0.5,
            restSpeed: 8
          }
        }}
        transition={{
          ...GLASS_MODAL_SPRING,
          opacity: { duration: 0.14, ease: 'easeOut' },
          restDelta: 0.5,
          restSpeed: 8
        }}
      />
      <motion.div
        className="dawn-fs-surface"
        initial={{ opacity: 0, scale: 0.965 }}
        animate={{
          opacity: 1,
          scale: 1,
          transition: { delay: 0.11, duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }
        }}
        exit={{
          opacity: 0,
          scale: 0.975,
          transition: { duration: 0.075, ease: 'easeIn' }
        }}
      >
        {children}
      </motion.div>
      <span className="dawn-fs-frame-corner dawn-fs-fc1" aria-hidden="true" />
      <span className="dawn-fs-frame-corner dawn-fs-fc2" aria-hidden="true" />
      <span className="dawn-fs-frame-corner dawn-fs-fc3" aria-hidden="true" />
      <span className="dawn-fs-frame-corner dawn-fs-fc4" aria-hidden="true" />
    </div>
  )
}

/**
 * Full-viewport immersive frame with DawnUI's 4-corner push-out/retract framing motif
 * and Quadrant's signature clip-path zoom-from-trigger open & shrink-to-trigger close morph.
 * Strictly uses `max(100%, var(--app-height, 0px))` as the viewport height source of truth per Quadrant PWA rules.
 */
export function FullscreenFrame({
  expanded,
  onClose,
  children,
  className = '',
  ariaLabel = '全屏视图',
  portal = true,
  disableEscape = false
}: FullscreenFrameProps): JSX.Element | null {
  useEffect(() => {
    if (!expanded || !onClose || disableEscape) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      // Never swallow Escape while a BottomSheet10 overlay is mounted above this fullscreen frame
      if (typeof document !== 'undefined' && document.querySelector('.dawn-sheet-panel')) return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded, onClose, disableEscape])

  const tree = (
    <AnimatePresence>
      {expanded && (
        <FullscreenFrameBody key="dawn-fs-body" className={className} ariaLabel={ariaLabel}>
          {children}
        </FullscreenFrameBody>
      )}
    </AnimatePresence>
  )

  if (portal && typeof document !== 'undefined') {
    return createPortal(tree, document.body)
  }
  return tree
}

export default FullscreenFrame
