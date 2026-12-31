import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { animate, AnimatePresence, motion, useIsPresent, useMotionValue, usePresence, type AnimationPlaybackControls } from 'motion/react'
import { useEffectiveMotionMode } from '../../lib/motionSettings'
import { GLASS_MODAL_SPRING } from '../../lib/motion'
import { useIsMobilePortrait } from '../../hooks/useIsMobileViewport'
import { BottomSheet10 } from '../dawn/BottomSheet10'
import GlassSurface from './GlassSurface'
import { readGlassTrigger, releaseGlassTrigger, type GlassTrigger } from './glassTrigger'
import './glass-modal-motion.css'

const focusable = 'button:not(:disabled), a[href], input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
/**
 * 完整动画形变弹簧：与原版手感完全一致（stiffness 350 / damping 30 / mass 0.8），
 * 位置与缩放使用各自量纲的收敛阈值（像素 vs 无量纲比例），避免缩放尾部提前截断跳变；
 * `.gs-plate`、`.gs-tint` 与 `.gs-modal-face` 共享同一组 GPU MotionValues 同帧合成，
 * 彻底消除双框错位、逐帧重绘与掉帧抽搐。
 */
const MODAL_OPEN_POS_SPRING = { ...GLASS_MODAL_SPRING, restDelta: 0.4, restSpeed: 5 } as const
const MODAL_OPEN_SCALE_SPRING = { ...GLASS_MODAL_SPRING, restDelta: 0.002, restSpeed: 0.02 } as const
const MODAL_CLOSE_POS_SPRING = { type: 'spring', stiffness: 420, damping: 34, mass: 0.72, restDelta: 0.5, restSpeed: 8 } as const
const MODAL_CLOSE_SCALE_SPRING = { type: 'spring', stiffness: 420, damping: 34, mass: 0.72, restDelta: 0.002, restSpeed: 0.02 } as const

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
  /** Keep centered GlassModal even on mobile portrait (e.g. Mine Settings dialog). */
  disableMobileSheet?: boolean
}

type GlassGeometry = { width: number; height: number; x: number; y: number }

interface ExactMorphDelta {
  x: number
  y: number
  scaleX: number
  scaleY: number
}

/**
 * 计算从点击源按钮/卡片的精确矩形到弹窗居中位置的无截断形变向量：
 * 保留原版“从点击按钮长出来、关闭时原路缩回按钮”的完整视觉轨迹。
 */
function computeExactMorphDelta(source: DOMRect, target: GlassGeometry, hasElement: boolean): ExactMorphDelta {
  if (!hasElement || source.width <= 0 || source.height <= 0 || target.width <= 0 || target.height <= 0) {
    return { x: 0, y: 16, scaleX: 0.92, scaleY: 0.92 }
  }
  const srcCx = source.x + source.width / 2
  const srcCy = source.y + source.height / 2
  // GlassSurface.onGeometry 报告的 (x, y) 是零尺寸锚点 .gs-anchor 的坐标，即弹窗中心点本身。
  const dstCx = target.x
  const dstCy = target.y
  return {
    x: srcCx - dstCx,
    y: srcCy - dstCy,
    scaleX: Math.max(0.04, Math.min(1.5, source.width / target.width)),
    scaleY: Math.max(0.04, Math.min(1.5, source.height / target.height))
  }
}

