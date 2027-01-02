import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CalendarCheck2, Maximize2, Plus, Undo2 } from 'lucide-react'
import type { EventGroup, Quadrant, QuadrantEvent } from '../../../shared/types'
import { DEFAULT_MONEY_CONFIG, isEventBilledOn } from '../../../shared/money'
import { dateKey } from '../../../shared/dateKey'
import {
  commitmentGraceEndDate,
  commitmentToday,
  findOpenCommitmentForCard,
  type Commitment
} from '../../../shared/commitments'
import type { ContextMenuState } from '../components/ContextMenu'
import { ElasticTabs } from '../components/dawn/ElasticTabs'
import QuadrantList from '../components/QuadrantList'
import ResponsiveLabel from '../components/ResponsiveLabel'
import type { FullscreenOrigin } from '../components/glass/FullscreenMorph'
import QuadrantCostBubble from '../components/money/QuadrantCostBubble'
import { previewMove } from '../lib/eventRules'
import { quadrantEventRect, rectsOverlap } from '../lib/quadrantSync'
import { forgetPhotoUrl, removePhoto } from '../lib/photoStore'
import { DOUBLE_TAP_MS } from '../lib/gestures'
import { MOTION_EASE, MOTION_SETTLE_MS } from '../lib/motion'
import { isMobileViewport, MOBILE_BREAKPOINT } from '../lib/responsiveLayout'
import {
  DEFAULT_WORLD_BOUNDS,
  EVENT_HEIGHT_UNITS,
  MIN_ZOOM,
  QUADRANT_META,
  QUADRANT_ORDER,
  UNIT,
  autoEventWidth,
  boundsForEvents,
  clampCanvasView,
  clampEventToQuadrant,
  clampZoom,
  fitBounds,
  layoutCanvasGroups,
  minCanvasZoom,
  quadrantOfWorldPoint,
  screenToWorldX,
  screenToWorldY,
  shouldClearDragOnPointerLeave,
  zoomAt,
  type BoardCard,
  type ViewState
} from '../lib/quadrantMath'
import { useCanvasGestures, type GestureContext } from '../hooks/useCanvasGestures'
import { useQuadrantViewMode, type QuadrantViewMode } from '../hooks/useQuadrantViewMode'
import { useAppStore } from '../state/appStore'
import { useTutorialStore } from '../state/tutorialStore'
import {
  TUTORIAL_EVENT_CET1_ID,
  TUTORIAL_EVENT_CET2_ID,
  TUTORIAL_EVENT_HW_ID
} from '../lib/tutorialFixtures'
import { useThemeStore } from '../lib/themeSettings'
import QuadrantCanvasStage from './quadrant/QuadrantCanvasStage'
import QuadrantDialogs from './quadrant/QuadrantDialogs'
import {
  centeredOn,
  readCamera,
  saveCamera,
  worldCamera,
  type AnchorDragState,
  type AnchorPreviewState,
  type Camera,
  type DragState,
  type EditingState,
  type GroupDrop,
  type GroupDropTarget,
  type PreviewState,
  type ViewportSize
} from './quadrant/quadrantGeometry'
import {
  ANCHOR_DWELL_MS,
  CANVAS_COLORS,
  COMPASS_LABELS,
  EMPTY_GROUPS,
  GROUP_DWELL_MS,
  LIGHT_CANVAS_COLORS,
  LIGHT_LIST_COLORS,
  LIST_COLORS,
  OVERVIEW_MARKER_ZOOM
} from './quadrant/quadrantPalette'
import { useQuadrantCanvasDraw } from './quadrant/useQuadrantCanvasDraw'
import { useQuadrantPhotos } from './quadrant/useQuadrantPhotos'

