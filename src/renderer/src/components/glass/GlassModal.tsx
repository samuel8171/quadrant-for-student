import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { animate, AnimatePresence, LayoutGroup, motion, useIsPresent, useMotionValue, usePresence, useReducedMotion } from 'motion/react'
import { useGlassStore } from '../../lib/glassSettings'
import { useThemeStore } from '../../lib/themeSettings'
import { GLASS_MODAL_SPRING } from '../../lib/motion'
import GlassSurface from './GlassSurface'
import { readGlassTrigger, releaseGlassTrigger, type GlassTrigger } from './glassTrigger'
import './glass-modal-motion.css'

const focusable = 'button:not(:disabled), a[href], input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

export function shouldAutoFocusModalInput(): boolean {
  return !window.matchMedia('(pointer: coarse), (hover: none)').matches
}

interface Props {
  children: ReactNode
  onMaskClick?: () => void
  className?: string
  closing?: boolean
  onExitComplete?: () => void
  onReopen?: () => void
  contentWidth?: string
  padding?: string
}

type GlassGeometry = { width: number; height: number; x: number; y: number }

function ModalFrame({ children, onMaskClick, className = '', contentWidth, padding = '24px', trigger }: Props & { trigger: GlassTrigger }): JSX.Element {
  const id = useId()
  const reduced = useReducedMotion()
  const [present, safeToRemove] = usePresence()
  const [geometry, setGeometry] = useState<GlassGeometry>()
  const [expanded, setExpanded] = useState(Boolean(reduced))
  const [ready, setReady] = useState(Boolean(reduced))
  const viewRef = useRef<HTMLDivElement>(null)
  const maskRef = useRef<HTMLDivElement>(null)
  const pressedMask = useRef(false)
  const radius = useGlassStore((state) => state.cornerRadius)
  const engine = useGlassStore((state) => state.engine)
  const panelTransparency = useGlassStore((state) => state.panelTransparency)
  const tintVariable = engine === 'chromium' ? '--gs-tint' : '--gs-tint-opaque'
  // 染色取自当前主题与全局透明度变量；在设置弹窗里切换主题或调节透明度时必须重读。
  const theme = useThemeStore((state) => state.resolved)
  const lightStyle = useThemeStore((state) => state.lightStyle)
  const tint = useMemo(
    () => getComputedStyle(document.documentElement).getPropertyValue(tintVariable).trim(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tintVariable, theme, lightStyle, panelTransparency]
  )
  const glassTint = useMotionValue(reduced ? tint : trigger.color ?? tint)

  const measure = useCallback((next: GlassGeometry) => {
    setGeometry((previous) => previous && previous.width === next.width && previous.height === next.height &&
      previous.x === next.x && previous.y === next.y ? previous : next)
  }, [])

  const measured = Boolean(geometry)
  useEffect(() => {
    if (reduced && present) setReady(true)
  }, [present, reduced])

  useLayoutEffect(() => {
    if (!measured || !present || reduced) return
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setExpanded(true))
    })
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second) }
  }, [measured, present, reduced])

  useEffect(() => {
    const transition = { duration: reduced ? 0 : .23, ease: 'easeOut' } as const
    const color = animate(glassTint, expanded || reduced ? tint : trigger.color ?? tint, transition)
    return () => color.stop()
  }, [expanded, glassTint, reduced, tint, trigger])

  useEffect(() => {
    if (present) return
    setReady(false)
    if (reduced || !measured) { safeToRemove?.(); return }
    const shrink = window.setTimeout(() => setExpanded(false), 55)
    const finish = window.setTimeout(() => safeToRemove?.(), 480)
    return () => { window.clearTimeout(shrink); window.clearTimeout(finish) }
  }, [measured, present, reduced, safeToRemove])

  useLayoutEffect(() => {
    const source = trigger.element
    if (!reduced) source?.setAttribute('data-glass-morph-source', id)
    return () => {
      if (source?.getAttribute('data-glass-morph-source') === id) source.removeAttribute('data-glass-morph-source')
      const target = source?.isConnected ? source : trigger.focused
      const active = document.activeElement
      if (target?.isConnected && (active === document.body || viewRef.current?.contains(active))) {
        target.focus({ preventScroll: true })
      }
    }
  }, [id, reduced, trigger])

  // The mask is a sibling of the plate. Its opening tracks the plate's projected box.
  useLayoutEffect(() => {
    if (!geometry || reduced) return
    const view = viewRef.current
    const mask = maskRef.current
    if (!view || !mask) return
    let frame = 0
    let revealed = false
    let settledFrames = 0
    let prevKey = ''
    const plate = view.querySelector<HTMLElement>('.gs-plate')
    const tintNode = view.querySelector<HTMLElement>('.gs-tint')
    const viewport = view.getBoundingClientRect()
    const liveSource = !present && trigger.element?.isConnected ? trigger.element.getBoundingClientRect() : trigger.rect
    const source = liveSource.width && liveSource.height ? liveSource : trigger.rect
    const widthChange = geometry.width - source.width
    const heightChange = geometry.height - source.height
    const sizeChange = widthChange ** 2 + heightChange ** 2
    const revealAfter = performance.now() + 70
    const clear = (): void => {
      cancelAnimationFrame(frame)
      for (const variable of ['--gs-panel-w', '--gs-panel-h', '--gs-cx', '--gs-cy', '--gs-radius']) mask.style.removeProperty(variable)
      plate?.style.removeProperty('--gs-morph-corner')
      if (tintNode) {
        tintNode.style.removeProperty('--gs-morph-corner')
        tintNode.style.transform = ''
        tintNode.style.transformOrigin = ''
      }
    }
    const sample = (): void => {
      if (plate) {
        const bounds = plate.getBoundingClientRect()
        const plateTransform = plate.style.transform
        const plateOrigin = plate.style.transformOrigin
        const progress = sizeChange === 0 ? Number(expanded) : Math.max(0, Math.min(1,
          ((bounds.width - source.width) * widthChange + (bounds.height - source.height) * heightChange) / sizeChange))
        const key = `${Math.round(bounds.x * 2)}|${Math.round(bounds.y * 2)}|${Math.round(bounds.width * 2)}|${Math.round(bounds.height * 2)}|${plateTransform}`
        if (key !== prevKey) {
          prevKey = key
          const corner = Math.min(trigger.radius + (radius - trigger.radius) * progress, bounds.width / 2, bounds.height / 2)
          const width = expanded ? geometry.width : source.width
          const height = expanded ? geometry.height : source.height
          if (bounds.width && bounds.height) {
            const morphCorner = `${corner * width / bounds.width}px / ${corner * height / bounds.height}px`
            // Write to leaf plate/tint nodes instead of `.gs-anchor` so we don't invalidate styles on the entire modal subtree.
            plate.style.setProperty('--gs-morph-corner', morphCorner)
            tintNode?.style.setProperty('--gs-morph-corner', morphCorner)
          }
          if (tintNode) {
            tintNode.style.transform = plateTransform
            tintNode.style.transformOrigin = plateOrigin
          }
          mask.style.setProperty('--gs-panel-w', `${bounds.width}px`)
          mask.style.setProperty('--gs-panel-h', `${bounds.height}px`)
          mask.style.setProperty('--gs-cx', `${bounds.x - viewport.x + bounds.width / 2}px`)
          mask.style.setProperty('--gs-cy', `${bounds.y - viewport.y + bounds.height / 2}px`)
          mask.style.setProperty('--gs-radius', `${corner}px`)
        }
        if (!revealed && present && expanded && progress >= .94 && performance.now() >= revealAfter) {
          revealed = true
          setReady(true)
        }
        if (present && expanded && progress >= .995 && (!plateTransform || plateTransform === 'none')) {
          settledFrames++
          if (settledFrames >= 2) {
            clear()
            setReady(true)
            return
          }
        } else {
          settledFrames = 0
        }
        if (!present && !expanded) {
          if (Math.abs(bounds.width - source.width) < 3 && Math.abs(bounds.height - source.height) < 3 &&
            Math.abs(bounds.x - source.x) < 2 && Math.abs(bounds.y - source.y) < 2 && Number(mask.style.opacity) < .04) {
            safeToRemove?.()
            return
          }
        }
      }
      frame = requestAnimationFrame(sample)
    }
    frame = requestAnimationFrame(sample)
    const stop = window.setTimeout(() => {
      clear()
      if (expanded && present) setReady(true)
    }, 380)
    return () => { clear(); window.clearTimeout(stop) }
  }, [expanded, geometry, present, radius, reduced, safeToRemove, trigger])

  useLayoutEffect(() => {
    if (!measured) return
    const body = viewRef.current?.querySelector<HTMLElement>('.gs-dialog-body')
    if (!body) return
    body.inert = !present
    if (!present) return
    body.setAttribute('aria-modal', 'true')
    const heading = body.querySelector<HTMLElement>('h1, h2, h3')
    if (heading) {
      heading.id ||= `modal-title-${id}`
      body.setAttribute('aria-labelledby', heading.id)
    }
    if (!body.contains(document.activeElement)) { body.tabIndex = -1; body.focus({ preventScroll: true }) }
  }, [children, id, measured, present])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!present || Array.from(document.querySelectorAll('.gs-modal-motion[data-open]')).at(-1) !== viewRef.current) return
      if (event.key === 'Escape' && onMaskClick && !event.defaultPrevented && !event.isComposing) {
        event.preventDefault()
        onMaskClick()
      }
      if (event.key !== 'Tab') return
      const body = viewRef.current?.querySelector<HTMLElement>('.gs-dialog-body')
      const items = Array.from(body?.querySelectorAll<HTMLElement>(focusable) ?? []).filter((item) => item.getClientRects().length)
      const active = document.activeElement
      const edge = event.shiftKey ? items[0] : items.at(-1)
      if (!items.length || active === edge || !body?.contains(active)) {
        event.preventDefault()
        const next = (event.shiftKey ? items.at(-1) : items[0]) ?? body
        next?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onMaskClick, present])

  const source = !expanded && !reduced && geometry
  const sourceBox = (!present && trigger.element?.isConnected) ? trigger.element.getBoundingClientRect() : trigger.rect
  const sourceRect = sourceBox.width > 0 && sourceBox.height > 0 ? sourceBox : trigger.rect
  const sourceStyle = source ? {
    width: sourceRect.width, height: sourceRect.height,
    left: sourceRect.x - source.x, top: sourceRect.y - source.y,
    marginLeft: 0, marginTop: 0, '--gs-morph-base-corner': `${trigger.radius}px`
  } : undefined
  const maskDuration = reduced ? 0 : present ? .32 : .29

  return <div ref={viewRef} className="gs-viewport gs-modal-motion" data-open={present ? '' : undefined}
    data-content-ready={present && ready ? '' : undefined}>
    {!measured && !reduced && <motion.div aria-hidden="true" layoutId={`modal-shared-${id}`}
      style={{ position: 'absolute', visibility: 'hidden', pointerEvents: 'none', left: trigger.rect.x, top: trigger.rect.y,
        width: trigger.rect.width, height: trigger.rect.height, borderRadius: trigger.radius }} />}
    <GlassSurface
      center={{ top: 'calc(50% + (var(--safe-top, 0px) - var(--safe-bottom, 0px)) / 2)', left: '50%' }}
      contentWidth={contentWidth}
      padding={padding}
      layerClassName="gs-layer--dialog"
      panelClassName={`modal glass-host ${className}`.trim()}
      contentClassName="gs-dialog-body"
      contentRole="dialog"
      onGeometry={measure}
      suspendRefraction={!reduced && (!ready || !present)}
      plateMotion={{
        className: 'gs-motion-plate',
        layout: !reduced,
        layoutId: reduced || !measured ? undefined : `modal-shared-${id}`,
        transition: { layout: GLASS_MODAL_SPRING },
        style: { ...sourceStyle, backgroundColor: glassTint }
      }}
      faceMotion={{
        className: 'gs-modal-face',
        'aria-hidden': !present || undefined,
        initial: { opacity: reduced ? 1 : 0 },
        animate: { opacity: present && ready ? 1 : 0 },
        transition: { duration: reduced ? 0 : present ? .15 : .065 },
        style: { pointerEvents: present ? undefined : 'none', zIndex: 'var(--gs-z, auto)' }
      }}
      layerPrefix={<motion.div ref={maskRef}
        className={`modal-mask gs-motion-mask${present ? '' : ' closing'}`}
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: present ? 1 : 0 }}
        transition={{ duration: maskDuration, ease: present ? 'easeOut' : 'easeInOut' }}
        onPointerDown={(event) => { pressedMask.current = present && event.target === event.currentTarget }}
        onPointerCancel={() => { pressedMask.current = false }}
        onClick={(event) => {
          const dismiss = pressedMask.current || event.detail === 0
          pressedMask.current = false
          if (present && dismiss && event.target === event.currentTarget) onMaskClick?.()
        }}
      />}
    >
      {children}
    </GlassSurface>
  </div>
}