function ModalFrame({ children, onMaskClick, className = '', contentWidth, padding, trigger }: Props & { trigger: GlassTrigger }): JSX.Element {
  const id = useId()
  const motionMode = useEffectiveMotionMode()
  const isFullMorph = motionMode === 'full'
  const isOsReduced = motionMode === 'os-reduced'
  const isSimpleFade = motionMode === 'reduced'

  const [present, safeToRemove] = usePresence()
  const [geometry, setGeometry] = useState<GlassGeometry>()
  const [refractionQuality, setRefractionQuality] = useState<'fast' | 'full'>(isOsReduced ? 'full' : 'fast')
  const viewRef = useRef<HTMLDivElement>(null)
  const pressedMask = useRef(false)
  const geometryRef = useRef<GlassGeometry | undefined>(undefined)
  const openStartedRef = useRef(false)

  // `.gs-plate`、`.gs-tint` 与 `.gs-modal-face` 绑定同一组 GPU MotionValues，保证同帧合成、零双框/抽搐。
  const plateX = useMotionValue(0)
  const plateY = useMotionValue(0)
  const plateScaleX = useMotionValue(1)
  const plateScaleY = useMotionValue(1)
  const plateOpacity = useMotionValue(isOsReduced ? 1 : isSimpleFade ? 0 : 1)
  const faceOpacity = useMotionValue(isOsReduced ? 1 : 0)

  const measure = useCallback((next: GlassGeometry) => {
    geometryRef.current = next
    setGeometry((previous) => previous && previous.width === next.width && previous.height === next.height &&
      previous.x === next.x && previous.y === next.y ? previous : next)
  }, [])

  const measured = Boolean(geometry)

  useEffect(() => {
    if (!isFullMorph && present && viewRef.current) {
      viewRef.current.dataset.contentReady = ''
    }
  }, [isFullMorph, present])

  // 隐藏点击源按钮并在卸载时归还焦点
  useLayoutEffect(() => {
    const source = trigger.element
    if (isFullMorph) source?.setAttribute('data-glass-morph-source', id)
    return () => {
      if (source?.getAttribute('data-glass-morph-source') === id) source.removeAttribute('data-glass-morph-source')
      const target = source?.isConnected ? source : trigger.focused
      const active = document.activeElement
      if (target?.isConnected && (active === document.body || viewRef.current?.contains(active))) {
        target.focus({ preventScroll: true })
      }
    }
  }, [id, isFullMorph, trigger])

  // 打开动画：完整模式下从点击源按钮精确位置/尺寸弹簧形变展开，更少动画模式下轻盈淡入
  useLayoutEffect(() => {
    if (!measured || !present || openStartedRef.current) return
    openStartedRef.current = true
    const host = viewRef.current
    if (isOsReduced) {
      plateX.set(0)
      plateY.set(0)
      plateScaleX.set(1)
      plateScaleY.set(1)
      plateOpacity.set(1)
      faceOpacity.set(1)
      if (host) {
        host.dataset.contentReady = ''
        delete host.dataset.morphing
      }
      setRefractionQuality('full')
      return
    }
    if (isSimpleFade) {
      plateX.set(0)
      plateY.set(0)
      plateScaleX.set(1)
      plateScaleY.set(1)
      plateOpacity.set(0)
      faceOpacity.set(0)
      if (host) {
        host.dataset.contentReady = ''
        host.dataset.morphing = ''
      }
      const plateCtrl = animate(plateOpacity, 1, { duration: 0.16, ease: 'easeOut' })
      const faceCtrl = animate(faceOpacity, 1, {
        duration: 0.16,
        ease: 'easeOut',
        onComplete: () => {
          if (viewRef.current) delete viewRef.current.dataset.morphing
          setRefractionQuality('full')
        }
      })
      return () => {
        plateCtrl.stop()
        faceCtrl.stop()
      }
    }

    const target = geometryRef.current!
    const delta = computeExactMorphDelta(trigger.rect, target, Boolean(trigger.element))
    plateX.set(delta.x)
    plateY.set(delta.y)
    plateScaleX.set(delta.scaleX)
    plateScaleY.set(delta.scaleY)
    plateOpacity.set(1)
    faceOpacity.set(0)
    if (host) {
      host.dataset.morphing = ''
      delete host.dataset.contentReady
    }

    let revealed = false
    let faceCtrl: AnimationPlaybackControls | null = null
    const reveal = (): void => {
      if (revealed) return
      revealed = true
      if (viewRef.current) {
        viewRef.current.dataset.contentReady = ''
        // 玻璃板已到达居中位并完全覆盖挖洞区域，此时恢复遮罩挖洞，既无飞行期空洞幻影、又保证静止态直透采样清晰度。
        delete viewRef.current.dataset.morphing
      }
      faceCtrl = animate(faceOpacity, 1, { duration: 0.12, ease: 'easeOut' })
    }
    const maybeReveal = (): void => {
      if (revealed) return
      if (
        Math.abs(plateX.get()) <= 6 &&
        Math.abs(plateY.get()) <= 6 &&
        Math.abs(1 - plateScaleX.get()) <= 0.035 &&
        Math.abs(1 - plateScaleY.get()) <= 0.035
      ) {
        reveal()
      }
    }
    const revealTimer = window.setTimeout(reveal, 185)

    const controls: AnimationPlaybackControls[] = [
      animate(plateX, 0, { ...MODAL_OPEN_POS_SPRING, onUpdate: maybeReveal }),
      animate(plateY, 0, { ...MODAL_OPEN_POS_SPRING, onUpdate: maybeReveal }),
      animate(plateScaleX, 1, { ...MODAL_OPEN_SCALE_SPRING, onUpdate: maybeReveal }),
      animate(plateScaleY, 1, { ...MODAL_OPEN_SCALE_SPRING, onUpdate: maybeReveal })
    ]

    let cancelled = false
    void Promise.all(controls.map((ctrl) => ctrl.finished)).then(() => {
      if (cancelled) return
      reveal()
      if (viewRef.current) delete viewRef.current.dataset.morphing
      setRefractionQuality('full')
    })

    return () => {
      cancelled = true
      window.clearTimeout(revealTimer)
      faceCtrl?.stop()
      for (const ctrl of controls) ctrl.stop()
    }
  }, [faceOpacity, isOsReduced, isSimpleFade, measured, plateOpacity, plateScaleX, plateScaleY, plateX, plateY, present, trigger])

  // 关闭动画：完整模式下切回 2 原语快速折射、淡出正文并原路弹簧缩回源按钮；更少动画模式下轻盈淡出
  useEffect(() => {
    if (present) return
    const host = viewRef.current
    if (host) {
      delete host.dataset.contentReady
      host.dataset.morphing = ''
    }
    if (isOsReduced || !geometryRef.current) {
      safeToRemove?.()
      return
    }
    setRefractionQuality('fast')
    if (isSimpleFade) {
      let done = false
      const finish = (): void => {
        if (done) return
        done = true
        safeToRemove?.()
      }
      const plateCtrl = animate(plateOpacity, 0, { duration: 0.13, ease: 'easeIn', onComplete: finish })
      const faceCtrl = animate(faceOpacity, 0, { duration: 0.11, ease: 'easeIn' })
      const guard = window.setTimeout(finish, 180)
      return () => {
        plateCtrl.stop()
        faceCtrl.stop()
        window.clearTimeout(guard)
      }
    }

    const liveSource = trigger.element?.isConnected ? trigger.element.getBoundingClientRect() : trigger.rect
    const sourceRect = liveSource.width > 0 && liveSource.height > 0 ? liveSource : trigger.rect
    const delta = computeExactMorphDelta(sourceRect, geometryRef.current, Boolean(trigger.element))

    let done = false
    const finish = (): void => {
      if (done) return
      done = true
      safeToRemove?.()
    }

    const controls: AnimationPlaybackControls[] = [
      animate(faceOpacity, 0, { duration: 0.05, ease: 'easeIn' })
    ]
    const shrinkTimer = window.setTimeout(() => {
      controls.push(
        animate(plateX, delta.x, MODAL_CLOSE_POS_SPRING),
        animate(plateY, delta.y, MODAL_CLOSE_POS_SPRING),
        animate(plateScaleX, delta.scaleX, MODAL_CLOSE_SCALE_SPRING),
        animate(plateScaleY, delta.scaleY, { ...MODAL_CLOSE_SCALE_SPRING, onComplete: finish }),
        animate(plateOpacity, 0, { delay: 0.14, duration: 0.08, ease: 'easeIn' })
      )
    }, 30)
    const guardTimer = window.setTimeout(finish, 380)

    return () => {
      window.clearTimeout(shrinkTimer)
      window.clearTimeout(guardTimer)
      for (const ctrl of controls) ctrl.stop()
    }
  }, [faceOpacity, isOsReduced, isSimpleFade, plateOpacity, plateScaleX, plateScaleY, plateX, plateY, present, safeToRemove, trigger])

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

  const maskDuration = isOsReduced ? 0 : isSimpleFade ? (present ? 0.16 : 0.13) : (present ? 0.24 : 0.20)
  const sharedGeo = {
    x: plateX,
    y: plateY,
    scaleX: plateScaleX,
    scaleY: plateScaleY
  }
  const sharedTransform = {
    ...sharedGeo,
    opacity: plateOpacity
  }
  const dialogPaddingStyle = padding !== undefined
    ? ({ '--gs-dialog-pad': padding } as CSSProperties)
    : undefined

  return <div ref={viewRef} className="gs-viewport gs-modal-motion" data-open={present ? '' : undefined}
    data-motion-mode={motionMode} style={dialogPaddingStyle}>
    <GlassSurface
      center={{ top: 'calc(50% + (var(--safe-top, 0px) - var(--safe-bottom, 0px)) / 2)', left: '50%' }}
      contentWidth={contentWidth}
      padding="0px"
      layerClassName="gs-layer--dialog"
      panelClassName={`modal glass-host ${className}`.trim()}
      contentClassName="gs-dialog-body"
      contentRole="dialog"
      onGeometry={measure}
      suspendRefraction={false}
      refractionQuality={refractionQuality}
      plateMotion={{
        className: 'gs-motion-plate',
        style: sharedTransform
      }}
      tintMotion={{
        className: 'gs-motion-tint',
        style: sharedTransform
      }}
      faceMotion={{
        className: 'gs-modal-face',
        'aria-hidden': !present || undefined,
        style: {
          opacity: faceOpacity,
          pointerEvents: present ? undefined : 'none',
          zIndex: 'var(--gs-z, auto)'
        }
      }}
      layerPrefix={<motion.div
        className={`modal-mask gs-motion-mask${present ? '' : ' closing'}`}
        initial={isOsReduced ? false : { opacity: 0 }}
        animate={{ opacity: present && (measured || isOsReduced) ? 1 : 0 }}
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

function MobileSheetModal({ children, onMaskClick, className = '', closing, onExitComplete }: Props): JSX.Element {
  const [present, safeToRemove] = usePresence()
  const isOpen = present && !closing

  return (
    <BottomSheet10
      open={isOpen}
      initialDetent="min"
      onClose={() => onMaskClick?.()}
      onAfterClose={() => {
        if (closing) onExitComplete?.()
        if (!present) safeToRemove?.()
      }}
      className={className}
    >
      {children}
    </BottomSheet10>
  )
}

export default function GlassModal(props: Props): JSX.Element {
  const isMobilePortrait = useIsMobilePortrait()
  const present = useIsPresent()
  const [trigger] = useState(readGlassTrigger)
  useLayoutEffect(() => releaseGlassTrigger(trigger), [trigger])
  const { closing, onReopen, disableMobileSheet } = props
  useEffect(() => {
    if (!closing || !onReopen || !trigger.element) return
    const source = trigger.element
    const reopen = (): void => onReopen()
    source.addEventListener('click', reopen)
    return () => source.removeEventListener('click', reopen)
  }, [closing, onReopen, trigger])

  if (isMobilePortrait && !disableMobileSheet) {
    return <MobileSheetModal {...props} />
  }

  return createPortal(
    /*
     * `closing` 为真时由本组件接管退场（`onExitComplete` 负责卸载宿主）。
     * 此时必须关闭 `propagate`，避免外层 `<AnimatePresence>` 随后将宿主标为离场时，
     * 子层 `useLayoutEffect` 先于父层登记 `exitComplete` 就同步调用 `safeToRemove()`，
     * 导致外层 `exitComplete` 永远停在 false、组件卡死在僵尸态。
     */
    <AnimatePresence propagate={!closing} onExitComplete={closing ? props.onExitComplete : undefined}>
      {present && !closing && <ModalFrame key="glass-dialog" {...props} trigger={trigger} />}
    </AnimatePresence>,
    document.body
  )
}
