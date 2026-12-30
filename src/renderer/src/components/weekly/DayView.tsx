import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence } from 'motion/react'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import type { WeekEvent } from '../../../../shared/types'
import { courseOccurrences, type CourseOccurrence } from '../../../../shared/timetable'
import { selectAvailableCommitments, type Commitment } from '../../../../shared/commitments'
import { CommitmentCompletionDialog, CommitmentScheduleDialog } from '../../pages/CommitmentsPage'
import { collectExcludedPlannedIds, estimateWeekEventCostTC, selectDayPlanBudget } from '../../../../shared/money'
import ConfirmDialog from '../ConfirmDialog'
import { SnoozePicker, type SnoozeSelection } from '../dawn/SnoozePicker'
import ResponsiveLabel from '../ResponsiveLabel'
import AnimatedGlassMenu from '../glass/AnimatedGlassMenu'
import GlassModal from '../glass/GlassModal'
import DayMoneyHud from '../money/DayMoneyHud'
import EventBlock from './EventBlock'
import CourseTimeBlock from './CourseTimeBlock'
import EventFormDialog, { type WeeklyFormState } from './EventFormDialog'
import PresetPanel from './PresetPanel'
import { withAlpha } from '../../lib/color'
import { QUADRANT_META } from '../../lib/quadrantMath'
import { useAppStore } from '../../state/appStore'
import {
  DAY_END_MIN,
  DAY_HOUR_PX,
  DAY_MIN_BLOCK_H,
  DAY_PAD_PX,
  DAY_START_MIN,
  SNAP_STEP_MIN,
  clampEventStart,
  dateKey,
  eventsOnDate,
  eventHeightPx,
  eventTopPx,
  formatDayTitle,
  layoutDayBlocks,
  minuteFromOffsetY,
  minutesToLabel,
  snapEventStart,
  snapToHour,
  shouldCommitMove,
  type SnapHint
} from '../../lib/weekRules'
import { shouldCreateOnCanvasClick } from '../../lib/weeklyMobileLayout'
import { isMobileViewport } from '../../lib/responsiveLayout'
import { carriesPresetDrag, endPresetDrag, getPresetDragTarget, readPresetDragTarget, type PresetDragTarget } from '../../lib/presetDrag'
import { useCanvasGestures } from '../../hooks/useCanvasGestures'
import { useEventBlockScroll } from '../../hooks/useEventBlockScroll'
import { MOTION_EASE, MOTION_SETTLE_MS } from '../../lib/motion'

interface Props {
  date: Date
  onBack: () => void
  onShiftDay: (n: number) => void
  /**
   * 只在日结的**分支 B**（无计划之日去补计划）期间传入：它让顶栏右上角出现「完成」，
   * 点它回到日结页（spec R2 §4.3）。正常浏览日视图时缺省 —— 顶栏不多出按钮。
   */
  onComplete?: () => void
  className?: string
  slideClass?: string
  onAnimationEnd?: React.AnimationEventHandler<HTMLDivElement>
}

interface MenuState {
  x: number
  y: number
  eventId: string
}

interface DragState {
  id: string
  /** 指针内容坐标 - 块体顶部，保证抓起瞬间不跳位。 */
  grabOffset: number
  height: number
  duration: number
  /** 拖动开始时的开始分钟，用于判断"是否真的会移动"。 */
  originStart: number
  floatingTop: number
  /** 吸附后的开始分钟；null 表示当日已无空位（不提交）。 */
  snapStart: number | null
  hint: SnapHint
  lastDesired: number
}

interface DeleteTarget {
  kind: 'preset' | 'event'
  id: string
  title: string
}

type DropPreview = PresetDragTarget & { startMin: number; endMin: number; color: string }
interface TouchPresetDrag {
  id: string
  pointerId: number
  source: HTMLSpanElement
  x: number
  y: number
  active: boolean
}

const GRID_H = 17 * DAY_HOUR_PX
const CONTENT_H = DAY_PAD_PX * 2 + GRID_H
const HOURS = Array.from({ length: 18 }, (_, i) => 420 + i * 60)
/** 拖动/取消结束后忽略 click 的时间窗：浏览器的补发 click 会紧随 pointerup 到达。 */
const CLICK_SUPPRESS_MS = 350