export default memo(function QuadrantPage({ active = true }: { active?: boolean } = {}): JSX.Element {
  const theme = useThemeStore((s) => s.resolved)
  const lightStyle = useThemeStore((s) => s.lightStyle)
  const events = useAppStore((s) => s.data.events)
  const commitments = useAppStore((s) => s.data.commitments)
  const quadrantCardToOpen = useAppStore((s) => s.quadrantCardToOpen)
  const clearQuadrantCardToOpen = useAppStore((s) => s.clearQuadrantCardToOpen)
  const recoveryMode = useAppStore((s) => s.recoveryMode)
  const groups = useAppStore((s) => s.data.eventGroups ?? EMPTY_GROUPS)
  const savedBounds = useAppStore((s) => s.data.canvasBounds)
  const createEmptyEventGroup = useAppStore((s) => s.createEmptyEventGroup)
  const createEventGroupWithEvents = useAppStore((s) => s.createEventGroupWithEvents)
  const deleteEventGroup = useAppStore((s) => s.deleteEventGroup)
  const assignEventToGroup = useAppStore((s) => s.assignEventToGroup)
  const moveEventGroup = useAppStore((s) => s.moveEventGroup)
  const moveEventGroupById = useAppStore((s) => s.moveEventGroupById)
  const moveEventGroupAnchor = useAppStore((s) => s.moveEventGroupAnchor)
  const moveEventToQuadrant = useAppStore((s) => s.moveEventToQuadrant)
  const renameEventGroup = useAppStore((s) => s.renameEventGroup)
  const addEvent = useAppStore((s) => s.addEvent)
  const updateEvent = useAppStore((s) => s.updateEvent)
  const deleteEvent = useAppStore((s) => s.deleteEvent)
  const moveEvent = useAppStore((s) => s.moveEvent)
  const duplicateEvent = useAppStore((s) => s.duplicateEvent)
  const copyEvent = useAppStore((s) => s.copyEvent)
  const cutEvent = useAppStore((s) => s.cutEvent)
  const pasteEvent = useAppStore((s) => s.pasteEvent)
  const completeQuadrantEvent = useAppStore((s) => s.completeQuadrantEvent)
  const openPlannerTarget = useAppStore((s) => s.openPlannerTarget)
  const pushUndo = useAppStore((s) => s.pushUndo)
  const money = useAppStore((s) => s.data.money)
  const moneyEnabled = money?.enabled === true

  const viewportRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const panRef = useRef<{ startX: number; startY: number; startView: ViewState } | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const dragPreviewRef = useRef<PreviewState | null>(null)
  const anchorDragRef = useRef<AnchorDragState | null>(null)
  const anchorPreviewRef = useRef<AnchorPreviewState | null>(null)
  const lastGroupLongPressRef = useRef(0)
  const hoverRef = useRef<{ clientX: number; clientY: number } | null>(null)
  const viewRef = useRef<ViewState>({ zoom: 1, panX: 0, panY: 0 })
  const targetZoomRef = useRef(1)
  const zoomAnchorRef = useRef<{ x: number; y: number } | null>(null)
  const zoomAnimRef = useRef<number | null>(null)
  const panAnimRef = useRef<number | null>(null)
  const panLastRef = useRef<{ x: number; y: number; t: number } | null>(null)
  const panVelRef = useRef({ x: 0, y: 0 })
  const touchPointsRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ distance: number; x: number; y: number; view: ViewState } | null>(null)
  const lastPointerTypeRef = useRef<string>('mouse')
  const eventsRef = useRef<QuadrantEvent[]>(events)
  eventsRef.current = events

  const anchorPositions = useMemo(
    () => groups.map((group) => ({ x: group.anchorX, y: group.anchorY, width: 8 })),
    [groups]
  )
  const bounds = useMemo(
    () =>
      boundsForEvents(
        [...events, ...anchorPositions],
        savedBounds
          ? {
              minX: Math.min(DEFAULT_WORLD_BOUNDS.minX, savedBounds.minX),
              maxX: Math.max(DEFAULT_WORLD_BOUNDS.maxX, savedBounds.maxX),
              minY: Math.min(DEFAULT_WORLD_BOUNDS.minY, savedBounds.minY),
              maxY: Math.max(DEFAULT_WORLD_BOUNDS.maxY, savedBounds.maxY)
            }
          : DEFAULT_WORLD_BOUNDS
      ),
    [events, anchorPositions, savedBounds]
  )
  const overviewBounds = useMemo(() => {
    const items = [...events, ...anchorPositions]
    if (items.length === 0) return bounds
    const x = items[0].x
    return boundsForEvents(items, { ...bounds, minX: x, maxX: x })
  }, [events, anchorPositions, bounds])

  const [view, setView] = useState<ViewState>({ zoom: 1, panX: 0, panY: 0 })
  const { pageRef, viewMode, showView, stopViewMotion } = useQuadrantViewMode()
  const listScrollPosition = useRef(0)
  const [hasPreviousView, setHasPreviousView] = useState(false)
  const [isOverview, setIsOverview] = useState(false)
  const [groupDialogId, setGroupDialogId] = useState<string | null>(null)
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null)
  const [deleteGroupPendingId, setDeleteGroupPendingId] = useState<string | null>(null)
  const [revealedMemberId, setRevealedMemberId] = useState<string | null>(null)
  const [groupDropTarget, setGroupDropTarget] = useState<GroupDropTarget | null>(null)
  const [anchorDragPreview, setAnchorDragPreview] = useState<AnchorPreviewState | null>(null)
  const [crossGroup, setCrossGroup] = useState<GroupDrop | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [editing, setEditing] = useState<EditingState | null>(null)
  const [createDraft, setCreateDraft] = useState<{
    quadrant: Quadrant
    x: number
    y: number
    fromToolbar?: boolean
  } | null>(null)
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const menuRef = useRef<ContextMenuState | null>(menu)
  menuRef.current = menu
  const [detailId, setDetailId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [deletePendingId, setDeletePendingId] = useState<string | null>(null)
  const [bindingId, setBindingId] = useState<string | null>(null)
  const [completing, setCompleting] = useState<Commitment | null>(null)
  const [billingId, setBillingId] = useState<string | null>(null)
  const [dragPreview, setDragPreview] = useState<PreviewState | null>(null)
  const [tick, setTick] = useState(0)
  const [expandedCanvasGroups, setExpandedCanvasGroups] = useState<Set<string>>(() => new Set())
  const toggleCanvasGroup = useCallback((quadrant: Quadrant, groupId: string): void => {
    const key = `${quadrant}:${groupId}`
    setExpandedCanvasGroups((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])
  const [viewer, setViewer] = useState<{
    eventId: string
    index: number
    origin: FullscreenOrigin
  } | null>(null)

  const clickTimerRef = useRef<number | null>(null)
  const previousViewsRef = useRef<Array<{ camera: Camera; overview: boolean }>>([])
  const groupHoverTimerRef = useRef<number | null>(null)
  const groupCandidateRef = useRef<{ target: GroupDropTarget; x: number; y: number } | null>(null)
  const groupDropTargetRef = useRef<GroupDropTarget | null>(null)
  const edgeFrameRef = useRef<number | null>(null)
  const dragPreviewRafRef = useRef<number | null>(null)
  const anchorPreviewRafRef = useRef<number | null>(null)
  const dragPointerRef = useRef<{ x: number; y: number } | null>(null)
  const groupTriggerRef = useRef<HTMLElement | null>(null)
  const crossTriggerRef = useRef<HTMLElement | null>(null)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const sizeRef = useRef<ViewportSize>({ width: 0, height: 0 })
  const eventLayerRef = useRef<HTMLDivElement>(null)
  const compassRefs = useRef<Record<Quadrant, HTMLDivElement | null>>({ 1: null, 2: null, 3: null, 4: null })
  const saveCameraTimerRef = useRef<number | null>(null)
  const drawCanvasRef = useRef<(v?: ViewState, p?: PreviewState | null) => void>(() => undefined)
  const billingIdRef = useRef<string | null>(billingId)
  billingIdRef.current = billingId
  const isOverviewRef = useRef(isOverview)
  isOverviewRef.current = isOverview
  const localCameraRef = useRef<Camera | null>(null)
  const lastDragEnd = useRef(0)

  const {
    fileInputRef,
    photosOpen,
    photoBusy,
    photoFailedId,
    startAddPhoto,
    onPickPhotos,
    removeEventPhoto,
    togglePhotos,
    canAddPhotoTo
  } = useQuadrantPhotos({
    events,
    eventsRef,
    viewRef,
    updateEvent,
    setSelectedId,
    setViewer
  })

  const { cards: boardCards, expandedHeaders } = useMemo(
    () => layoutCanvasGroups(events, groups, revealedMemberId, expandedCanvasGroups),
    [events, groups, revealedMemberId, expandedCanvasGroups]
  )

  const scheduleSaveCamera = useCallback((next: ViewState): void => {
    const currentSize = sizeRef.current
    if (currentSize.width <= 0) return
    localCameraRef.current = worldCamera(next, currentSize)
    if (saveCameraTimerRef.current !== null) window.clearTimeout(saveCameraTimerRef.current)
    saveCameraTimerRef.current = window.setTimeout(() => {
      saveCameraTimerRef.current = null
      saveCamera(localCameraRef.current)
    }, 350)
  }, [])

  const applyView = useCallback(
    (next: ViewState, commit = false): void => {
      const prev = viewRef.current
      viewRef.current = next
      if (eventLayerRef.current) {
        eventLayerRef.current.style.transform = `translate3d(${next.panX}px, ${next.panY}px, 0) scale(${next.zoom})`
      }
      const { width, height } = sizeRef.current
      for (const q of QUADRANT_ORDER) {
        const el = compassRefs.current[q]
        if (!el) continue
        const { corner } = QUADRANT_META[q]
        const horizontal = corner.endsWith('left') ? next.panX : width - next.panX
        const vertical = corner.startsWith('top') ? next.panY : height - next.panY
        el.style.display = horizontal > 100 && vertical > 30 ? '' : 'none'
      }
      drawCanvasRef.current(next, dragPreviewRef.current)
      scheduleSaveCamera(next)

      const overviewThresholdCrossed =
        (prev.zoom < OVERVIEW_MARKER_ZOOM) !== (next.zoom < OVERVIEW_MARKER_ZOOM)
      if (
        commit ||
        billingIdRef.current !== null ||
        isOverviewRef.current ||
        overviewThresholdCrossed ||
        next.zoom < OVERVIEW_MARKER_ZOOM
      ) {
        setView(next)
      }
    },
    [scheduleSaveCamera]
  )

  const commitView = useCallback((): void => {
    setView((current) => {
      const latest = viewRef.current
      if (
        current.panX === latest.panX &&
        current.panY === latest.panY &&
        current.zoom === latest.zoom
      ) {
        return current
      }
      return latest
    })
  }, [])

  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const update = (): void => {
      const nextSize = { width: el.clientWidth, height: el.clientHeight }
      if (nextSize.width <= 0 || nextSize.height <= 0) return
      const oldSize = sizeRef.current
      const firstLayout = !localCameraRef.current
      if (firstLayout) localCameraRef.current = readCamera()
      sizeRef.current = nextSize
      setSize((current) =>
        current.width === nextSize.width && current.height === nextSize.height ? current : nextSize
      )
      const proposed = isOverview
        ? fitBounds(overviewBounds, nextSize.width, nextSize.height, 0)
        : centeredOn(
            firstLayout ? localCameraRef.current! : worldCamera(viewRef.current, oldSize),
            nextSize
          )
      const next = clampCanvasView(proposed, nextSize.width, nextSize.height, bounds)
      if (firstLayout || isOverview) targetZoomRef.current = next.zoom
      applyView(next, true)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [viewMode, isOverview, bounds, overviewBounds, applyView])

  useEffect(() => {
    if (size.width <= 0 || viewMode !== 'canvas') return
    scheduleSaveCamera(viewRef.current)
  }, [view, size, viewMode, scheduleSaveCamera])

  const stopCameraMotion = useCallback((): void => {
    const hadMotion = zoomAnimRef.current !== null || panAnimRef.current !== null
    if (zoomAnimRef.current !== null) cancelAnimationFrame(zoomAnimRef.current)
    if (panAnimRef.current !== null) cancelAnimationFrame(panAnimRef.current)
    zoomAnimRef.current = null
    panAnimRef.current = null
    targetZoomRef.current = viewRef.current.zoom
    if (hadMotion) commitView()
  }, [commitView])

  const startZoomAnim = useCallback(() => {
    if (zoomAnimRef.current !== null) return
    const zoomFrame = (nextZoom: number, commit = false): void => {
      const current = viewRef.current
      const anchor = zoomAnchorRef.current
      const { width, height } = sizeRef.current
      const minZoom = minCanvasZoom(bounds, width, height)
      const next = anchor
        ? zoomAt(anchor.x, anchor.y, nextZoom, current, minZoom)
        : { ...current, zoom: clampZoom(nextZoom, minZoom) }
      applyView(clampCanvasView(next, width, height, bounds), commit)
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      zoomFrame(targetZoomRef.current, true)
      return
    }
    const step = (): void => {
      const target = targetZoomRef.current
      const difference = target - viewRef.current.zoom
      const settled = Math.abs(difference) < target * 0.001
      zoomFrame(settled ? target : viewRef.current.zoom + difference * 0.22, settled)
      if (!settled) zoomAnimRef.current = requestAnimationFrame(step)
      else zoomAnimRef.current = null
    }
    zoomAnimRef.current = requestAnimationFrame(step)
  }, [applyView, bounds])

  const startPanInertia = useCallback(() => {
    if (panAnimRef.current !== null) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let last = performance.now()
    const step = (now: number): void => {
      const dt = Math.min(64, now - last)
      last = now
      const el = viewportRef.current
      const current = viewRef.current
      if (el && dt > 0) {
        const v = panVelRef.current
        const next = clampCanvasView(
          { ...current, panX: current.panX + v.x * dt, panY: current.panY + v.y * dt },
          el.clientWidth,
          el.clientHeight,
          bounds
        )
        const damping = Math.exp(-dt / 140)
        v.x *= damping
        v.y *= damping
        const done = Math.hypot(v.x, v.y) < 0.04
        applyView(next, done)
        if (done) {
          panAnimRef.current = null
          return
        }
      } else if (Math.hypot(panVelRef.current.x, panVelRef.current.y) < 0.04) {
        panAnimRef.current = null
        commitView()
        return
      }
      panAnimRef.current = requestAnimationFrame(step)
    }
    panAnimRef.current = requestAnimationFrame(step)
  }, [applyView, bounds, commitView])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      if (dragRef.current) return
      const rect = el.getBoundingClientRect()
      const x = e.clientX - rect.left - el.clientLeft
      const y = e.clientY - rect.top - el.clientTop
      const delta = Math.abs(e.deltaY)
      const steps = Math.min(4, Math.max(0.25, delta / 100))
      const factor = e.deltaY < 0 ? Math.pow(1.12, steps) : Math.pow(1 / 1.12, steps)
      if (panAnimRef.current !== null) stopCameraMotion()
      setIsOverview(false)
      const minimum = minCanvasZoom(bounds, el.clientWidth, el.clientHeight)
      targetZoomRef.current = clampZoom(targetZoomRef.current * factor, minimum)
      zoomAnchorRef.current = { x, y }
      startZoomAnim()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [viewMode, bounds, startZoomAnim, stopCameraMotion])

  useEffect(() => {
    return () => {
      stopCameraMotion()
      if (groupHoverTimerRef.current !== null) window.clearTimeout(groupHoverTimerRef.current)
      if (edgeFrameRef.current !== null) cancelAnimationFrame(edgeFrameRef.current)
      if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current)
      if (saveCameraTimerRef.current !== null) window.clearTimeout(saveCameraTimerRef.current)
      saveCamera(localCameraRef.current)
    }
  }, [stopCameraMotion])

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setTick((t) => t + 1), 60_000)
    return () => window.clearInterval(timer)
  }, [active])

  const clearGroupTarget = useCallback((): void => {
    if (groupHoverTimerRef.current !== null) window.clearTimeout(groupHoverTimerRef.current)
    groupHoverTimerRef.current = null
    groupCandidateRef.current = null
    groupDropTargetRef.current = null
    setGroupDropTarget(null)
  }, [])

  const clearDragState = useCallback((): void => {
    clearGroupTarget()
    if (edgeFrameRef.current !== null) cancelAnimationFrame(edgeFrameRef.current)
    edgeFrameRef.current = null
    if (dragPreviewRafRef.current !== null) cancelAnimationFrame(dragPreviewRafRef.current)
    dragPreviewRafRef.current = null
    if (anchorPreviewRafRef.current !== null) cancelAnimationFrame(anchorPreviewRafRef.current)
    anchorPreviewRafRef.current = null
    dragPointerRef.current = null
    panRef.current = null
    dragRef.current = null
    dragPreviewRef.current = null
    anchorDragRef.current = null
    anchorPreviewRef.current = null
    setDragPreview(null)
    setAnchorDragPreview(null)
  }, [clearGroupTarget])

  const openEditById = useCallback((id: string): void => {
    const ev = eventsRef.current.find((e) => e.id === id)
    if (!ev) return
    setEditing({ mode: 'edit', id: ev.id, text: ev.text, quadrant: ev.quadrant, x: ev.x, y: ev.y })
  }, [])

  useEffect(() => {
    if (!active) setMenu(null)
  }, [active])

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return
      }
      if (!e.ctrlKey || e.altKey || e.shiftKey) return
      const key = e.key.toLowerCase()
      if (key === 'c' || key === 'x') {
        const id = selectedId ?? menu?.eventId
        if (!id) return
        e.preventDefault()
        if (key === 'c') copyEvent(id)
        else {
          cutEvent(id)
          if (selectedId === id) setSelectedId(null)
        }
      } else if (key === 'v') {
        e.preventDefault()
        const hover = hoverRef.current
        const rect = viewportRef.current?.getBoundingClientRect()
        if (hover && rect) {
          pasteEvent(
            viewRef.current,
            screenToWorldX(hover.clientX - rect.left, viewRef.current),
            screenToWorldY(hover.clientY - rect.top, viewRef.current)
          )
        } else {
          pasteEvent(viewRef.current)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, selectedId, menu?.eventId, copyEvent, cutEvent, pasteEvent])

  const drawCanvas = useQuadrantCanvasDraw({ canvasRef, dragRef, view, size, bounds, dragPreview, theme, lightStyle })
  drawCanvasRef.current = drawCanvas

  const clientToViewport = (clientX: number, clientY: number): { x: number; y: number } => {
    const el = viewportRef.current
    if (!el) return { x: 0, y: 0 }
    const rect = el.getBoundingClientRect()
    return { x: clientX - rect.left - el.clientLeft, y: clientY - rect.top - el.clientTop }
  }

  const beginPinch = (): void => {
    const [a, b] = [...touchPointsRef.current.values()]
    if (!a || !b) return
    const midpoint = clientToViewport((a.x + b.x) / 2, (a.y + b.y) / 2)
    setIsOverview(false)
    panRef.current = null
    pinchRef.current = {
      ...midpoint,
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      view: viewRef.current
    }
  }

  const applyPan = useCallback(
    (clientX: number, clientY: number): void => {
      const pan = panRef.current
      const rect = viewportRef.current?.getBoundingClientRect()
      if (!pan || !rect) return
      const next = clampCanvasView(
        {
          ...pan.startView,
          panX: pan.startView.panX + (clientX - pan.startX),
          panY: pan.startView.panY + (clientY - pan.startY)
        },
        rect.width,
        rect.height,
        bounds
      )
      applyView(next)
      const now = performance.now()
      const last = panLastRef.current
      if (last && now > last.t) {
        panVelRef.current = {
          x: (clientX - last.x) / (now - last.t),
          y: (clientY - last.y) / (now - last.t)
        }
      }
      panLastRef.current = { x: clientX, y: clientY, t: now }
    },
    [applyView, bounds]
  )

  const dragTargetAt = (x: number, y: number, source: BoardCard): GroupDropTarget | null => {
    const hit = document.elementFromPoint(x, y)
    const anchor = hit?.closest<HTMLElement>('.quadrant-group-anchor[data-group-id]')
    const anchorId = anchor?.dataset.groupId
    if (anchor && anchorId && source.group?.id !== anchorId) return { kind: 'group', id: anchorId }
    const target = hit?.closest<HTMLElement>('.event-card[data-event-id]')
    const id = target?.dataset.eventId
    if (
      !target ||
      !id ||
      id === source.event.id ||
      (source.group && target.dataset.groupId === source.group.id)
    ) {
      return null
    }
    const box = target.getBoundingClientRect()
    if (
      Math.abs(x - (box.left + box.right) / 2) > box.width * 0.3 ||
      Math.abs(y - (box.top + box.bottom) / 2) > box.height * 0.32
    ) {
      return null
    }
    return { kind: 'event', id }
  }

  const settleGroupTarget = (target: GroupDropTarget | null, x: number, y: number): void => {
    const candidate = groupCandidateRef.current
    const sameTarget =
      target &&
      candidate &&
      candidate.target.kind === target.kind &&
      candidate.target.id === target.id
    const current = groupDropTargetRef.current
    const alreadyArmed =
      target && current && current.kind === target.kind && current.id === target.id
    if (sameTarget && (alreadyArmed || Math.hypot(x - candidate.x, y - candidate.y) < 8)) return
    if (candidate) clearGroupTarget()
    if (!target) return
    groupCandidateRef.current = { target, x, y }
    groupHoverTimerRef.current = window.setTimeout(() => {
      groupHoverTimerRef.current = null
      groupDropTargetRef.current = target
      setGroupDropTarget(target)
    }, target.kind === 'group' ? ANCHOR_DWELL_MS : GROUP_DWELL_MS)
  }

  const updateAnchorDragAt = (drag: AnchorDragState, clientX: number, clientY: number): void => {
    const local = clientToViewport(clientX, clientY)
    const currentView = viewRef.current
    const x = screenToWorldX(local.x, currentView)
    const y = screenToWorldY(local.y, currentView)
    const temp: QuadrantEvent = {
      id: drag.group.id,
      text: drag.group.name,
      remark: '',
      quadrant: drag.group.anchorQuadrant,
      x: drag.group.anchorX,
      y: drag.group.anchorY,
      width: 8,
      createdAt: ''
    }
    const next = previewMove(temp, x, y, drag.grabOffsetX, drag.grabOffsetY, currentView)
    const preview: AnchorPreviewState = {
      groupId: drag.group.id,
      quadrant: next.quadrant,
      x: next.x,
      y: next.y,
      floatingX: x - drag.grabOffsetX,
      floatingY: y - drag.grabOffsetY
    }
    anchorPreviewRef.current = preview
    if (anchorPreviewRafRef.current === null) {
      anchorPreviewRafRef.current = requestAnimationFrame(() => {
        anchorPreviewRafRef.current = null
        if (anchorPreviewRef.current) setAnchorDragPreview(anchorPreviewRef.current)
      })
    }
  }

  const updateDragAt = (drag: DragState, clientX: number, clientY: number): void => {
    const local = clientToViewport(clientX, clientY)
    const currentView = viewRef.current
    const x = screenToWorldX(local.x, currentView)
    const y = screenToWorldY(local.y, currentView)
    const next = previewMove(drag.card.display, x, y, drag.grabOffsetX, drag.grabOffsetY, currentView)
    const preview = {
      id: next.id,
      quadrant: next.quadrant,
      x: next.x,
      y: next.y,
      floatingX: x - drag.grabOffsetX,
      floatingY: y - drag.grabOffsetY,
      widthPx: drag.widthPx,
      heightPx: drag.heightPx
    }
    dragPreviewRef.current = preview
    if (dragPreviewRafRef.current === null) {
      dragPreviewRafRef.current = requestAnimationFrame(() => {
        dragPreviewRafRef.current = null
        if (dragPreviewRef.current) setDragPreview(dragPreviewRef.current)
      })
    }
    const { group, event } = drag.card
    if (group?.anchorQuadrant === event.quadrant && !drag.card.expandedMember) return
    settleGroupTarget(dragTargetAt(clientX, clientY, drag.card), clientX, clientY)
  }

  const queueEdgePan = (): void => {
    if (edgeFrameRef.current !== null) return
    let lastTime = performance.now()
    const step = (now: number): void => {
      edgeFrameRef.current = null
      const drag = dragRef.current
      const anchorDrag = anchorDragRef.current
      const pointer = dragPointerRef.current
      if ((!drag && !anchorDrag) || !pointer || document.hidden) return
      const { x, y } = clientToViewport(pointer.x, pointer.y)
      const { width, height } = sizeRef.current
      if (x < 0 || y < 0 || x > width || y > height) return
      const edge = 28
      const speed = (position: number, span: number): number =>
        (Math.max(0, edge - position) - Math.max(0, edge - (span - position))) * 0.38
      const vx = speed(x, width)
      const vy = speed(y, height)
      if (vx === 0 && vy === 0) return
      const frames = Math.min(32, Math.max(0, now - lastTime)) / (1000 / 60)
      lastTime = now
      const current = viewRef.current
      applyView({ ...current, panX: current.panX + vx * frames, panY: current.panY + vy * frames })
      if (drag) updateDragAt(drag, pointer.x, pointer.y)
      else if (anchorDrag) updateAnchorDragAt(anchorDrag, pointer.x, pointer.y)
      edgeFrameRef.current = requestAnimationFrame(step)
    }
    edgeFrameRef.current = requestAnimationFrame(step)
  }

  const animatePlacement = (preview: PreviewState): void => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const dx = (preview.floatingX - preview.x) * UNIT
    const dy = (preview.y - preview.floatingY) * UNIT
    if (Math.abs(dx) + Math.abs(dy) < 1) return
    requestAnimationFrame(() => {
      const card = viewportRef.current?.querySelector(
        `.event-card[data-event-id="${CSS.escape(preview.id)}"]`
      )
      card?.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: MOTION_SETTLE_MS,
        easing: MOTION_EASE
      })
    })
  }

  const canvasCardElement = (id: string): HTMLElement | null =>
    viewportRef.current?.querySelector(`.event-card[data-event-id="${CSS.escape(id)}"]`) ?? null

  const openGroup = (groupId: string, target?: HTMLElement | null): void => {
    groupTriggerRef.current =
      target ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    setGroupDialogId(groupId)
  }

  const openInlineCreate = (clientX: number, clientY: number): void => {
    const local = clientToViewport(clientX, clientY)
    const x = screenToWorldX(local.x, viewRef.current)
    const y = screenToWorldY(local.y, viewRef.current)
    const draft = { x, y, quadrant: quadrantOfWorldPoint(x, y) }
    if (viewRef.current.zoom < 0.45) setCreateDraft(draft)
    else setEditing({ mode: 'create', text: '', ...draft })
  }

  const handleGroupDrop = (event: QuadrantEvent, target: QuadrantEvent): void => {
    if (event.groupId && event.groupId === target.groupId) return
    if (event.quadrant !== target.quadrant) {
      crossTriggerRef.current =
        canvasCardElement(event.id) ?? (document.activeElement as HTMLElement | null)
      setCrossGroup({
        eventId: event.id,
        targetId: target.id,
        targetGroupId: target.groupId,
        sourceQuadrant: event.quadrant,
        targetQuadrant: target.quadrant
      })
      return
    }
    if (target.groupId) assignEventToGroup(event.id, target.groupId)
    else {
      createEventGroupWithEvents(
        {
          name: target.text,
          anchorQuadrant: target.quadrant,
          anchorX: target.x,
          anchorY: target.y
        },
        [target.id, event.id]
      )
    }
  }

  const gestures = useCanvasGestures({
    requiresLongPress: false,
    isEnabled: (e) => !(menuRef.current && e.button === 0),
    resolveHit: (e) => {
      const target = e.target as Element | null
      const anchor = target?.closest('.quadrant-group-anchor[data-group-anchor-id]') as HTMLElement | null
      const anchorId = anchor?.dataset.groupAnchorId
      if (anchor && anchorId) return { kind: 'item', id: `group:${anchorId}` }
      const card = target?.closest('.event-card') as HTMLElement | null
      const id = card?.dataset.eventId
      if (!card || !id) return { kind: 'canvas' }
      return { kind: 'item', id }
    },
    onDragStart: (ctx: GestureContext) => {
      if (ctx.hit.kind === 'item') {
        if (ctx.hit.id?.startsWith('group:')) {
          const groupId = ctx.hit.id.slice(6)
          const group = groups.find((item) => item.id === groupId)
          if (!group) return
          const start = clientToViewport(ctx.start.x, ctx.start.y)
          const anchorDrag: AnchorDragState = {
            group,
            grabOffsetX: screenToWorldX(start.x, viewRef.current) - group.anchorX,
            grabOffsetY: screenToWorldY(start.y, viewRef.current) - group.anchorY
          }
          anchorDragRef.current = anchorDrag
          dragPointerRef.current = ctx.current
          setIsOverview(false)
          updateAnchorDragAt(anchorDrag, ctx.current.x, ctx.current.y)
          queueEdgePan()
          return
        }
        const card = boardCards.find((item) => item.event.id === ctx.hit.id)
        if (!card) return
        const start = clientToViewport(ctx.start.x, ctx.start.y)
        const cardEl = canvasCardElement(card.event.id)
        const widthPx =
          cardEl && cardEl.offsetWidth > 0
            ? cardEl.offsetWidth
            : autoEventWidth(card.display.text, Boolean(card.display.categoryId)) * UNIT
        const heightPx = cardEl && cardEl.offsetHeight > 0 ? cardEl.offsetHeight : undefined
        const measuredCard = {
          ...card,
          display: { ...card.display, width: widthPx / UNIT }
        }
        const drag: DragState = {
          card: measuredCard,
          grabOffsetX: screenToWorldX(start.x, viewRef.current) - card.display.x,
          grabOffsetY: screenToWorldY(start.y, viewRef.current) - card.display.y,
          widthPx,
          heightPx
        }
        dragRef.current = drag
        dragPointerRef.current = ctx.current
        setIsOverview(false)
        setSelectedId(card.event.id)
        updateDragAt(drag, ctx.current.x, ctx.current.y)
        queueEdgePan()
        return
      }
      const mousePan = ctx.pointerType === 'mouse' && (ctx.button === 1 || ctx.ctrlKey)
      if (ctx.pointerType === 'mouse' && !mousePan) return
      setIsOverview(false)
      stopCameraMotion()
      panRef.current = { startX: ctx.start.x, startY: ctx.start.y, startView: viewRef.current }
      panLastRef.current = { x: ctx.start.x, y: ctx.start.y, t: performance.now() }
      panVelRef.current = { x: 0, y: 0 }
    },
    onDragMove: (ctx: GestureContext) => {
      if (panRef.current) applyPan(ctx.current.x, ctx.current.y)
      const anchorDrag = anchorDragRef.current
      if (anchorDrag) {
        dragPointerRef.current = ctx.current
        updateAnchorDragAt(anchorDrag, ctx.current.x, ctx.current.y)
        queueEdgePan()
        return
      }
      const drag = dragRef.current
      if (!drag) return
      dragPointerRef.current = ctx.current
      updateDragAt(drag, ctx.current.x, ctx.current.y)
      queueEdgePan()
    },
    onDragEnd: (ctx: GestureContext) => {
      const wasPanning = panRef.current !== null
      const anchorDrag = anchorDragRef.current
      if (anchorDrag) updateAnchorDragAt(anchorDrag, ctx.current.x, ctx.current.y)
      const anchorPreview = anchorPreviewRef.current
      const drag = dragRef.current
      if (drag) updateDragAt(drag, ctx.current.x, ctx.current.y)
      const preview = dragPreviewRef.current
      const target = groupDropTargetRef.current
      clearDragState()
      lastDragEnd.current = performance.now()
      if (wasPanning && Math.hypot(panVelRef.current.x, panVelRef.current.y) > 0.05) {
        startPanInertia()
      }
      if (anchorDrag && anchorPreview) {
        if (
          anchorPreview.x !== anchorDrag.group.anchorX ||
          anchorPreview.y !== anchorDrag.group.anchorY ||
          anchorPreview.quadrant !== anchorDrag.group.anchorQuadrant
        ) {
          moveEventGroupById(anchorDrag.group.id, anchorPreview.quadrant, {
            x: anchorPreview.x,
            y: anchorPreview.y
          })
        }
        return
      }
      if (!drag || !preview) return
      const { event, group, display } = drag.card
      const current = eventsRef.current.find((item) => item.id === event.id)
      if (!current || current.groupId !== event.groupId || current.quadrant !== event.quadrant) return
      if (target?.kind === 'group') {
        const targetGroup = groups.find((item) => item.id === target.id)
        if (targetGroup && current.groupId !== targetGroup.id) {
          if (current.quadrant === targetGroup.anchorQuadrant) {
            assignEventToGroup(current.id, targetGroup.id, targetGroup.anchorQuadrant, {
              x: targetGroup.anchorX,
              y: targetGroup.anchorY
            })
          } else {
            crossTriggerRef.current =
              canvasCardElement(current.id) ?? (document.activeElement as HTMLElement | null)
            setCrossGroup({
              eventId: current.id,
              targetGroupId: targetGroup.id,
              sourceQuadrant: current.quadrant,
              targetQuadrant: targetGroup.anchorQuadrant
            })
          }
          return
        }
      }
      const targetCard =
        target?.kind === 'event' ? boardCards.find((item) => item.event.id === target.id) : undefined
      if (targetCard) {
        handleGroupDrop(current, targetCard.display)
      } else if (group && group.anchorQuadrant === event.quadrant && !drag.card.expandedMember) {
        if (preview.quadrant === event.quadrant) moveEventGroupAnchor(group.id, preview.x, preview.y)
        else {
          moveEventGroup(event.id, preview.quadrant, preview.x - display.x, preview.y - display.y, preview)
        }
        animatePlacement(preview)
      } else if (
        preview.x !== display.x ||
        preview.y !== display.y ||
        preview.quadrant !== event.quadrant
      ) {
        moveEvent(event.id, preview.x, preview.y, viewRef.current)
        setRevealedMemberId(event.id)
        animatePlacement(preview)
      }
    },
    onLongPress: (ctx: GestureContext) => {
      if (ctx.hit.kind === 'item' && ctx.hit.id?.startsWith('group:')) {
        lastGroupLongPressRef.current = performance.now()
        setMenu({ x: ctx.current.x, y: ctx.current.y, groupId: ctx.hit.id.slice(6) })
        return
      }
      if (ctx.pointerType === 'mouse') return
      if (ctx.hit.kind === 'item' && ctx.hit.id) {
        setSelectedId(ctx.hit.id)
        setMenu({ x: ctx.current.x, y: ctx.current.y, eventId: ctx.hit.id })
        return
      }
      const { x, y } = clientToViewport(ctx.current.x, ctx.current.y)
      setMenu({
        x: ctx.current.x,
        y: ctx.current.y,
        worldX: screenToWorldX(x, viewRef.current),
        worldY: screenToWorldY(y, viewRef.current)
      })
    },
    onTap: (ctx: GestureContext, isDouble: boolean) => {
      if (ctx.pointerType === 'mouse') return
      if (ctx.hit.kind === 'item') {
        if (ctx.hit.id?.startsWith('group:')) {
          const groupId = ctx.hit.id.slice(6)
          const el = viewportRef.current?.querySelector<HTMLElement>(
            `.quadrant-group-anchor[data-group-anchor-id="${CSS.escape(groupId)}"]`
          )
          openGroup(groupId, el)
          return
        }
        const card = boardCards.find((item) => item.event.id === ctx.hit.id)
        if (card?.group && !card.expandedMember) {
          toggleCanvasGroup(card.event.quadrant, card.group.id)
          return
        }
        if (isDouble && card) {
          openEditById(card.event.id)
          return
        }
        if (ctx.hit.id) {
          const target = eventsRef.current.find((e) => e.id === ctx.hit.id)
          if (target && (target.photos?.length ?? 0) > 0) {
            togglePhotos(ctx.hit.id)
            setSelectedId(ctx.hit.id)
          }
        }
        return
      }
      if (!isDouble) {
        setSelectedId(null)
        return
      }
      openInlineCreate(ctx.current.x, ctx.current.y)
    },
    onCancel: () => {
      if (dragRef.current) {
        const { width, height } = sizeRef.current
        applyView(clampCanvasView(viewRef.current, width, height, bounds))
        lastDragEnd.current = performance.now()
      }
      clearDragState()
    }
  })

  const gesturesRef = useRef(gestures)
  gesturesRef.current = gestures

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      if (dragRef.current || panRef.current) gesturesRef.current.cancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onPointerDown = (e: React.PointerEvent): void => {
    lastPointerTypeRef.current = e.pointerType
    if ((e.target as Element).closest('input, button, .event-photos')) return
    lastDragEnd.current = 0
    stopCameraMotion()
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      const points = touchPointsRef.current
      points.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (points.size >= 2) {
        gestures.cancel()
        if (points.size === 2) beginPinch()
        return
      }
    }
    gestures.onPointerDown(e)
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    if (!viewportRef.current) return
    hoverRef.current = { clientX: e.clientX, clientY: e.clientY }
    if (e.pointerType !== 'mouse') {
      const points = touchPointsRef.current
      if (points.has(e.pointerId)) points.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const pinch = pinchRef.current
      if (points.size >= 2 && pinch) {
        const [a, b] = [...points.values()]
        const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
        const midpoint = clientToViewport((a.x + b.x) / 2, (a.y + b.y) / 2)
        const { width, height } = sizeRef.current
        const minZoom = minCanvasZoom(bounds, width, height)
        const zoomed = zoomAt(
          pinch.x,
          pinch.y,
          (pinch.view.zoom * dist) / pinch.distance,
          pinch.view,
          minZoom
        )
        applyView(
          clampCanvasView(
            { ...zoomed, panX: zoomed.panX + midpoint.x - pinch.x, panY: zoomed.panY + midpoint.y - pinch.y },
            width,
            height,
            bounds
          )
        )
        targetZoomRef.current = viewRef.current.zoom
        return
      }
    }
    gestures.onPointerMove(e)
    if (!gestures.isActive() && panRef.current) applyPan(e.clientX, e.clientY)
  }

  const onPointerUp = (e: React.PointerEvent): void => {
    if (e.pointerType !== 'mouse') {
      const points = touchPointsRef.current
      points.delete(e.pointerId)
      if (points.size === 0) {
        pinchRef.current = null
        if (!gestures.isActive()) {
          panRef.current = null
          commitView()
        }
      } else if (points.size === 1) {
        pinchRef.current = null
        const [point] = [...points.values()]
        panRef.current = { startX: point.x, startY: point.y, startView: viewRef.current }
        panLastRef.current = { x: point.x, y: point.y, t: performance.now() }
        panVelRef.current = { x: 0, y: 0 }
      }
    }
    gestures.onPointerUp(e)
    if (panAnimRef.current === null && zoomAnimRef.current === null) commitView()
  }

  const onPointerCancel = (e: React.PointerEvent): void => {
    touchPointsRef.current.delete(e.pointerId)
    pinchRef.current = null
    if (!gestures.isActive()) clearDragState()
    gestures.onPointerCancel(e)
    commitView()
  }

  const onViewportClick = (e: React.MouseEvent): void => {
    if (lastPointerTypeRef.current !== 'mouse') return
    if (lastDragEnd.current && performance.now() - lastDragEnd.current < 250) return
    const target = e.target as Element | null
    const card = target?.closest('.event-card') as HTMLElement | null
    const id = card?.dataset.eventId
    if (!card || !id) return
    if (target?.closest('.event-photos')) return
    const ev = eventsRef.current.find((item) => item.id === id)
    const boardCard = boardCards.find((item) => item.event.id === id)
    if (ev?.groupId && !boardCard?.expandedMember) {
      toggleCanvasGroup(ev.quadrant, ev.groupId)
      return
    }
    if (!ev || (ev.photos?.length ?? 0) === 0) return
    if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current)
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null
      togglePhotos(id)
      setSelectedId(id)
    }, DOUBLE_TAP_MS)
  }

  const onDoubleClick = (e: React.MouseEvent): void => {
    if (lastPointerTypeRef.current !== 'mouse') return
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
    }
    const target = e.target as Element | null
    if (target?.closest('button, input, .event-photos, .quadrant-group-anchor')) return
    const cardId = (target?.closest('.event-card') as HTMLElement | null)?.dataset.eventId
    if (cardId) {
      const boardCard = boardCards.find((item) => item.event.id === cardId)
      if (eventsRef.current.find((event) => event.id === cardId)?.groupId && !boardCard?.expandedMember) {
        return
      }
      openEditById(cardId)
      return
    }
    openInlineCreate(e.clientX, e.clientY)
  }

  const onViewportContextMenu = (e: React.MouseEvent): void => {
    e.preventDefault()
    const { x, y } = clientToViewport(e.clientX, e.clientY)
    setMenu({
      x: e.clientX,
      y: e.clientY,
      worldX: screenToWorldX(x, viewRef.current),
      worldY: screenToWorldY(y, viewRef.current)
    })
  }

  const onEventContextMenu = (e: React.MouseEvent, event: QuadrantEvent): void => {
    setMenu({ x: e.clientX, y: e.clientY, eventId: event.id })
  }

  const commitEditing = (value: string): void => {
    if (!editing) return
    const text = value.trim()
    if (editing.mode === 'create') {
      if (text) addEvent(text, editing.quadrant, editing.x, editing.y, view)
    } else if (editing.id && text) {
      updateEvent(editing.id, { text, width: autoEventWidth(text) }, view)
    }
    setEditing(null)
  }

  const detailEvent = detailId ? events.find((e) => e.id === detailId) : undefined
  const viewerEvent = viewer ? events.find((e) => e.id === viewer.eventId) : undefined
  const now = new Date()
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const today = dateKey(now)
  const detailCommitment = detailId ? findOpenCommitmentForCard(commitments ?? [], detailId) : undefined
  const canBindDetail =
    !detailCommitment ||
    commitmentToday(now, detailCommitment.timeZone) > commitmentGraceEndDate(detailCommitment)
  const menuCommitment = menu?.eventId
    ? findOpenCommitmentForCard(commitments ?? [], menu.eventId)
    : undefined
  const deleteCommitment = deletePendingId
    ? findOpenCommitmentForCard(commitments ?? [], deletePendingId)
    : undefined
  const canCancelOnDelete = Boolean(
    deleteCommitment && commitmentToday(now, deleteCommitment.timeZone) <= deleteCommitment.endDate
  )
  const billingEvent = billingId ? events.find((e) => e.id === billingId) : undefined
  const billingAlreadyDone =
    billingEvent && money ? isEventBilledOn(money.days, today, billingEvent.id) : false
  const overdue = (e: QuadrantEvent): boolean =>
    !!e.deadline && new Date(e.deadline).getTime() < Date.now()

  const rememberView = (): void => {
    if (sizeRef.current.width <= 0) return
    previousViewsRef.current = [
      ...previousViewsRef.current.slice(-7),
      { camera: worldCamera(viewRef.current, sizeRef.current), overview: isOverview }
    ]
    setHasPreviousView(true)
  }

  const fitAll = (): void => {
    useTutorialStore.getState().signal('quadrant-overview')
    if (!viewportRef.current || isOverview) return
    rememberView()
    stopCameraMotion()
    setIsOverview(true)
  }

  const setCamera = (camera: Camera): void => {
    stopCameraMotion()
    const rect = sizeRef.current
    const next = clampCanvasView(centeredOn(camera, rect), rect.width, rect.height, bounds)
    targetZoomRef.current = next.zoom
    applyView(next, true)
    showView('canvas')
  }

  const returnToPreviousView = (): void => {
    const previous = previousViewsRef.current.pop()
    if (!previous) return
    setHasPreviousView(previousViewsRef.current.length > 0)
    setCamera(previous.camera)
    setIsOverview(previous.overview)
  }

  const locateEvent = (event: QuadrantEvent): void => {
    const position =
      boardCards.find(
        (card) =>
          card.event.id === event.id ||
          (event.groupId &&
            card.event.groupId === event.groupId &&
            card.event.quadrant === event.quadrant)
      )?.display ?? event
    rememberView()
    setIsOverview(false)
    setCamera({
      x: position.x + position.width / 2,
      y: position.y - EVENT_HEIGHT_UNITS / 2,
      zoom: Math.max(viewRef.current.zoom, 0.8)
    })
    setRevealedMemberId(event.id)
    setSelectedId(event.id)
    requestAnimationFrame(() => canvasCardElement(event.id)?.focus({ preventScroll: true }))
  }

  useEffect(() => {
    if (!quadrantCardToOpen) return
    const event = events.find((item) => item.id === quadrantCardToOpen)
    clearQuadrantCardToOpen()
    if (event) {
      locateEvent(event)
      setDetailId(event.id)
    }
  }, [quadrantCardToOpen, events, clearQuadrantCardToOpen])

  const removeCardById = (cardId: string, cancelBinding = false): void => {
    const target = events.find((event) => event.id === cardId)
    if (!target) return
    const prevData = useAppStore.getState().data
    const prevSnapshot = {
      events: prevData.events,
      eventGroups: prevData.eventGroups,
      weekEvents: prevData.weekEvents,
      commitments: prevData.commitments
    }
    deleteEvent(target.id, cancelBinding)
    if (useAppStore.getState().data.events.some((event) => event.id === target.id)) return
    const photoIds = target.photos ?? []
    if (photoIds.length > 0) {
      window.setTimeout(() => {
        if (useAppStore.getState().data.events.some((event) => event.id === target.id)) return
        for (const id of photoIds) {
          forgetPhotoUrl(id)
          void removePhoto(id)
        }
      }, 6500)
    }
    if (selectedId === target.id) setSelectedId(null)
    pushUndo({
      label: `已删除事项「${target.text}」`,
      restore: () => {
        useAppStore.setState((state) => ({
          data: {
            ...state.data,
            events: prevSnapshot.events,
            eventGroups: prevSnapshot.eventGroups,
            weekEvents: prevSnapshot.weekEvents,
            commitments: prevSnapshot.commitments
          }
        }))
        useAppStore.getState().updateEvent(target.id, { remark: target.remark }, viewRef.current)
      }
    })
  }

  const removePendingCard = (cancelBinding = false): void => {
    if (!deletePendingId) return
    removeCardById(deletePendingId, cancelBinding)
  }

  const requestDeleteEvent = (id: string | null): void => {
    if (!id) {
      setDeletePendingId(null)
      return
    }
    if (isMobileViewport()) {
      const storeData = useAppStore.getState().data
      const commitment = (storeData.commitments ?? []).find(
        (item) => item.quadrantEventId === id && !item.completion && !item.canceledAt
      )
      const needsChoice = Boolean(
        commitment &&
          today <= commitment.endDate &&
          !storeData.weekEvents.some((ev) => ev.commitmentId === commitment.id)
      )
      if (!needsChoice) {
        removeCardById(id, false)
        return
      }
    }
    setDeletePendingId(id)
  }

  const requestDeleteGroup = (id: string | null): void => {
    if (!id) {
      setDeleteGroupPendingId(null)
      return
    }
    if (isMobileViewport()) {
      handleDeleteEventGroup(id)
      return
    }
    setDeleteGroupPendingId(id)
  }

  const handleDeleteEventGroup = (groupId: string): void => {
    const prevData = useAppStore.getState().data
    const targetGroup = prevData.eventGroups?.find((group) => group.id === groupId)
    const prevEvents = prevData.events
    const prevGroups = prevData.eventGroups
    deleteEventGroup(groupId)
    if (!targetGroup) return
    pushUndo({
      label: `已删除卡组「${targetGroup.name}」`,
      restore: () => {
        useAppStore.setState((state) => ({
          data: {
            ...state.data,
            events: prevEvents,
            eventGroups: prevGroups
          }
        }))
        useAppStore.getState().renameEventGroup(targetGroup.id, targetGroup.name)
      }
    })
  }

  const openCreate = (): void => {
    const { x, y } = worldCamera(viewRef.current, sizeRef.current)
    setCreateDraft({ quadrant: quadrantOfWorldPoint(x, y), x, y, fromToolbar: true })
  }

  const saveCreate = (text: string, quadrant: Quadrant, categoryId?: string): void => {
    if (!createDraft) return
    const { x, y } = createDraft
    if (!createDraft.fromToolbar) {
      addEvent(text, quadrant, x, y, viewRef.current, categoryId)
      return
    }
    const width = autoEventWidth(text, Boolean(categoryId))
    const proposed = clampEventToQuadrant(
      { id: '', text, quadrant, x: x - width / 2, y, width, createdAt: '', remark: '' },
      viewRef.current
    )
    const occupied = boardCards
      .filter((card) => card.event.quadrant === quadrant)
      .map((card) => quadrantEventRect(card.display))
    const dy = quadrant === 1 || quadrant === 2 ? 2.3 : -2.3
    for (
      let step = 0;
      occupied.some((rect) => rectsOverlap(rect, quadrantEventRect(proposed))) && step <= occupied.length;
      step++
    ) {
      proposed.y += dy
    }
    addEvent(text, quadrant, proposed.x, proposed.y, viewRef.current, categoryId)
  }

  const closeCreate = (): void => {
    setCreateDraft(null)
    requestAnimationFrame(() => addButtonRef.current?.focus({ preventScroll: true }))
  }

  const groupMembers = (groupId: string): QuadrantEvent[] =>
    events.filter((e) => e.groupId === groupId)
  const vacantAnchors = groups.filter(
    (group) =>
      !boardCards.some(
        (card) => card.group?.id === group.id && card.event.quadrant === group.anchorQuadrant
      )
  )
  const selectedGroup = groups.find(
    (group) => group.id === events.find((event) => event.id === selectedId)?.groupId
  )
  const openedGroup = groups.find((group) => group.id === groupDialogId)
  const openedMembers = openedGroup ? groupMembers(openedGroup.id) : []
  const pendingEvent = events.find((event) => event.id === crossGroup?.eventId)
  const pendingTarget = events.find((event) => event.id === crossGroup?.targetId)
  const pendingGroup = groups.find((group) => group.id === crossGroup?.targetGroupId)

  const closeGroupDialog = (): void => {
    setGroupDialogId(null)
    const groupId = groupDialogId
    requestAnimationFrame(() => {
      const previous = groupTriggerRef.current
      const fallback =
        groupId &&
        document.querySelector<HTMLElement>(
          `[data-group-id="${CSS.escape(groupId)}"] button, button[data-group-id="${CSS.escape(groupId)}"]`
        )
      const trigger = previous?.isConnected ? previous : fallback || addButtonRef.current
      trigger?.focus({ preventScroll: true })
    })
  }

  const closeCrossGroup = (): void => {
    setCrossGroup(null)
    if (openedGroup) return
    const trigger = crossTriggerRef.current
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
      else addButtonRef.current?.focus({ preventScroll: true })
    })
  }

  const finishCrossGroup = (moveToGroupQuadrant: boolean): void => {
    if (!crossGroup || !pendingEvent) return closeCrossGroup()
    const validTarget = crossGroup.targetId
      ? pendingTarget?.quadrant === crossGroup.targetQuadrant &&
        pendingTarget.groupId === crossGroup.targetGroupId
      : pendingGroup?.anchorQuadrant === crossGroup.targetQuadrant
    if (!validTarget || pendingEvent.quadrant !== crossGroup.sourceQuadrant) return closeCrossGroup()
    const destination = moveToGroupQuadrant ? crossGroup.targetQuadrant : undefined
    if (pendingGroup) {
      const point =
        pendingGroup.anchorQuadrant === crossGroup.targetQuadrant
          ? { x: pendingGroup.anchorX, y: pendingGroup.anchorY }
          : pendingTarget
      assignEventToGroup(pendingEvent.id, pendingGroup.id, destination, point)
    } else if (pendingTarget) {
      createEventGroupWithEvents(
        {
          name: pendingTarget.text,
          anchorQuadrant: pendingTarget.quadrant,
          anchorX: pendingTarget.x,
          anchorY: pendingTarget.y
        },
        [pendingTarget.id, pendingEvent.id],
        destination ? pendingEvent.id : undefined,
        destination
      )
    }
    closeCrossGroup()
  }

  const addToOpenedGroup = (eventId: string): void => {
    const event = events.find((item) => item.id === eventId)
    if (!event || !openedGroup || event.groupId === openedGroup.id) return
    if (event.quadrant === openedGroup.anchorQuadrant) assignEventToGroup(event.id, openedGroup.id)
    else {
      setCrossGroup({
        eventId: event.id,
        targetGroupId: openedGroup.id,
        sourceQuadrant: event.quadrant,
        targetQuadrant: openedGroup.anchorQuadrant
      })
    }
  }

  const locateAnchor = (group: EventGroup): void => {
    const card = boardCards.find(
      (item) => item.group?.id === group.id && item.event.quadrant === group.anchorQuadrant
    )
    if (card) {
      locateEvent(card.event)
      return
    }
    rememberView()
    setIsOverview(false)
    setCamera({ x: group.anchorX, y: group.anchorY, zoom: Math.max(viewRef.current.zoom, 0.8) })
    requestAnimationFrame(() =>
      viewportRef.current
        ?.querySelector<HTMLElement>(`.quadrant-group-anchor[data-group-id="${CSS.escape(group.id)}"]`)
        ?.focus({ preventScroll: true })
    )
  }

  const overviewMarkers = view.zoom < OVERVIEW_MARKER_ZOOM
  const selectedCard = boardCards.find((card) => card.event.id === selectedId)
  const armedDropEvent =
    groupDropTarget?.kind === 'event'
      ? boardCards.find(({ event }) => event.id === groupDropTarget.id)
      : undefined
  const armedDropGroup =
    groupDropTarget?.kind === 'group'
      ? groups.find((group) => group.id === groupDropTarget.id)
      : undefined
  const anchorCard =
    selectedGroup &&
    boardCards.find(
      (card) =>
        card.group?.id === selectedGroup.id && card.event.quadrant === selectedGroup.anchorQuadrant
    )?.display

  const switchView = (mode: QuadrantViewMode): void => {
    if (mode === 'list') useTutorialStore.getState().signal('quadrant-list')
    if (mode === 'list' && viewMode !== 'list') {
      gestures.cancel()
      stopCameraMotion()
    }
    showView(mode, true)
  }

  const tutorialStepId = useTutorialStore((s) =>
    s.active && s.moduleId === 'quadrant'
      ? (['q-create', 'q-detail', 'q-group', 'q-list'][s.stepIndex] ?? null)
      : null
  )
  const prevTutorialStepRef = useRef<string | null>(null)
  useEffect(() => {
    const prev = prevTutorialStepRef.current
    prevTutorialStepRef.current = tutorialStepId
    if (prev === 'q-detail' && tutorialStepId !== 'q-detail' && detailId !== null) setDetailId(null)
  }, [tutorialStepId, detailId])
  useEffect(() => {
    if (detailId !== null && useTutorialStore.getState().active) {
      useTutorialStore.getState().signal('quadrant-detail-open')
    }
  }, [detailId])

  const tutorialActiveQuadrant = useTutorialStore(
    (s) => s.active && s.moduleId === 'quadrant' && s.stepIndex === 0
  )
  useEffect(() => {
    if (tutorialActiveQuadrant && viewMode !== 'canvas') showView('canvas', false)
  }, [tutorialActiveQuadrant, viewMode, showView])

  const centeredTutorialStepRef = useRef<string | null>(null)
  useEffect(() => {
    if (tutorialStepId !== 'q-group' && tutorialStepId !== 'q-detail') {
      centeredTutorialStepRef.current = null
      return
    }
    if (!active || viewMode !== 'canvas' || size.width <= 0 || size.height <= 0) return
    if (size.width > MOBILE_BREAKPOINT) return
    if (centeredTutorialStepRef.current === tutorialStepId) return
    const targetIds =
      tutorialStepId === 'q-group'
        ? [TUTORIAL_EVENT_CET1_ID, TUTORIAL_EVENT_CET2_ID]
        : [TUTORIAL_EVENT_HW_ID]
    const targetEvents = eventsRef.current.filter((ev) => targetIds.includes(ev.id))
    if (targetEvents.length === 0) return

    centeredTutorialStepRef.current = tutorialStepId
    const minX = Math.min(...targetEvents.map((ev) => ev.x))
    const maxX = Math.max(...targetEvents.map((ev) => ev.x + ev.width))
    const minY = Math.min(...targetEvents.map((ev) => ev.y - EVENT_HEIGHT_UNITS))
    const maxY = Math.max(...targetEvents.map((ev) => ev.y))
    const worldW = Math.max(1, (maxX - minX) * UNIT)
    const minZoom = minCanvasZoom(bounds, size.width, size.height)
    const availW = Math.max(120, size.width - 96)
    const zoom = clampZoom(Math.min(1, availW / worldW), minZoom)
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2 - (size.height * 0.13) / (UNIT * zoom)

    stopCameraMotion()
    const next = clampCanvasView(centeredOn({ x: cx, y: cy, zoom }, size), size.width, size.height, bounds)
    targetZoomRef.current = next.zoom
    localCameraRef.current = worldCamera(next, size)
    applyView(next)
  }, [tutorialStepId, viewMode, size.width, size.height, active, bounds, stopCameraMotion, applyView])

  const quadrantPalette =
    theme === 'light'
      ? viewMode === 'canvas'
        ? LIGHT_CANVAS_COLORS
        : LIGHT_LIST_COLORS
      : viewMode === 'canvas'
        ? CANVAS_COLORS
        : LIST_COLORS

  return (
    <div ref={pageRef} className="quadrant-page" style={quadrantPalette}>
      <header className="page-header quadrant-header">
        <h1>四象限</h1>
        <div className="quadrant-toolbar" aria-label="画布工具">
          {/* ElasticTabs semantics="pressed" emits aria-pressed={viewMode === 'list'} on the list tab */}
          <ElasticTabs
            className="quadrant-view-tabs"
            size="sm"
            shape="rounded"
            semantics="pressed"
            ariaLabel="视图模式"
            value={viewMode}
            onChange={(next) => switchView(next)}
            items={[
              { value: 'canvas', label: '画布' },
              { value: 'list', label: '列表', dataTutorialId: 'quadrant-view-list-btn' }
            ]}
          />
          <div className="quadrant-toolbar-actions" data-view={viewMode}>
            {hasPreviousView && (
              <button
                type="button"
                className="quadrant-canvas-tool rbtn"
                disabled={viewMode === 'list'}
                title="返回刚才位置"
                aria-label="返回刚才位置"
                onClick={returnToPreviousView}
              >
                <Undo2 size={15} aria-hidden="true" />
                <ResponsiveLabel full="返回刚才位置" short="返回" />
              </button>
            )}
            <button
              type="button"
              data-tutorial-id="quadrant-overview-btn"
              className="quadrant-canvas-tool rbtn"
              disabled={viewMode === 'list'}
              aria-pressed={isOverview}
              title="全览"
              aria-label="全览"
              onClick={fitAll}
            >
              <Maximize2 size={14} aria-hidden="true" />
              <ResponsiveLabel full="全览" />
            </button>
            <button
              type="button"
              data-tutorial-id="quadrant-commitments-btn"
              className="quadrant-commitments-btn rbtn"
              title="进入待排事项"
              aria-label="进入待排事项"
              onClick={() => openPlannerTarget({ kind: 'commitments', date: today, scope: 'week' })}
            >
              <CalendarCheck2 size={15} aria-hidden="true" />
              <ResponsiveLabel full="进入待排事项" short="待排" />
            </button>
            <button
              ref={addButtonRef}
              type="button"
              data-tutorial-id="quadrant-add-btn"
              className="quadrant-tool-primary rbtn"
              title="添加事项"
              aria-label="添加"
              onClick={openCreate}
            >
              <Plus size={15} aria-hidden="true" />
              <ResponsiveLabel full="添加" />
            </button>
          </div>
        </div>
      </header>
      {viewMode === 'canvas' ? (
        <div
          ref={viewportRef}
          className="quadrant-viewport"
          data-quadrant-view="canvas"
          data-tutorial-id="quadrant-canvas"
          onPointerDownCapture={() => { stopViewMotion() }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onPointerLeave={(e) => {
            hoverRef.current = null
            if (shouldClearDragOnPointerLeave(e.pointerType)) gestures.cancel()
          }}
          onDoubleClick={onDoubleClick}
          onClick={onViewportClick}
          onContextMenu={onViewportContextMenu}
        >
          <canvas ref={canvasRef} className="quadrant-canvas" />
          {QUADRANT_ORDER.map((q) => {
            const { corner, label } = QUADRANT_META[q]
            const horizontal = corner.endsWith('left') ? view.panX : size.width - view.panX
            const vertical = corner.startsWith('top') ? view.panY : size.height - view.panY
            return (
              <div
                key={q}
                ref={(el) => {
                  compassRefs.current[q] = el
                }}
                className={`quadrant-compass q${q}`}
                style={horizontal > 100 && vertical > 30 ? undefined : { display: 'none' }}
              >
                {COMPASS_LABELS[q]} {label}
              </div>
            )
          })}
          <QuadrantCanvasStage
            eventLayerRef={eventLayerRef}
            view={view}
            groups={groups}
            boardCards={boardCards}
            expandedHeaders={expandedHeaders}
            vacantAnchors={vacantAnchors}
            selectedGroup={selectedGroup}
            selectedCard={selectedCard}
            anchorCard={anchorCard}
            selectedId={selectedId}
            armedId={gestures.armedId}
            editing={editing}
            dragPreview={dragPreview}
            anchorDragPreview={anchorDragPreview}
            groupDropTarget={groupDropTarget}
            armedDropEvent={armedDropEvent}
            armedDropGroup={armedDropGroup}
            overviewMarkers={overviewMarkers}
            photosOpen={photosOpen}
            dragRef={dragRef}
            lastPointerTypeRef={lastPointerTypeRef}
            lastGroupLongPressRef={lastGroupLongPressRef}
            lastDragEndRef={lastDragEnd}
            overdue={overdue}
            groupMembers={groupMembers}
            onToggleCanvasGroup={toggleCanvasGroup}
            onOpenGroup={openGroup}
            onSetMenu={setMenu}
            onSetSelectedId={setSelectedId}
            onSetDetailId={setDetailId}
            onSetViewer={setViewer}
            onRemoveEventPhoto={(eventId, id) => void removeEventPhoto(eventId, id)}
            onEventContextMenu={onEventContextMenu}
            onSetEditing={setEditing}
            onCommitEditing={commitEditing}
            onLocateEvent={locateEvent}
            onLocateAnchor={locateAnchor}
          />
          {/*
            计费气泡：必须挂在 `.event-layer` 之外（兄弟节点），
            避免祖先 `transform` 截断玻璃材质采样。
          */}
          {moneyEnabled && billingEvent && (
            <QuadrantCostBubble
              event={boardCards.find((card) => card.event.id === billingEvent.id)?.display ?? billingEvent}
              view={view}
              viewport={size}
              nowMin={nowMin}
              config={money?.config ?? DEFAULT_MONEY_CONFIG}
              alreadyBilled={billingAlreadyDone}
              onConfirm={(answer) => {
                const target = billingEvent
                setBillingId(null)
                if (!target) return
                const photoIds = target.photos ?? []
                if (!completeQuadrantEvent(target, answer, nowMin, today)) return
                for (const id of photoIds) forgetPhotoUrl(id)
                void Promise.all(photoIds.map((id) => removePhoto(id)))
              }}
              onCancel={() => setBillingId(null)}
            />
          )}
        </div>
      ) : (
        <QuadrantList
          events={events}
          groups={groups}
          scrollPosition={listScrollPosition}
          onInteract={stopViewMotion}
          onEdit={(event) => {
            setSelectedId(event.id)
            setDetailId(event.id)
          }}
          onDelete={(event) => requestDeleteEvent(event.id)}
          onDeleteGroup={(group) => requestDeleteGroup(group.id)}
          onMove={(event, quadrant) => moveEventToQuadrant(event.id, quadrant)}
          onMoveGroup={(event, quadrant) => moveEventGroup(event.id, quadrant)}
          onOpenGroup={openGroup}
          onGroupDrop={handleGroupDrop}
        />
      )}
      <QuadrantDialogs
        menu={menu}
        canAddPhoto={canAddPhotoTo(menu?.eventId)}
        canComplete={!recoveryMode && (moneyEnabled || Boolean(menuCommitment))}
        moneyEnabled={moneyEnabled}
        menuCommitment={menuCommitment}
        groups={groups}
        events={events}
        view={view}
        viewRef={viewRef}
        sizeRef={sizeRef}
        today={today}
        detailEvent={detailEvent}
        photoBusy={photoBusy}
        photoFailedId={photoFailedId}
        recoveryMode={recoveryMode}
        canBindDetail={canBindDetail}
        bindingId={bindingId}
        completing={completing}
        createDraft={createDraft}
        openedGroup={openedGroup}
        openedMembers={openedMembers}
        crossGroup={crossGroup}
        pendingEvent={pendingEvent}
        pendingTarget={pendingTarget}
        pendingGroup={pendingGroup}
        renamingGroupId={renamingGroupId}
        deleteGroupPendingId={deleteGroupPendingId}
        deletePendingId={deletePendingId}
        deleteCommitment={deleteCommitment}
        canCancelOnDelete={canCancelOnDelete}
        viewer={viewer}
        viewerEvent={viewerEvent}
        groupMembers={groupMembers}
        onSetMenu={setMenu}
        onSetCompleting={setCompleting}
        onSetBillingId={setBillingId}
        onDuplicateEvent={duplicateEvent}
        onSetSelectedId={setSelectedId}
        onStartAddPhoto={startAddPhoto}
        onSetDeletePendingId={requestDeleteEvent}
        onSetDetailId={setDetailId}
        onCreateEmptyEventGroup={createEmptyEventGroup}
        onOpenGroup={openGroup}
        onSetRenamingGroupId={setRenamingGroupId}
        onSetDeleteGroupPendingId={requestDeleteGroup}
        onUpdateEvent={updateEvent}
        onRemoveEventPhoto={(eventId, id) => void removeEventPhoto(eventId, id)}
        onSetBindingId={setBindingId}
        onCloseCreate={closeCreate}
        onSaveCreate={saveCreate}
        onCloseGroupDialog={closeGroupDialog}
        onRenameEventGroup={renameEventGroup}
        onMoveEventGroupById={moveEventGroupById}
        onMoveEventToQuadrant={moveEventToQuadrant}
        onSetGroupDialogId={setGroupDialogId}
        onLocateEvent={locateEvent}
        onAssignEventToGroup={assignEventToGroup}
        onAddToOpenedGroup={addToOpenedGroup}
        onDeleteEventGroup={handleDeleteEventGroup}
        onCloseCrossGroup={closeCrossGroup}
        onFinishCrossGroup={finishCrossGroup}
        onRemovePendingCard={removePendingCard}
        onSetViewer={setViewer}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => void onPickPhotos(e.target.files)}
      />
      <span className="tick-sink">{tick}</span>
    </div>
  )
})
