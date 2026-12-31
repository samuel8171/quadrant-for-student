import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { animate, AnimatePresence, LayoutGroup, motion, useIsPresent, useMotionValue, type AnimationPlaybackControls, type Transition } from 'motion/react'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { useEffectiveMotionMode } from '../../lib/motionSettings'
import GlassSurface from './GlassSurface'
import { drawerMenuGeometry, menuGeometry, submenuGeometry, useMenuMetrics } from './glassMenu'
import './glass-menu-motion.css'

interface MenuRow {
  key: string
  label: string
  icon?: LucideIcon
  danger?: boolean
  disabled?: boolean
}

export type GlassMenuItem = MenuRow & ({ onSelect: () => void; submenu?: never } | {
  onSelect?: never; submenu: readonly GlassMenuItem[]
})

type Placement = { x: number; y: number } | 'drawer'
type SubPlacement = { trigger: DOMRect; keyboard: boolean }
interface MenuProps {
  placement: Placement | null
  items: readonly GlassMenuItem[]
  onClose: () => void
  layerClassName?: string
}

const openSpring: Transition = { type: 'spring', stiffness: 560, damping: 36, mass: 0.52, restDelta: 0.01, restSpeed: 0.15 }
const positionSpring: Transition = { ...openSpring, restDelta: 2, restSpeed: 36 }
const closeEase: Transition = { duration: 0.14, ease: [0.3, 0, 0.6, 1] }
const highlightSpring: Transition = { type: 'spring', stiffness: 500, damping: 40 }

export default function AnimatedGlassMenu({ placement, items, onClose, layerClassName }: MenuProps): JSX.Element {
  const tree = useId()
  const returnFocus = useRef<HTMLElement | null>(null)
  const open = placement !== null && items.length > 0

  useLayoutEffect(() => {
    if (!open) return
    if (document.activeElement instanceof HTMLElement && !insideTree(document.activeElement, tree)) {
      returnFocus.current = document.activeElement
    }
  }, [open, tree])

  useLayoutEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent): void => {
      if (event.button === 0 && event.target instanceof Element && !insideTree(event.target, tree)) onClose()
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [open, onClose, tree])

  const close = (restoreFocus: boolean): void => {
    if (restoreFocus && returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true })
    onClose()
  }

  return createPortal(<AnimatePresence>
    {open && <MenuInstance key="menu" placement={placement} items={items} tree={tree} onClose={close}
      onSelect={close} layerClassName={layerClassName} />}
  </AnimatePresence>, document.body)
}

// Keep one presence slot. A different set of rows needs fresh measurements,
// including the library's mount-time SVG bounds, without an overlapping exit.
function MenuInstance(props: React.ComponentProps<typeof MenuSurface>): JSX.Element {
  return <MenuSurface key={JSON.stringify(props.items.map(item => item.key))} {...props} />
}

function insideTree(target: Element, tree: string): boolean {
  return target.closest('.gs-layer--menu')?.querySelector<HTMLElement>('.animated-menu-items')?.dataset.menuTree === tree
}