export default function DayView({
  date,
  onBack,
  onShiftDay,
  onComplete,
  className,
  slideClass,
  onAnimationEnd
}: Props): JSX.Element {
  const weekEvents = useAppStore((s) => s.data.weekEvents)
  const weekPresets = useAppStore((s) => s.data.weekPresets)
  const money = useAppStore((s) => s.data.money)
  const timetable = useAppStore((s) => s.data.timetable)
  const commitments = useAppStore((s) => s.data.commitments)
  const addWeekEvent = useAppStore((s) => s.addWeekEvent)
  const updateWeekEvent = useAppStore((s) => s.updateWeekEvent)
  const deleteWeekEvent = useAppStore((s) => s.deleteWeekEvent)
  const moveWeekEvent = useAppStore((s) => s.moveWeekEvent)
  const deletePreset = useAppStore((s) => s.deletePreset)
  const setPresetOrder = useAppStore((s) => s.setPresetOrder)
  const scheduleCommitment = useAppStore((s) => s.scheduleCommitment)
  const pushUndo = useAppStore((s) => s.pushUndo)

  const scrollRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const [form, setForm] = useState<WeeklyFormState | null>(null)
  const [selectedCourse, setSelectedCourse] = useState<CourseOccurrence | null>(null)
  const [scheduledCommitment, setScheduledCommitment] = useState<{ item: Commitment; startMin?: number } | null>(null)
  const [completion, setCompletion] = useState<Commitment | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const settleRef = useRef<{ id: string; top: number } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const [snoozeTarget, setSnoozeTarget] = useState<WeekEvent | null>(null)
  const [snoozeError, setSnoozeError] = useState('')
  const [dropPreview, setDropPreview] = useState<DropPreview | null>(null)
  const touchPresetDrag = useRef<TouchPresetDrag | null>(null)
  const [tick, setTick] = useState(0)
  /** 拖动结束后短时间内忽略 click（浏览器会在 pointerup 后补发）。 */
  const suppressCanvasClickUntilRef = useRef(0)
  const lastPointerTypeRef = useRef<string>('mouse')

  const dayKey = dateKey(date)
  const dayEvents = eventsOnDate(weekEvents, dayKey)
  const courses = courseOccurrences(timetable, dayKey, dayKey)
  const visibleCourses = courses.filter((c) => Math.max(420, c.startMin) < c.endMin)
  const dayMinVisualMin = (DAY_MIN_BLOCK_H / DAY_HOUR_PX) * 60
  const dayLayoutMap = useMemo(
    () =>
      layoutDayBlocks(
        [
          ...visibleCourses.map((c) => ({ id: `c:${c.id}`, startMin: Math.max(420, c.startMin), endMin: c.endMin, priority: 0 })),
          ...dayEvents.map((e) => ({ id: `e:${e.id}`, startMin: e.startMin, endMin: e.endMin, priority: 1 }))
        ],
        dayMinVisualMin
      ),
    [visibleCourses, dayEvents, dayMinVisualMin]
  )
  const overlapsCourse = dayEvents.some((event) => courses.some((course) => event.startMin < course.endMin && course.startMin < event.endMin))
  /** 金钱开关关着时整个子系统不参与 —— 事件块与右上角状态条都不渲染。 */
  const moneyConfig = money?.enabled === true ? money.config : null
  const todayKey = dateKey(new Date())
  const planBudget = useMemo(
    () => (money?.enabled === true ? selectDayPlanBudget(money, weekEvents, dayKey, todayKey, commitments) : null),
    [money, weekEvents, dayKey, todayKey, commitments]
  )
  const excludedIds = useMemo(
    () => (money?.enabled === true ? collectExcludedPlannedIds(money, commitments) : null),
    [money, commitments]
  )
  const dayLedger = money?.enabled === true ? money.days.find((d) => d.date === dayKey) : undefined
  const dayBilledSources = useMemo(() => {
    const ids = new Set<string>()
    if (dayLedger) {
      for (const entry of dayLedger.entries) {
        if (entry.sourceId) ids.add(entry.sourceId)
      }
    }
    return ids
  }, [dayLedger])

  const updateDrag = useCallback((next: DragState | null): void => {
    dragRef.current = next
    setDrag(next)
  }, [])

  useLayoutEffect(() => {
    const settle = settleRef.current
    if (drag || !settle) return
    settleRef.current = null
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const event = weekEvents.find((item) => item.id === settle.id)
    if (!event) return
    const offset = settle.top - DAY_PAD_PX - eventTopPx(event.startMin, DAY_HOUR_PX)
    if (Math.abs(offset) < 1) return
    const block = canvasRef.current?.querySelector(`.day-event[data-event-id="${CSS.escape(event.id)}"]`)
    block?.animate([{ transform: `translateY(${offset}px)` }, { transform: 'none' }], {
      duration: MOTION_SETTLE_MS, easing: MOTION_EASE
    })
  }, [drag, weekEvents])

  const contentY = (clientY: number): number => {
    const scroller = scrollRef.current
    if (!scroller) return 0
    return clientY - scroller.getBoundingClientRect().top + scroller.scrollTop
  }

  useEffect(() => {
    const timer = window.setInterval(() => setTick((t) => t + 1), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const now = new Date()
  const available = selectAvailableCommitments({ commitments, weekEvents }, dayKey, now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const showNow = nowMin >= 420 && nowMin < 1440

  const defaultCreateStart = (): number => {
    const base = nowMin >= 420 && nowMin < 1440 ? snapToHour(nowMin) : 420
    return clampEventStart(base, 60)
  }

  const openCreate = (startMin: number, presetId?: string): void => {
    setForm({ kind: 'event-create', date: dayKey, startMin, presetId })
  }

  const dragAt = (current: DragState, clientY: number): DragState => {
    const floatingTop = contentY(clientY) - current.grabOffset
    const desired = minuteFromOffsetY(floatingTop - DAY_PAD_PX, DAY_HOUR_PX)
    const hint: SnapHint =
      desired > current.lastDesired ? 'later' : desired < current.lastDesired ? 'earlier' : current.hint
    const others = [...dayEvents.filter((event) => event.id !== current.id), ...courses]
    const snapStart = snapEventStart(others, current.duration, desired, hint)
    return { ...current, floatingTop, hint, lastDesired: desired, snapStart }
  }

  /**
   * 时间轴拖动：位移 > 8px 即起拖（不再等 550ms 静止），落点以 5 分钟网格吸附并
   * 滑向最近空位，拖动中的块体跟随手指，松手才提交幽灵落点。
   * 取消（`pointercancel` / Esc / 双指）一律不提交。
   */
  const gestures = useCanvasGestures({
    resolveHit: (e) => {
      const el = e.target as Element | null
      const block = el?.closest('.day-event') as HTMLElement | null
      const id = block?.dataset.eventId
      if (!block || !id || block.classList.contains('read-only')) return { kind: 'canvas' }
      return { kind: 'item', id }
    },
    onDragStart: (ctx) => {
      if (ctx.hit.kind !== 'item' || !ctx.hit.id) return
      const event = weekEvents.find((ev) => ev.id === ctx.hit.id)
      if (!event) return
      suppressCanvasClickUntilRef.current = performance.now() + CLICK_SUPPRESS_MS
      const pointerY = contentY(ctx.start.y)
      const top = DAY_PAD_PX + eventTopPx(event.startMin, DAY_HOUR_PX)
      updateDrag(dragAt({
        id: event.id,
        grabOffset: pointerY - top,
        height: eventHeightPx(event.startMin, event.endMin, DAY_HOUR_PX),
        floatingTop: top,
        duration: event.endMin - event.startMin,
        originStart: event.startMin,
        snapStart: event.startMin,
        hint: 'later',
        lastDesired: event.startMin
      }, ctx.current.y))
    },
    onDragMove: (ctx) => {
      const current = dragRef.current
      if (current) updateDrag(dragAt(current, ctx.current.y))
    },
    onDragEnd: (ctx) => {
      const current = dragRef.current && dragAt(dragRef.current, ctx.current.y)
      settleRef.current = current && { id: current.id, top: current.floatingTop }
      updateDrag(null)
      // 指针抬起后浏览器还会补一个 click：用短时间窗拦掉，避免它被当成"点击空白新建"。
      suppressCanvasClickUntilRef.current = performance.now() + CLICK_SUPPRESS_MS
      if (!current || current.snapStart === null) return
      const event = weekEvents.find((ev) => ev.id === current.id)
      if (!event) return
      /*
       * 触摸设备上要求位移达到 MIN_TOUCH_MOVE_MIN（10 分钟 / 2 格）才提交。
       * 阈值 16px 已挡掉大多数抖动，但仍会有恰好凑够的残余——那时若照常提交，
       * 块体会被挪走一格，用户看到的就是"没碰它自己动了"。鼠标不设此限。
       */
      if (!shouldCommitMove(current.originStart, current.snapStart, ctx.pointerType)) return
      moveWeekEvent(current.id, current.snapStart)
    },
    onLongPress: (ctx) => {
      // 桌面已有右键菜单，长按只在触屏/笔上作为菜单入口。
      if (ctx.pointerType === 'mouse') return
      if (ctx.hit.kind === 'item' && ctx.hit.id) {
        setMenu({ x: ctx.current.x, y: ctx.current.y, eventId: ctx.hit.id })
      }
    },
    onTap: (ctx, isDouble) => {
      if (ctx.pointerType === 'mouse') return
      if (!isDouble || ctx.hit.kind !== 'item' || !ctx.hit.id) return
      const event = weekEvents.find((ev) => ev.id === ctx.hit.id)
      if (event) setForm({ kind: 'event-edit', event })
    },
    onCancel: () => {
      updateDrag(null)
      // 取消（含 Esc）后浏览器仍可能补一个 click，同样需要拦掉。
      suppressCanvasClickUntilRef.current = performance.now() + CLICK_SUPPRESS_MS
    }
  })

  const gesturesRef = useRef(gestures)
  gesturesRef.current = gestures

  /**
   * 移动端在事件块上的纵向滑动 = 滚动时间轴。
   *
   * 必须自己滚动：移动端 `.day-event` 是 `touch-action: none`（理由见 theme.css），
   * 浏览器不会介入，也就不会自己滚。解锁后（armed）本 hook 立即让位给拖动。
   */
  const blockScroll = useEventBlockScroll({
    getScroller: () => scrollRef.current,
    isArmed: () => gesturesRef.current.armedId !== null
  })

  // Esc 回滚正在进行的拖动（不提交）。
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      if (dragRef.current) gesturesRef.current.cancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const cancelTouchPresetDrag = useCallback((): void => {
    const session = touchPresetDrag.current
    if (!session) return
    touchPresetDrag.current = null
    setDropPreview(null)
    if (session.source.hasPointerCapture(session.pointerId)) session.source.releasePointerCapture(session.pointerId)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') cancelTouchPresetDrag() }
    const onPointerDown = (event: PointerEvent): void => {
      if (touchPresetDrag.current && event.pointerId !== touchPresetDrag.current.pointerId) cancelTouchPresetDrag()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [cancelTouchPresetDrag])

  // 拖动在画布外结束（松手于别处 / Esc 取消）时不会再有 dragover，
  // 落点预览会永远留在画面上——这两个 window 级事件做兜底清理。
  useEffect(() => {
    if (!dropPreview) return
    const clear = (): void => {
      endPresetDrag()
      setDropPreview(null)
    }
    window.addEventListener('dragend', clear)
    window.addEventListener('drop', clear)
    return () => {
      window.removeEventListener('dragend', clear)
      window.removeEventListener('drop', clear)
    }
  }, [dropPreview])

  const onEventContextMenu = (e: React.MouseEvent, event: WeekEvent): void => {
    e.preventDefault()
    setMenu({ x: e.clientX, y: e.clientY, eventId: event.id })
  }

  const onCanvasDoubleClick = (e: React.MouseEvent): void => {
    const target = e.target as Element
    if (target.closest('.day-event')) return
    const y = contentY(e.clientY)
    openCreate(clampEventStart(minuteFromOffsetY(y - DAY_PAD_PX, DAY_HOUR_PX), 60))
  }

  const onCanvasClick = (e: React.MouseEvent): void => {
    const now = performance.now()
    const wasDragging = now < suppressCanvasClickUntilRef.current
    suppressCanvasClickUntilRef.current = 0
    const target = e.target as Element
    if (target.closest('.day-event')) return
    const pointerType =
      (e.nativeEvent as MouseEvent & { pointerType?: string }).pointerType ?? lastPointerTypeRef.current
    if (!shouldCreateOnCanvasClick(pointerType, e.detail, wasDragging)) return
    const y = contentY(e.clientY)
    openCreate(clampEventStart(minuteFromOffsetY(y - DAY_PAD_PX, DAY_HOUR_PX), 60))
  }

  const getDropPreview = (target: PresetDragTarget, clientY: number): DropPreview | null => {
    const minute = minuteFromOffsetY(contentY(clientY) - DAY_PAD_PX, DAY_HOUR_PX)
    if (target.kind === 'commitment') {
      const item = available.find(({ id }) => id === target.id)
      if (!item) return null
      const duration = item.durationMin ?? 30
      const lastStart = Math.floor((DAY_END_MIN - duration) / SNAP_STEP_MIN) * SNAP_STEP_MIN
      const startMin = Math.max(DAY_START_MIN, Math.min(Math.round(minute / SNAP_STEP_MIN) * SNAP_STEP_MIN, lastStart))
      return { ...target, startMin, endMin: startMin + duration, color: QUADRANT_META[item.quadrant].color }
    }
    const preset = weekPresets.find(({ id }) => id === target.id)
    if (!preset) return null
    const startMin = clampEventStart(minute, preset.durationMin)
    return { ...target, startMin, endMin: startMin + preset.durationMin, color: preset.color }
  }

  const previewDrop = (target: PresetDragTarget, clientY: number): void => {
    const next = getDropPreview(target, clientY)
    setDropPreview((previous) => previous && next && previous.kind === next.kind && previous.id === next.id &&
      previous.startMin === next.startMin && previous.endMin === next.endMin && previous.color === next.color ? previous : next)
  }

  const commitPresetDrop = (target: PresetDragTarget, clientY: number): void => {
    const preview = getDropPreview(target, clientY)
    if (!preview) return
    const { startMin, endMin } = preview
    const conflicts = courses.some((course) => startMin < course.endMin && course.startMin < endMin)
    if (target.kind === 'commitment') {
      const item = available.find(({ id }) => id === target.id)
      if (!item) return
      if (conflicts || !scheduleCommitment(item.id, { date: dayKey, startMin, endMin })) {
        setScheduledCommitment({ item, startMin })
      }
      return
    }
    const preset = weekPresets.find(({ id }) => id === target.id)
    if (!preset) return
    if (conflicts) {
      openCreate(startMin, preset.id)
      return
    }
    addWeekEvent({
      date: dayKey,
      title: preset.title,
      color: preset.color,
      categoryId: preset.categoryId,
      quadrant: preset.quadrant,
      startMin,
      endMin,
      remark: preset.remark,
      presetId: preset.id
    })
  }

  const onDropPreset = (event: React.DragEvent): void => {
    const target = readPresetDragTarget(event.dataTransfer)
    if (!target) return
    event.preventDefault()
    setDropPreview(null)
    endPresetDrag()
    commitPresetDrop(target, event.clientY)
  }

  const touchHitsTimeline = (event: ReactPointerEvent<HTMLSpanElement>): boolean => {
    const hit = document.elementFromPoint(event.clientX, event.clientY)
    return Boolean(hit && canvasRef.current?.contains(hit))
  }

  const onPresetTouchStart = (event: ReactPointerEvent<HTMLSpanElement>, id: string): void => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return
    const source = event.currentTarget
    touchPresetDrag.current = { id, source, pointerId: event.pointerId, x: event.clientX, y: event.clientY, active: false }
    source.setPointerCapture(event.pointerId)
  }

  const onPresetTouchMove = (event: ReactPointerEvent<HTMLSpanElement>): void => {
    const session = touchPresetDrag.current
    if (!session || session.pointerId !== event.pointerId) return
    if (!session.active && Math.hypot(event.clientX - session.x, event.clientY - session.y) < 8) return
    session.active = true
    if (touchHitsTimeline(event)) previewDrop({ kind: 'commitment', id: session.id }, event.clientY)
    else setDropPreview(null)
  }

  const finishPresetTouch = (event: ReactPointerEvent<HTMLSpanElement>, drop: boolean): void => {
    const session = touchPresetDrag.current
    if (!session || session.pointerId !== event.pointerId) return
    cancelTouchPresetDrag()
    if (drop && session.active && touchHitsTimeline(event)) {
      suppressCanvasClickUntilRef.current = performance.now() + CLICK_SUPPRESS_MS
      commitPresetDrop({ kind: 'commitment', id: session.id }, event.clientY)
    }
  }

  const handleSnoozeEvent = (target: WeekEvent, selection: SnoozeSelection): void => {
    const duration = Math.max(SNAP_STEP_MIN, target.endMin - target.startMin)
    const dt = new Date(selection.iso)
    const rawStart = Math.round((dt.getHours() * 60 + dt.getMinutes()) / SNAP_STEP_MIN) * SNAP_STEP_MIN
    const clampedStart = clampEventStart(
      Math.max(DAY_START_MIN, Math.min(DAY_END_MIN - duration, rawStart)),
      duration
    )
    const clampedEnd = Math.min(DAY_END_MIN, clampedStart + duration)
    const prevSlot = { date: target.date, startMin: target.startMin, endMin: target.endMin }
    const result = updateWeekEvent(target.id, {
      date: selection.dateKey,
      startMin: clampedStart,
      endMin: clampedEnd
    })
    if (!result.ok) {
      setSnoozeError(
        result.reason === 'commitment-schedule'
          ? '该排程超出事项绑定期限，请先在待排事项调整期限。'
          : '无法推迟到所选时间。'
      )
      return
    }
    setSnoozeError('')
    setSnoozeTarget(null)
    pushUndo({
      label: `已推迟「${target.title}」`,
      detail: `${selection.dateKey} ${minutesToLabel(clampedStart)}–${minutesToLabel(clampedEnd)}`,
      restore: () => {
        useAppStore.getState().updateWeekEvent(target.id, prevSlot)
      }
    })
  }

  const executeDeleteTarget = (targetInfo: DeleteTarget): void => {
    if (targetInfo.kind === 'event') {
      const prevData = useAppStore.getState().data
      const target = prevData.weekEvents.find((ev) => ev.id === targetInfo.id)
      const prevWeekEvents = prevData.weekEvents
      const prevEvents = prevData.events
      deleteWeekEvent(targetInfo.id)
      if (target) {
        pushUndo({
          label: `已删除日程「${target.title}」`,
          restore: () => {
            useAppStore.setState((s) => ({
              data: { ...s.data, weekEvents: prevWeekEvents, events: prevEvents }
            }))
            useAppStore.getState().updateWeekEvent(target.id, { remark: target.remark })
          }
        })
      }
    } else {
      const prevPresets = useAppStore.getState().data.weekPresets
      const target = prevPresets.find((p) => p.id === targetInfo.id)
      deletePreset(targetInfo.id)
      if (target) {
        pushUndo({
          label: `已删除预设「${target.title}」`,
          restore: () => {
            useAppStore.setState((s) => ({
              data: { ...s.data, weekPresets: prevPresets }
            }))
            useAppStore.getState().updatePreset(target.id, { remark: target.remark })
          }
        })
      }
    }
  }

  const requestDeleteTarget = (targetInfo: DeleteTarget): void => {
    if (isMobileViewport()) {
      executeDeleteTarget(targetInfo)
    } else {
      setDeleteTarget(targetInfo)
    }
  }

  const handleConfirmDelete = (): void => {
    if (!deleteTarget) return
    executeDeleteTarget(deleteTarget)
  }

  const menuEvent = menu ? weekEvents.find((ev) => ev.id === menu.eventId) : undefined
  const dragEvent = drag ? weekEvents.find((ev) => ev.id === drag.id) : undefined
  const menuCommitment = commitments?.find((item) => item.id === menuEvent?.commitmentId && !item.completion && !item.canceledAt)
  const menuItems = menuEvent
    ? [
        ...(menuCommitment ? [{
          key: 'commitment-complete', label: '登记完成', danger: false,
          onSelect: (): void => setCompletion(menuCommitment)
        }] : []),
        {
          key: 'snooze',
          label: '推迟 / 改期',
          danger: false,
          onSelect: (): void => {
            setSnoozeError('')
            setSnoozeTarget(menuEvent)
          }
        },
        {
          key: 'edit',
          label: '修改信息',
          danger: false,
          onSelect: (): void => setForm({ kind: 'event-edit', event: menuEvent })
        },
        {
          key: 'delete',
          label: '删除',
          danger: true,
          onSelect: (): void =>
            requestDeleteTarget({ kind: 'event', id: menuEvent.id, title: menuEvent.title })
        }
      ]
    : []

  return (
    <div className={`day-page ${className ?? ''}`} onAnimationEnd={onAnimationEnd}>
      <div className="day-topbar">
        <button className="back-btn rbtn" title="返回周视图" aria-label="返回" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          <ResponsiveLabel full="返回" />
        </button>
        <button className="day-nav-btn" title="上一日" aria-label="上一日" onClick={() => onShiftDay(-1)}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <button className="day-nav-btn" title="下一日" aria-label="下一日" onClick={() => onShiftDay(1)}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <h2 className="day-title">{formatDayTitle(date)}</h2>
        {planBudget && <DayMoneyHud budget={planBudget} />}
        <button className="day-add-btn rbtn" title="添加日程" aria-label="添加" onClick={() => openCreate(defaultCreateStart())}>
          <Plus size={16} aria-hidden="true" />
          <ResponsiveLabel full="添加" />
        </button>
        {/* 日结分支 B 的出口，用户指定放右上角；只在补计划期间渲染（见 Props.onComplete）。 */}
        {onComplete && (
          <button className="day-done-btn rbtn" title="完成补计划" aria-label="完成" onClick={onComplete}>
            <Check size={16} aria-hidden="true" />
            <ResponsiveLabel full="完成" />
          </button>
        )}
      </div>
      {overlapsCourse && <p className="planner-temporary planner-error" role="status">当天有事项与课程时间重叠。</p>}
      {courses.some((course) => course.startMin < 420) && <p className="planner-temporary planner-muted">
        07:00 前的课程：{courses.filter((course) => course.startMin < 420).map((course) => course.title).join('、')}。请在课表查看完整时段。
      </p>}
      <div className={`day-body ${slideClass ?? ''}`} key={dayKey}>
        <div className="day-scroll" ref={scrollRef}>
          <div className="day-gutter">
            {HOURS.map((h, i) => (
              <div
                key={h}
                className="day-hour-label"
                style={{ height: i === HOURS.length - 1 ? DAY_PAD_PX : DAY_HOUR_PX }}
              >
                {minutesToLabel(h)}
              </div>
            ))}
            {showNow && (
              <span
                className="now-label"
                style={{ top: DAY_PAD_PX + eventTopPx(nowMin, DAY_HOUR_PX) }}
              >
                {minutesToLabel(nowMin)}
              </span>
            )}
          </div>
          <div
            ref={canvasRef}
            onPointerDownCapture={(e) => {
              lastPointerTypeRef.current = e.pointerType
              blockScroll.onPointerDown(e)
            }}
            onPointerMoveCapture={blockScroll.onPointerMove}
            onPointerUpCapture={blockScroll.onPointerUp}
            onPointerCancelCapture={blockScroll.onPointerCancel}
            className={`day-canvas${dropPreview ? ' drop-active' : ''}`}
            data-tutorial-id="day-canvas"
            /* 画布总高与左侧标尺列的内容高严格相等，两者一起决定滚动高度。 */
            style={{ height: CONTENT_H }}
            onPointerDown={gestures.onPointerDown}
            onPointerMove={gestures.onPointerMove}
            onPointerUp={gestures.onPointerUp}
            onPointerCancel={gestures.onPointerCancel}
            onClick={onCanvasClick}
            onDoubleClick={onCanvasDoubleClick}
            onDragOver={(e) => {
              // 只接管自家载荷；其他类型（例如从桌面拖进来一个文件）不 preventDefault，
              // 让浏览器保持"此处不可放置"的默认反馈。
              if (!carriesPresetDrag(e.dataTransfer.types)) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
              const target = getPresetDragTarget()
              if (target) previewDrop(target, e.clientY)
            }}
            onDragLeave={(e) => {
              // 在画布内部子元素之间移动同样会触发 dragleave，只认真正离开画布的那一次。
              const next = e.relatedTarget as Node | null
              if (next && e.currentTarget.contains(next)) return
              setDropPreview(null)
            }}
            onDrop={onDropPreset}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div
              className="day-grid-bg"
              style={{
                top: DAY_PAD_PX,
                height: GRID_H,
                backgroundImage: `repeating-linear-gradient(to bottom, var(--grid-line, rgba(255,255,255,0.06)) 0px, var(--grid-line, rgba(255,255,255,0.06)) 1px, transparent 1px, transparent ${DAY_HOUR_PX}px)`
              }}
            />
            {showNow && (
              <div
                className="now-line"
                style={{ top: DAY_PAD_PX + eventTopPx(nowMin, DAY_HOUR_PX) }}
              />
            )}
            {visibleCourses.map((course) => {
              const slot = dayLayoutMap.get(`c:${course.id}`)
              return (
                <CourseTimeBlock
                  key={course.id}
                  course={course}
                  hourPx={DAY_HOUR_PX}
                  padding={DAY_PAD_PX}
                  col={slot?.col}
                  cols={slot?.cols}
                  maxBottom={DAY_PAD_PX + GRID_H}
                  onOpen={() => setSelectedCourse(course)}
                />
              )
            })}
            {dayEvents.map((event) => {
              const rawHeight = eventHeightPx(event.startMin, event.endMin, DAY_HOUR_PX)
              const rawTop = DAY_PAD_PX + eventTopPx(event.startMin, DAY_HOUR_PX)
              const height = Math.max(DAY_MIN_BLOCK_H, rawHeight)
              const top = Math.min(rawTop, DAY_PAD_PX + GRID_H - height)
              const floatingTop = drag?.id === event.id ? drag.floatingTop : undefined
              const slot = dayLayoutMap.get(`e:${event.id}`)
              const isAlreadyBilledOrClosed = Boolean(
                excludedIds &&
                  (dayLedger?.settledAt != null ||
                    excludedIds.billedWeekEventIds.has(event.id) ||
                    dayBilledSources.has(event.id) ||
                    (event.quadrantEventId && dayBilledSources.has(event.quadrantEventId)) ||
                    (event.commitmentId &&
                      (excludedIds.billedCommitments.has(event.commitmentId) ||
                        excludedIds.closedCommitments.has(event.commitmentId))))
              )
              return (
                <EventBlock
                  key={event.id}
                  event={event}
                  interactive
                  costTC={moneyConfig && !isAlreadyBilledOrClosed ? estimateWeekEventCostTC(event, moneyConfig) : null}
                  dragOffset={floatingTop === undefined ? undefined : floatingTop - top}
                  armed={gestures.armedId === event.id}
                  top={top}
                  height={height}
                  col={floatingTop !== undefined ? 0 : slot?.col}
                  cols={floatingTop !== undefined ? 1 : slot?.cols}
                  onContextMenu={onEventContextMenu}
                  onEdit={(ev) => setForm({ kind: 'event-edit', event: ev })}
                />
              )
            })}
            {drag && drag.snapStart !== null && drag.snapStart !== drag.originStart && dragEvent && (
              <div
                className="day-event-ghost"
                style={{
                  top: DAY_PAD_PX + eventTopPx(drag.snapStart, DAY_HOUR_PX),
                  height: drag.height,
                  background: withAlpha(dragEvent.color, 0.22),
                  borderColor: withAlpha(dragEvent.color, 0.9)
                }}
              >
                <span className="day-event-ghost-time">
                  {minutesToLabel(drag.snapStart)}-{minutesToLabel(drag.snapStart + drag.duration)}
                </span>
              </div>
            )}
            {dropPreview && (
              <div
                className="day-event-ghost drop-preview"
                style={{
                  top: DAY_PAD_PX + eventTopPx(dropPreview.startMin, DAY_HOUR_PX),
                  height: eventHeightPx(
                    dropPreview.startMin,
                    dropPreview.endMin,
                    DAY_HOUR_PX
                  ),
                  background: withAlpha(dropPreview.color, 0.22),
                  borderColor: withAlpha(dropPreview.color, 0.9)
                }}
              >
                <span className="day-event-ghost-time">
                  {minutesToLabel(dropPreview.startMin)}-{minutesToLabel(dropPreview.endMin)}
                </span>
              </div>
            )}
          </div>
        </div>
        <PresetPanel
          presets={weekPresets}
          commitments={available}
          onSchedule={(item) => setScheduledCommitment({ item })}
          commitmentTouch={{ start: onPresetTouchStart, move: onPresetTouchMove, finish: finishPresetTouch }}
          onAdd={() => setForm({ kind: 'preset-create' })}
          onEdit={(preset) => setForm({ kind: 'preset-edit', preset })}
          onUse={(preset) => openCreate(defaultCreateStart(), preset.id)}
          onDelete={(preset) =>
            requestDeleteTarget({ kind: 'preset', id: preset.id, title: preset.title })
          }
          onReorder={setPresetOrder}
        />
      </div>
      <AnimatePresence>
        {form && <EventFormDialog key="event-form" form={form} onClose={() => setForm(null)} />}
        {scheduledCommitment && <CommitmentScheduleDialog key="commitment-schedule" commitment={scheduledCommitment.item} selectedDate={dayKey}
          initialStartMin={scheduledCommitment.startMin}
          onClose={() => setScheduledCommitment(null)} onSaved={(savedDate) => {
            setScheduledCommitment(null)
            if (savedDate !== dayKey) onShiftDay(Math.round((Date.parse(savedDate) - Date.parse(dayKey)) / 86_400_000))
          }} />}
        {completion && <CommitmentCompletionDialog key="commitment-completion" commitment={completion} defaultDate={dayKey} source="schedule" onClose={() => setCompletion(null)} />}
        {selectedCourse && <GlassModal key="course-details" onMaskClick={() => setSelectedCourse(null)}>
          <h3>{selectedCourse.title}</h3>
          <p>{selectedCourse.date} · {minutesToLabel(selectedCourse.startMin)}–{minutesToLabel(selectedCourse.endMin)}</p>
          {selectedCourse.location && <p>{selectedCourse.location}</p>}
          {selectedCourse.remark && <p>{selectedCourse.remark}</p>}
          <div className="modal-actions"><button className="modal-btn" type="button" onClick={() => setSelectedCourse(null)}>关闭</button></div>
        </GlassModal>}
        {snoozeTarget && (
          <GlassModal
            key="day-snooze"
            contentWidth="min(380px, calc(100vw - 2 * var(--modal-edge-x, 24px)))"
            onMaskClick={() => {
              setSnoozeTarget(null)
              setSnoozeError('')
            }}
          >
            <div className="planner-snooze-modal">
              <SnoozePicker
                title={`推迟「${snoozeTarget.title}」`}
                onSnooze={(sel) => handleSnoozeEvent(snoozeTarget, sel)}
              />
              {snoozeError && <p className="planner-error" role="alert">{snoozeError}</p>}
              <div className="modal-actions">
                <button
                  type="button"
                  className="modal-btn"
                  onClick={() => {
                    setSnoozeTarget(null)
                    setSnoozeError('')
                  }}
                >
                  关闭
                </button>
              </div>
            </div>
          </GlassModal>
        )}
        {deleteTarget && (
          <ConfirmDialog
            key="delete-target"
            message={`确定删除「${deleteTarget.title}」？`}
            onConfirm={handleConfirmDelete}
            onCancel={() => setDeleteTarget(null)}
          />
        )}
      </AnimatePresence>
      <AnimatedGlassMenu placement={menu} layerClassName="day-menu" items={menuItems}
        onClose={() => setMenu((current) => current === menu ? null : current)} />
      <span className="tick-sink">{tick}</span>
    </div>
  )
}