export default function GlassModal(props: Props): JSX.Element {
  const present = useIsPresent()
  const [trigger] = useState(readGlassTrigger)
  useLayoutEffect(() => releaseGlassTrigger(trigger), [trigger])
  const { closing, onReopen } = props
  useEffect(() => {
    if (!closing || !onReopen || !trigger.element) return
    const source = trigger.element
    const reopen = (): void => onReopen()
    source.addEventListener('click', reopen)
    return () => source.removeEventListener('click', reopen)
  }, [closing, onReopen, trigger])
  return createPortal(
    <LayoutGroup>
      {/*
       * `closing` 为真时由本组件接管退场（`onExitComplete` 负责卸载宿主）。
       * 此时必须关闭 `propagate`，避免外层 `<AnimatePresence>` 随后将宿主标为离场时，
       * 子层 `useLayoutEffect` 先于父层登记 `exitComplete` 就同步调用 `safeToRemove()`，
       * 导致外层 `exitComplete` 永远停在 false、组件卡死在僵尸态。
       */}
      <AnimatePresence propagate={!closing} onExitComplete={closing ? props.onExitComplete : undefined}>
        {present && !closing && <ModalFrame key="glass-dialog" {...props} trigger={trigger} />}
      </AnimatePresence>
    </LayoutGroup>,
    document.body
  )
}