function MenuSurface({ placement, items, tree, onClose, onSelect, layerClassName = '' }: {
  placement: Placement | SubPlacement
  items: readonly GlassMenuItem[]
  tree: string
  onClose: (restoreFocus: boolean) => void
  onSelect: (restoreFocus: boolean) => void
  layerClassName?: string
}): JSX.Element {
  const group = useId()
  const present = useIsPresent()
  const motionMode = useEffectiveMotionMode()
  const reduced = motionMode !== 'full'
  const isSimpleFade = motionMode === 'reduced'
  const { rowHeight, viewport } = useMenuMetrics()
  const [list, setList] = useState<HTMLDivElement | null>(null)
  const [measured, setMeasured] = useState(false)
  const [refractionQuality, setRefractionQuality] = useState<'fast' | 'full'>(motionMode === 'os-reduced' ? 'full' : 'fast')
  const [active, setActive] = useState<string | null>(null)
  const [submenu, setSubmenu] = useState<{ key: string; placement: SubPlacement } | null>(null)
  const rows = useRef(new Map<string, HTMLButtonElement>())
  const listRef = useRef<HTMLDivElement | null>(null)
  const visibility = useRef(false)
  const faceCtrlRef = useRef<AnimationPlaybackControls | null>(null)
  const scaleX = useMotionValue(1)
  const scaleY = useMotionValue(1)
  const plateOpacity = useMotionValue(0)
  const faceOpacity = useMotionValue(0)
  const fade = isSimpleFade ? 0.14 : reduced ? 0.06 : 0.085
  const exitFade = isSimpleFade ? 0.11 : fade

  const bindList = useCallback((node: HTMLDivElement | null) => {
    listRef.current = node
    setList(node)
  }, [])
  const markMeasured = useCallback(() => setMeasured(true), [])

  const setContentVisible = useCallback((ready: boolean) => {
    if (visibility.current === ready) return
    visibility.current = ready
    if (listRef.current) {
      if (ready) listRef.current.dataset.menuReady = ''
      else delete listRef.current.dataset.menuReady
    }
    faceCtrlRef.current?.stop()
    faceCtrlRef.current = animate(faceOpacity, ready ? 1 : 0, {
      duration: ready ? fade : 0.045,
      ease: ready ? 'easeOut' : 'easeIn'
    })
  }, [faceOpacity, fade])

  const trackMaterial = useCallback((values: { scaleX?: unknown; scaleY?: unknown }) => {
    if (!present) return
    const sx = Number(values.scaleX)
    const sy = Number(values.scaleY)
    const ready = sx >= .80 && sy >= .80
    setContentVisible(ready)
  }, [present, setContentVisible])

  useEffect(() => {
    if (!present) {
      setRefractionQuality('fast')
      setContentVisible(false)
      return
    }
    if (measured && reduced) {
      setContentVisible(true)
    }
  }, [measured, present, reduced, setContentVisible])

  useEffect(() => () => { faceCtrlRef.current?.stop() }, [])
  const sideMenu = placement !== 'drawer' && 'trigger' in placement ? placement : null
  const geometry = placement === 'drawer' ? drawerMenuGeometry(items.length, rowHeight)
    : 'trigger' in placement ? submenuGeometry(placement.trigger, items.length, rowHeight, viewport)
      : menuGeometry(placement.x, placement.y, items.length, rowHeight, viewport)

  useLayoutEffect(() => {
    if (!list || !present || (sideMenu && !sideMenu.keyboard)) return
    if (sideMenu) list.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    else list.focus({ preventScroll: true })
  }, [list, present, sideMenu])

  const openSubmenu = (item: GlassMenuItem, keyboard: boolean): void => {
    const row = rows.current.get(item.key)
    if (!row || !item.submenu?.length) return
    setSubmenu((current) => current?.key === item.key && (!keyboard || current.placement.keyboard)
      ? current : { key: item.key, placement: { trigger: row.getBoundingClientRect(), keyboard } })
  }

  const run = (item: GlassMenuItem): void => {
    if (item.submenu) { openSubmenu(item, true); return }
    if (!item.onSelect) return
    onSelect(true)
    item.onSelect()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const enabled = items.filter((item) => !item.disabled)
    const index = enabled.findIndex((item) => item.key === active)
    const current = enabled[index]
    const focus = (item?: GlassMenuItem): void => {
      if (!item) return
      const row = rows.current.get(item.key)
      row?.focus({ preventScroll: true })
      if (list && list.scrollHeight > list.clientHeight) row?.scrollIntoView({ block: 'nearest' })
    }

    switch (event.key) {
      case 'ArrowDown': focus(enabled[(index + 1) % enabled.length]); break
      case 'ArrowUp': focus(enabled[(index < 0 ? enabled.length - 1 : index + enabled.length - 1) % enabled.length]); break
      case 'Home': focus(enabled[0]); break
      case 'End': focus(enabled.at(-1)); break
      case 'ArrowRight': if (current) openSubmenu(current, true); break
      case 'ArrowLeft': if (sideMenu) onClose(true); break
      case 'Escape': onClose(true); break
      case 'Tab': onSelect(true); return
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  const childItems = submenu ? items.find((item) => item.key === submenu.key)?.submenu : null
  // Only the plate drives expansion. The tint, border and rows read its exact MotionValues,
  // avoiding MutationObserver/getComputedStyle sync loops during 300Hz springs.
  const surfaceMotion = { originX: geometry.origin.x, originY: geometry.origin.y, scaleX, scaleY }
  const collapsed = reduced ? { opacity: 0 } : { scaleX: 0.36, scaleY: sideMenu ? 0.76 : 0.42, opacity: 0 }
  const expanded = reduced ? { opacity: 1 } : { scaleX: 1, scaleY: 1, opacity: 1 }

  return <>
    <GlassSurface center={geometry.center} contentWidth={geometry.contentWidth} padding={geometry.padding}
      layerClassName={`gs-layer--menu gs-layer--motion-menu ${layerClassName}`.trim()} contentRole="menu"
      onGeometry={markMeasured}
      suspendRefraction={false}
      refractionQuality={refractionQuality}
      plateMotion={{
        initial: collapsed,
        animate: expanded,
        exit: { ...collapsed, transition: reduced ? { duration: exitFade, ease: 'easeIn' } : closeEase },
        transition: reduced ? { duration: fade, ease: 'easeOut' } : { ...openSpring, opacity: { duration: 0.1 }, layout: positionSpring },
        layout: reduced ? undefined : 'position',
        onUpdate: reduced ? undefined : trackMaterial,
        onAnimationComplete: () => {
          if (present) {
            setContentVisible(true)
            setRefractionQuality('full')
          }
        },
        style: { ...surfaceMotion, opacity: plateOpacity }
      }}
      tintMotion={{
        layout: reduced ? undefined : 'position',
        transition: { layout: positionSpring },
        style: { ...surfaceMotion, opacity: plateOpacity }
      }}
      faceMotion={{
        style: { ...surfaceMotion, opacity: faceOpacity },
        transition: { layout: positionSpring },
        layout: reduced ? undefined : 'position'
      }}>
      <LayoutGroup id={group}>
        <div ref={bindList} className="animated-menu-items" data-menu-tree={tree} tabIndex={-1}
          data-menu-reduced={reduced ? '' : undefined}
          style={geometry.contentMaxHeight === undefined ? undefined : { maxHeight: geometry.contentMaxHeight, overflowY: 'auto' }}
          data-exiting={present ? undefined : ''} aria-hidden={present ? undefined : true}
          onKeyDown={onKeyDown} onContextMenu={(event) => event.preventDefault()}>
          {items.map((item, index) => {
            const Icon = item.icon
            return <button key={item.key} type="button" role="menuitem" tabIndex={-1}
              ref={(row) => { if (row) rows.current.set(item.key, row); else rows.current.delete(item.key) }}
              disabled={item.disabled || !present} className={`context-item${item.danger ? ' danger' : ''}`}
              aria-haspopup={item.submenu ? 'menu' : undefined}
              aria-expanded={item.submenu ? submenu?.key === item.key : undefined}
              onFocus={() => {
                setActive(item.key)
                setSubmenu((current) => current?.key === item.key ? current : null)
              }}
              onPointerEnter={(event) => {
                if (event.pointerType === 'touch' || item.disabled) return
                setActive(item.key)
                if (item.submenu) openSubmenu(item, false)
                else setSubmenu(null)
              }}
              onClick={() => run(item)}>
              {item.key === active && <motion.span className="animated-menu-highlight" aria-hidden="true"
                layoutId={reduced ? undefined : 'highlight'} style={{ borderRadius: 'max(calc(var(--gs-radius, 32px) * 0.55), calc(var(--gs-radius, 32px) - 6px))' }} transition={highlightSpring} />}
              <span className="animated-menu-label"
                style={reduced ? undefined : ({ '--menu-stagger': `${Math.min(index, 6) * 6}ms` } as CSSProperties)}>
                {Icon && <Icon size={15} aria-hidden="true" />}{item.label}
                {item.submenu && <ChevronRight size={14} className="animated-menu-chevron" aria-hidden="true" />}
              </span>
            </button>
          })}
        </div>
      </LayoutGroup>
    </GlassSurface>
    <AnimatePresence propagate>
      {present && submenu && childItems?.length && <MenuSurface key={submenu.key} placement={submenu.placement}
        items={childItems} tree={tree} onSelect={onSelect} onClose={(restoreFocus) => {
          if (restoreFocus) rows.current.get(submenu.key)?.focus({ preventScroll: true })
          setSubmenu(null)
        }} />}
    </AnimatePresence>
  </>
}
