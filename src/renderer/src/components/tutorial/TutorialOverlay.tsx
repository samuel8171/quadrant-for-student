import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, Eye, Sparkles, X } from 'lucide-react'
import { addDays, dateKey } from '../../../../shared/dateKey'
import { pendingDays } from '../../../../shared/money'
import { registerBuiltInPhotoUrl } from '../../lib/photoStore'
import { groupCountOf } from '../../lib/goalRules'
import { MOBILE_BREAKPOINT } from '../../lib/responsiveLayout'
import {
  TUTORIAL_COMMITMENT_ID,
  TUTORIAL_GOAL_ID,
  TUTORIAL_NOTE_ID,
  TUTORIAL_PHOTO_ID,
  TUTORIAL_SUBTASK_ID
} from '../../lib/tutorialFixtures'
import { useAppStore } from '../../state/appStore'
import { getActiveTutorialStep, useTutorialStore } from '../../state/tutorialStore'
import GlassModal from '../glass/GlassModal'
import { SpotlightHint } from '../dawn/SpotlightHint'
import tutorialCardPhotoUrl from '../../assets/tutorial-card-photo.svg'
import sampleTimetableUrl from '../../assets/tutorial-timetable-sample.jpg'
import './tutorial.css'

registerBuiltInPhotoUrl(TUTORIAL_PHOTO_ID, tutorialCardPhotoUrl)

interface Rect {
  left: number
  top: number
  width: number
  height: number
  radius?: number
}

function isClosingModalElement(el: HTMLElement): boolean {
  const modalMotion = el.closest<HTMLElement>('.gs-modal-motion')
  if (modalMotion && !modalMotion.hasAttribute('data-open')) return true
  return false
}

function resolveHighlightElement(el: HTMLElement, insideModal: boolean): HTMLElement {
  if (insideModal) {
    const sheet = el.closest<HTMLElement>('.dawn-sheet-panel')
    if (sheet) {
      const sr = sheet.getBoundingClientRect()
      if (sr.width > 0 && sr.height > 0) return sheet
    }
    // 桌面端 GlassModal：优先取不受形变弹簧位移影响的 .gs-dialog-body / .gs-modal-face，
    // 避免弹窗开关形变期间追随飞行中的 .gs-plate 造成提示卡瞬移抖动。
    const face = el.closest<HTMLElement>('.gs-dialog-body, .gs-modal-face')
    if (face) {
      const fr = face.getBoundingClientRect()
      if (fr.width > 0 && fr.height > 0) return face
    }
  }
  if (!insideModal && !el.closest('.gs-anchor')) return el
  const anchor = el.closest<HTMLElement>('.gs-anchor')
  if (anchor) {
    const plate = anchor.querySelector<HTMLElement>('.gs-plate')
    if (plate) {
      const pr = plate.getBoundingClientRect()
      if (pr.width > 0 && pr.height > 0) return plate
    }
    const surface = anchor.querySelector<HTMLElement>('.glass, .gs-panel, .gs-fallback')
    if (surface) {
      const sr = surface.getBoundingClientRect()
      if (sr.width > 0 && sr.height > 0) return surface
    }
  }
  return el.closest<HTMLElement>('.glass, .gs-panel, .gs-fallback') ?? el
}

function findVisibleTutorialElement(id: string, insideModal: boolean): HTMLElement | null {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(`[data-tutorial-id="${CSS.escape(id)}"]`))
  if (nodes.length === 0) return null
  const hasPageStack = Boolean(document.querySelector('.dawn-page-stack-portal'))
  const candidates = nodes.filter((el) => {
    if (el.closest('[aria-hidden="true"]')) return false
    if (isClosingModalElement(el)) return false
    const target = resolveHighlightElement(el, insideModal)
    const r = target.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  })
  if (candidates.length === 0) return null
  if (hasPageStack) {
    const inStack = candidates.find((el) => Boolean(el.closest('.dawn-page-stack-portal')))
    if (inStack) return inStack
  }
  return candidates[0]
}

function readSafeInsetPx(prop: '--safe-top' | '--safe-bottom'): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue(prop).trim()
  const n = Number.parseFloat(raw)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function measureTitlebarBottom(): number {
  const bar = document.querySelector<HTMLElement>('.desktop-titlebar')
  if (!bar) return 0
  return Math.max(0, Math.ceil(bar.getBoundingClientRect().bottom))
}

interface Baseline {
  eventsCount: number
  groupsCount: number
  weekEventsCount: number
  coursesCount: number
  commitmentsCount: number
  goalGroupsCount: number
  pendingSettleCount: number
  subtaskDone: boolean
  commitmentScheduled: boolean
  reviewSignature: string
  notesCount: number
  tutorialNoteState: string
  pomodoroActive: boolean
  signals: Record<string, number>
}

function getTutorialNoteSignature(notes: ReturnType<typeof useAppStore.getState>['data']['notes']): string {
  const note = notes?.find((n) => n.id === TUTORIAL_NOTE_ID)
  if (!note) return 'MISSING'
  return `${note.pinned}:${note.starred}:${note.done}:${note.snoozedUntil ?? ''}`
}

function captureBaseline(): Baseline {
  const app = useAppStore.getState()
  const tut = useTutorialStore.getState()
  const today = dateKey(new Date())
  const goal = app.data.goals.find((g) => g.id === TUTORIAL_GOAL_ID)
  const subtask = goal?.subtasks.find((s) => s.id === TUTORIAL_SUBTASK_ID)
  return {
    eventsCount: app.data.events.length,
    groupsCount: app.data.eventGroups?.length ?? 0,
    weekEventsCount: app.data.weekEvents.length,
    coursesCount: app.data.timetable?.courses.length ?? 0,
    commitmentsCount: app.data.commitments?.length ?? 0,
    goalGroupsCount: goal ? groupCountOf(goal) : 0,
    pendingSettleCount: app.data.money?.enabled ? pendingDays(app.data.money, today).length : 0,
    subtaskDone: Boolean(subtask?.done),
    commitmentScheduled: app.data.weekEvents.some((e) => e.commitmentId === TUTORIAL_COMMITMENT_ID),
    reviewSignature: `${app.reviewEdit.completion}:${app.reviewEdit.quality}:${app.reviewEdit.stress}`,
    notesCount: app.data.notes?.length ?? 0,
    tutorialNoteState: getTutorialNoteSignature(app.data.notes),
    pomodoroActive: app.pomodoroStatus === 'running' || app.pomodoroFullscreen,
    signals: { ...tut.signalSeq }
  }
}

function unionRects(rects: Rect[]): Rect | null {
  if (!rects.length) return null
  const left = Math.min(...rects.map((r) => r.left))
  const top = Math.min(...rects.map((r) => r.top))
  const right = Math.max(...rects.map((r) => r.left + r.width))
  const bottom = Math.max(...rects.map((r) => r.top + r.height))
  return { left, top, width: right - left, height: bottom - top }
}

function clampRect(rect: Rect, pad: number): Rect {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const left = Math.max(0, rect.left - pad)
  const top = Math.max(0, rect.top - pad)
  const right = Math.min(vw, rect.left + rect.width + pad)
  const bottom = Math.min(vh, rect.top + rect.height + pad)
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) }
}

function useIsNarrow(): boolean {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth <= MOBILE_BREAKPOINT
  )
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`)
    const update = (): void => setNarrow(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return narrow
}

export default memo(function TutorialOverlay(): JSX.Element | null {
  const active = useTutorialStore((s) => s.active)
  const mode = useTutorialStore((s) => s.mode)
  const moduleId = useTutorialStore((s) => s.moduleId)
  const stepIndex = useTutorialStore((s) => s.stepIndex)
  const stepSuccess = useTutorialStore((s) => s.stepSuccess)
  const showWelcome = useTutorialStore((s) => s.showWelcome)
  const showCompletionChoice = useTutorialStore((s) => s.showCompletionChoice)
  const ocrBusy = useTutorialStore((s) => s.ocrBusy)
  const ocrProgress = useTutorialStore((s) => s.ocrProgress)
  const ocrError = useTutorialStore((s) => s.ocrError)
  const advanceStep = useTutorialStore((s) => s.advanceStep)
  const triggerStepSuccess = useTutorialStore((s) => s.triggerStepSuccess)
  const exitTutorial = useTutorialStore((s) => s.exitTutorial)
  const dismissWelcome = useTutorialStore((s) => s.dismissWelcome)
  const startFullTour = useTutorialStore((s) => s.startFullTour)
  const runSampleOcr = useTutorialStore((s) => s.runSampleOcr)

  const narrow = useIsNarrow()
  const activeMeta = useMemo(
    () => getActiveTutorialStep({ active, moduleId, stepIndex }),
    [active, moduleId, stepIndex]
  )

  const baselineRef = useRef<Baseline | null>(null)
  const detailOpenedRef = useRef(false)
  const prevModuleIdRef = useRef<string | null>(null)
  const prevStepIdRef = useRef<string | null>(null)
  const pomodoroStartedInTutorialRef = useRef<boolean>(false)
  const pomodoroWasIdleRef = useRef<boolean>(false)
  const scrolledStepKeyRef = useRef<string>('')
  const popoverRef = useRef<HTMLDivElement>(null)
  const [hintToast, setHintToast] = useState('')
  const [targetRects, setTargetRects] = useState<Rect[]>([])
  const [modalOpenForStep, setModalOpenForStep] = useState(false)
  const [detailOpenedInStep, setDetailOpenedInStep] = useState(false)
  const [listEnteredInStep, setListEnteredInStep] = useState(false)
  const [occurrenceOpenedInStep, setOccurrenceOpenedInStep] = useState(false)
  const [popoverHeight, setPopoverHeight] = useState(220)
  const [popoverPositioned, setPopoverPositioned] = useState(false)
  const [viewportSize, setViewportSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800
  }))
  const [titlebarBottom, setTitlebarBottom] = useState(0)
  const [inPageStack, setInPageStack] = useState(false)
  const [modalActionsTop, setModalActionsTop] = useState<number | null>(null)

  useEffect(() => {
    if (!active) {
      setPopoverPositioned(false)
      return
    }
    const raf = requestAnimationFrame(() => setPopoverPositioned(true))
    const onResize = (): void => setViewportSize({ w: window.innerWidth, h: window.innerHeight })
    onResize()
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
    }
  }, [active])

  // 教程激活期间标记根节点，供移动端隐藏底栏 PrismDock 避免重叠
  useEffect(() => {
    if (active) {
      document.documentElement.dataset.tutorialActive = 'true'
    } else {
      delete document.documentElement.dataset.tutorialActive
    }
    return () => {
      delete document.documentElement.dataset.tutorialActive
    }
  }, [active])

  // 步骤切换时：自动导航 + 记录基线
  useEffect(() => {
    const cleanupTutorialPomodoro = (): void => {
      const app = useAppStore.getState()
      if (app.pomodoroFullscreen) app.setPomodoroFullscreen(false)
      if (pomodoroStartedInTutorialRef.current) {
        if (pomodoroWasIdleRef.current) app.resetPomodoro()
        else if (app.pomodoroStatus === 'running') app.pausePomodoro()
        pomodoroStartedInTutorialRef.current = false
        pomodoroWasIdleRef.current = false
      }
    }

    if (!activeMeta) {
      if (prevModuleIdRef.current === 'goals' || showCompletionChoice) {
        const app = useAppStore.getState()
        if (app.activeGoalId) app.closeGoal()
        if (app.nowGoalsStackOpen) app.setNowGoalsStackOpen(false)
      }
      if (prevStepIdRef.current === 'now-pomodoro' || pomodoroStartedInTutorialRef.current) {
        cleanupTutorialPomodoro()
      }
      prevModuleIdRef.current = null
      prevStepIdRef.current = null
      scrolledStepKeyRef.current = ''
      baselineRef.current = null
      detailOpenedRef.current = false
      setModalOpenForStep(false)
      setDetailOpenedInStep(false)
      setListEnteredInStep(false)
      setOccurrenceOpenedInStep(false)
      setInPageStack(false)
      setModalActionsTop(null)
      return
    }
    const { step } = activeMeta
    const app = useAppStore.getState()
    const today = dateKey(new Date())
    const tomorrow = dateKey(addDays(new Date(), 1))

    if (prevStepIdRef.current === 'now-pomodoro' && step.id !== 'now-pomodoro') {
      cleanupTutorialPomodoro()
    }
    if (step.moduleId !== 'goals') {
      if (app.activeGoalId) app.closeGoal()
      if (app.nowGoalsStackOpen) app.setNowGoalsStackOpen(false)
    }
    prevModuleIdRef.current = step.moduleId
    prevStepIdRef.current = step.id
    scrolledStepKeyRef.current = ''

    if (step.moduleId === 'now') {
      app.setPage('now')
      if (app.activeGoalId) app.closeGoal()
      if (app.nowGoalsStackOpen) app.setNowGoalsStackOpen(false)
      if (app.pomodoroFullscreen) app.setPomodoroFullscreen(false)
      if (step.id === 'now-pomodoro') {
        pomodoroWasIdleRef.current = app.pomodoroStatus === 'idle'
        pomodoroStartedInTutorialRef.current = false
        if (app.pomodoroStatus === 'running') {
          app.pausePomodoro()
        }
      }
      const nowScrollEl = document.querySelector<HTMLElement>('.now-page')
      if (nowScrollEl) nowScrollEl.scrollTop = 0
      const contentEl = document.querySelector<HTMLElement>('.content')
      if (contentEl) contentEl.scrollTop = 0
    } else if (step.moduleId === 'quadrant') {
      app.setPage('quadrant')
    } else if (step.id === 'wm-enter-day') {
      app.openPlannerTarget({ kind: 'week', date: today })
    } else if (step.id === 'wm-drag-preset' || step.id === 'wm-hud') {
      if (app.page !== 'weekly' || !document.querySelector('.weekly-shell.is-day-view')) {
        app.openPlannerTarget({ kind: 'day', date: today })
      }
    } else if (step.id === 'wm-settle') {
      if (app.page !== 'weekly' || !document.querySelector('[data-tutorial-id="settle-card"]')) {
        app.openPlannerTarget({ kind: 'day', date: today })
      }
    } else if (step.id === 'wm-mine') {
      app.setPage('mine')
    } else if (step.moduleId === 'timetable-ocr') {
      if (app.page !== 'weekly' || stepIndex === 0) {
        app.openPlannerTarget({ kind: 'courses', date: today })
      }
    } else if (step.moduleId === 'commitments') {
      app.openPlannerTarget({ kind: 'commitments', date: tomorrow, scope: 'week' })
    } else if (step.id === 'goal-enter') {
      app.openGoalsView()
      app.closeGoal()
    } else if (step.id === 'goal-lock-check' || step.id === 'goal-add-group') {
      app.openGoalsView(TUTORIAL_GOAL_ID)
    } else if (step.moduleId === 'notes') {
      app.setPage('notes')
      app.requestNotesTab('notes')
    } else if (step.id === 'rev-slider') {
      app.openReview()
    } else if (step.id === 'app-appearance') {
      app.setPage('mine')
    }

    detailOpenedRef.current = false
    setModalOpenForStep(false)
    setDetailOpenedInStep(false)
    setListEnteredInStep(false)
    setOccurrenceOpenedInStep(false)
    setInPageStack(false)
    setModalActionsTop(null)
    // 稍微延后记录基线，确保导航相关的同步状态切换已经提交
    const raf = requestAnimationFrame(() => {
      const base = captureBaseline()
      baselineRef.current = base
      // 若用户在 OCR 完成到切换提示的 380ms 过渡期内已抢先点了「确认导入」，立即跟进到下一步
      if (step.id === 'tt-ocr-confirm' && base.coursesCount > 1) {
        useTutorialStore.getState().triggerStepSuccess()
      }
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMeta?.step.id, showCompletionChoice])

  // 自动监听业务状态与视图信号推进步骤
  useEffect(() => {
    if (!activeMeta || stepSuccess) return
    const { step } = activeMeta

    const check = (): void => {
      const base = baselineRef.current
      if (!base) return
      const app = useAppStore.getState()
      const tut = useTutorialStore.getState()
      if (!tut.active || tut.stepSuccess) return

      const sigChanged = (name: string): boolean => (tut.signalSeq[name] ?? 0) > (base.signals[name] ?? 0)
      const today = dateKey(new Date())

      switch (step.id) {
        case 'now-pomodoro':
          if (!base.pomodoroActive && (app.pomodoroStatus === 'running' || app.pomodoroFullscreen)) {
            pomodoroStartedInTutorialRef.current = true
            tut.triggerStepSuccess()
          }
          break
        case 'q-create':
          if (app.data.events.length > base.eventsCount) tut.triggerStepSuccess()
          break
        case 'q-detail':
          if (sigChanged('quadrant-detail-open')) {
            detailOpenedRef.current = true
            setDetailOpenedInStep(true)
          }
          break
        case 'q-group':
          if ((app.data.eventGroups?.length ?? 0) > base.groupsCount) tut.triggerStepSuccess()
          break
        case 'q-list':
          if (sigChanged('quadrant-list')) {
            setListEnteredInStep(true)
          }
          break
        case 'wm-enter-day':
          if (sigChanged('weekly-day-open')) tut.triggerStepSuccess()
          break
        case 'wm-drag-preset':
          if (app.data.weekEvents.length > base.weekEventsCount) tut.triggerStepSuccess()
          break
        case 'wm-settle': {
          const pending = app.data.money?.enabled ? pendingDays(app.data.money, today).length : 0
          if (pending < base.pendingSettleCount || pending === 0) tut.triggerStepSuccess()
          break
        }
        case 'tt-ocr-run':
          if (sigChanged('timetable-import-open')) tut.triggerStepSuccess()
          break
        case 'tt-ocr-confirm':
          if ((app.data.timetable?.courses.length ?? 0) > base.coursesCount) tut.triggerStepSuccess()
          break
        case 'tt-override':
          if (sigChanged('timetable-occurrence-open')) {
            setOccurrenceOpenedInStep(true)
          }
          break
        case 'cm-bind':
          if ((app.data.commitments?.length ?? 0) > base.commitmentsCount) tut.triggerStepSuccess()
          break
        case 'cm-conflict':
          if (!base.commitmentScheduled && app.data.weekEvents.some((e) => e.commitmentId === TUTORIAL_COMMITMENT_ID)) {
            tut.triggerStepSuccess()
          }
          break
        case 'goal-enter':
          if (app.activeGoalId === TUTORIAL_GOAL_ID) tut.triggerStepSuccess()
          break
        case 'goal-lock-check': {
          const goal = app.data.goals.find((g) => g.id === TUTORIAL_GOAL_ID)
          const sub = goal?.subtasks.find((s) => s.id === TUTORIAL_SUBTASK_ID)
          if (sub?.done && !base.subtaskDone) tut.triggerStepSuccess()
          break
        }
        case 'goal-add-group': {
          const goal = app.data.goals.find((g) => g.id === TUTORIAL_GOAL_ID)
          if (goal && groupCountOf(goal) > base.goalGroupsCount) tut.triggerStepSuccess()
          break
        }
        case 'notes-quick-add':
          if ((app.data.notes?.length ?? 0) > base.notesCount) tut.triggerStepSuccess()
          break
        case 'notes-manage':
          if (getTutorialNoteSignature(app.data.notes) !== base.tutorialNoteState) {
            tut.triggerStepSuccess()
          }
          break
        case 'notes-to-review':
          if (app.notesTab === 'review') tut.triggerStepSuccess()
          break
        case 'rev-slider': {
          const sig = `${app.reviewEdit.completion}:${app.reviewEdit.quality}:${app.reviewEdit.stress}`
          if (sig !== base.reviewSignature) tut.triggerStepSuccess()
          break
        }
      }
    }

    const unsubApp = useAppStore.subscribe(check)
    const unsubTut = useTutorialStore.subscribe(check)
    return () => {
      unsubApp()
      unsubTut()
    }
  }, [activeMeta, stepSuccess])

  // 计算当前高亮锚点（对弹窗内步骤动态切换到 modal 模式，避免遮罩挡住弹窗交互）
  const activeStep = activeMeta?.step
  const freeInteract = activeStep?.id === 'q-list' && listEnteredInStep
  const effectiveInsideModal = Boolean(activeStep?.insideModal) || modalOpenForStep
  const rawTargets = useMemo(() => {
    if (!activeStep || freeInteract) return []
    if (activeStep.id === 'q-detail' && modalOpenForStep) return ['event-detail-modal']
    if (activeStep.id === 'wm-settle' && modalOpenForStep) return ['settle-panel-body']
    if (activeStep.id === 'tt-override' && modalOpenForStep) return ['timetable-occurrence-modal']
    if (activeStep.id === 'cm-bind' && modalOpenForStep) return ['commitment-bind-modal']
    if (activeStep.id === 'cm-conflict' && modalOpenForStep) return ['commitment-schedule-modal']
    return narrow && activeStep.mobileTargets ? activeStep.mobileTargets : activeStep.targets
  }, [activeStep, freeInteract, modalOpenForStep, narrow])

  useLayoutEffect(() => {
    if (!activeStep) {
      setTargetRects([])
      return
    }
    let raf = 0
    const measure = (): void => {
      // 动态检测弹窗是否已打开，避免外层聚光灯遮挡表单操作（忽略正在退场形变的弹窗）
      if (activeStep.id === 'q-detail') {
        const opened = Boolean(findVisibleTutorialElement('event-detail-modal', true))
        setModalOpenForStep((prev) => (prev === opened ? prev : opened))
        if (opened) {
          detailOpenedRef.current = true
          setDetailOpenedInStep((prev) => (prev ? prev : true))
        } else if (detailOpenedRef.current) {
          const tut = useTutorialStore.getState()
          if (tut.active && !tut.stepSuccess) tut.triggerStepSuccess()
        }
      } else if (activeStep.id === 'q-list') {
        const inList = Boolean(document.querySelector('[data-quadrant-view="list"]'))
        if (inList) setListEnteredInStep((prev) => (prev ? prev : true))
        const opened = Boolean(findVisibleTutorialElement('event-detail-modal', true))
        setModalOpenForStep((prev) => (prev === opened ? prev : opened))
      } else if (activeStep.id === 'wm-settle') {
        const opened = Boolean(findVisibleTutorialElement('settle-panel-body', true))
        setModalOpenForStep((prev) => (prev === opened ? prev : opened))
      } else if (activeStep.id === 'tt-override') {
        const opened = Boolean(findVisibleTutorialElement('timetable-occurrence-modal', true))
        setModalOpenForStep((prev) => (prev === opened ? prev : opened))
        if (opened) setOccurrenceOpenedInStep((prev) => (prev ? prev : true))
      } else if (activeStep.id === 'cm-bind') {
        const opened = Boolean(findVisibleTutorialElement('commitment-bind-modal', true))
        setModalOpenForStep((prev) => (prev === opened ? prev : opened))
      } else if (activeStep.id === 'cm-conflict') {
        const opened = Boolean(findVisibleTutorialElement('commitment-schedule-modal', true))
        setModalOpenForStep((prev) => (prev === opened ? prev : opened))
      }

      const tb = measureTitlebarBottom()
      setTitlebarBottom((prev) => (prev === tb ? prev : tb))
      const ph = popoverRef.current?.getBoundingClientRect().height
      if (ph && ph > 0) {
        const rounded = Math.ceil(ph)
        setPopoverHeight((prev) => (Math.abs(prev - rounded) < 2 ? prev : rounded))
      }

      // 四象限拖拽卡片期间冻结聚光灯重测，避免触发 SVG iris 重绘与 React 重渲染导致拖动卡顿
      if (activeStep.moduleId === 'quadrant' && !effectiveInsideModal && document.querySelector('.event-card.dragging')) {
        return
      }

      if (freeInteract) {
        setTargetRects((prev) => (prev.length === 0 ? prev : []))
        setInPageStack((prev) => (prev ? false : prev))
        setModalActionsTop((prev) => (prev === null ? prev : null))
        return
      }

      if (narrow && effectiveInsideModal) {
        const actionsEl = document.querySelector<HTMLElement>('.dawn-sheet-panel .modal-actions, .dawn-sheet-panel .settle-foot')
        const nextTop = actionsEl ? Math.ceil(actionsEl.getBoundingClientRect().top) : null
        setModalActionsTop((prev) => (prev === nextTop ? prev : nextTop))
      } else {
        setModalActionsTop((prev) => (prev === null ? prev : null))
      }

      const stepScrollKey = `${activeStep.id}:${rawTargets.join(',')}`
      if (!effectiveInsideModal && rawTargets.length > 0 && scrolledStepKeyRef.current !== stepScrollKey) {
        const firstEl = findVisibleTutorialElement(rawTargets[0], false)
        if (firstEl) {
          scrolledStepKeyRef.current = stepScrollKey
          if (activeStep.id === 'wm-enter-day') {
            const grid = firstEl.closest<HTMLElement>('.week-grid')
            const scroller = grid?.querySelector<HTMLElement>('[data-overlayscrollbars-viewport]') ?? grid
            if (scroller && scroller.scrollWidth > scroller.clientWidth) {
              const gutter = grid?.querySelector<HTMLElement>('.week-gutter')
              const gutterW = gutter ? gutter.getBoundingClientRect().width : 0
              const elRect = firstEl.getBoundingClientRect()
              const scrollerRect = scroller.getBoundingClientRect()
              const visibleCenter = scrollerRect.left + gutterW + (scrollerRect.width - gutterW) / 2
              const elCenter = elRect.left + elRect.width / 2
              scroller.scrollLeft = Math.max(
                0,
                Math.min(scroller.scrollLeft + (elCenter - visibleCenter), scroller.scrollWidth - scroller.clientWidth)
              )
            }
            firstEl.scrollIntoView({ inline: 'center', block: 'nearest' })
          } else if (activeStep.moduleId === 'goals') {
            firstEl.scrollIntoView({ block: 'center', inline: 'nearest' })
          } else {
            const r = firstEl.getBoundingClientRect()
            if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) {
              firstEl.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
            }
          }
          cancelAnimationFrame(raf)
          raf = requestAnimationFrame(measure)
        }
      }

      const found: Rect[] = []
      let stackHit = false
      for (const id of rawTargets) {
        const el = findVisibleTutorialElement(id, effectiveInsideModal)
        if (!el) continue
        if (narrow && el.closest('.dawn-page-stack-portal')) stackHit = true
        const target = resolveHighlightElement(el, effectiveInsideModal)
        const r = target.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) {
          const parsedRadius = parseFloat(window.getComputedStyle(target).borderRadius)
          const radius = Number.isFinite(parsedRadius) && parsedRadius > 0 ? parsedRadius : 10
          found.push({ left: r.left, top: r.top, width: r.width, height: r.height, radius })
        }
      }
      setInPageStack((prev) => (prev === stackHit ? prev : stackHit))
      setTargetRects((prev) => {
        if (prev.length === found.length && prev.every((p, i) =>
          Math.abs(p.left - found[i].left) < 1 &&
          Math.abs(p.top - found[i].top) < 1 &&
          Math.abs(p.width - found[i].width) < 1 &&
          Math.abs(p.height - found[i].height) < 1 &&
          Math.abs((p.radius ?? 10) - (found[i].radius ?? 10)) < 1
        )) return prev
        return found
      })
    }

    const schedule = (): void => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(measure)
    }

    measure()

    const timer = window.setInterval(measure, effectiveInsideModal ? 50 : 180)
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, true)
    return () => {
      cancelAnimationFrame(raf)
      window.clearInterval(timer)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, true)
    }
  }, [activeStep, effectiveInsideModal, freeInteract, narrow, rawTargets])

  const union = unionRects(targetRects)
  const cutout = union && !effectiveInsideModal && !freeInteract ? clampRect(union, 8) : null

  const popoverStyle = useMemo<React.CSSProperties>(() => {
    const margin = 16
    const vw = viewportSize.w
    const vh = viewportSize.h
    const cardW = Math.min(360, vw - margin * 2)
    const safeTop = readSafeInsetPx('--safe-top')
    const safeBottom = readSafeInsetPx('--safe-bottom')
    const topMin = Math.max(12, titlebarBottom + 12) + safeTop
    const bottomMargin = Math.max(margin, safeBottom + 12)
    const maxTop = Math.max(topMin, vh - popoverHeight - bottomMargin)
    const clampTop = (val: number): number => Math.max(topMin, Math.min(val, maxTop))
    const clampLeft = (val: number, w: number): number => Math.max(margin, Math.min(val, vw - w - margin))
    const toStyle = (x: number, y: number, w: number): React.CSSProperties => ({
      width: w,
      transform: `translate3d(${Math.round(clampLeft(x, w))}px, ${Math.round(clampTop(y))}px, 0)`
    })

    const bottomRight = (): React.CSSProperties => toStyle(vw - cardW - margin, maxTop, cardW)
    const topCenter = (): React.CSSProperties => toStyle((vw - cardW) / 2, topMin, cardW)
    const bottomCenter = (): React.CSSProperties => toStyle((vw - cardW) / 2, maxTop, cardW)

    // 四象限画布/列表步骤：固定在最不干扰操作的角落（桌面右下角、手机底部），严禁吸附事件卡导致拖动卡顿或菜单开关瞬移
    if (activeStep?.moduleId === 'quadrant') {
      if (narrow) {
        if (effectiveInsideModal) {
          if (union && union.top - topMin >= popoverHeight + 10) return topCenter()
          const yAboveActions = modalActionsTop
            ? Math.max(topMin, Math.min(modalActionsTop - popoverHeight - 10, maxTop))
            : Math.max(topMin, vh - popoverHeight - Math.max(84, safeBottom + 84))
          return toStyle((vw - cardW) / 2, yAboveActions, cardW)
        }
        return freeInteract ? topCenter() : bottomCenter()
      }
      if (effectiveInsideModal && union) {
        const brX = vw - cardW - margin
        const overlapsBottomRight = union.left + union.width + 10 > brX && union.top + union.height + 10 > maxTop
        if (!overlapsBottomRight) return bottomRight()
        const rightSpace = vw - (union.left + union.width) - margin - 14
        if (rightSpace >= 250) {
          return toStyle(union.left + union.width + 14, union.top, Math.min(cardW, rightSpace))
        }
        const leftSpace = union.left - margin - 14
        if (leftSpace >= 250) {
          const w = Math.min(cardW, leftSpace)
          return toStyle(union.left - w - 14, union.top, w)
        }
      }
      return bottomRight()
    }

    if (effectiveInsideModal) {
      if (!narrow && union) {
        // 桌面端弹窗步骤优先停靠在弹窗右侧或左侧（宽弹窗允许卡片收窄至 250px），避免挡住标题与关闭按钮
        const rightSpace = vw - (union.left + union.width) - margin - 14
        if (rightSpace >= 250) {
          return toStyle(union.left + union.width + 14, union.top, Math.min(cardW, rightSpace))
        }
        const leftSpace = union.left - margin - 14
        if (leftSpace >= 250) {
          const w = Math.min(cardW, leftSpace)
          return toStyle(union.left - w - 14, union.top, w)
        }
        return topCenter()
      }
      if (union && union.top - topMin >= popoverHeight + 10) {
        return topCenter()
      }
      const yAboveActions = modalActionsTop
        ? Math.max(topMin, Math.min(modalActionsTop - popoverHeight - 10, maxTop))
        : Math.max(topMin, vh - popoverHeight - Math.max(84, safeBottom + 84))
      return toStyle((vw - cardW) / 2, yAboveActions, cardW)
    }
    if (freeInteract) {
      return narrow ? topCenter() : bottomRight()
    }
    if (narrow) {
      if (!cutout) return bottomCenter()
      const spaceAbove = cutout.top - topMin - 10
      const spaceBelow = vh - (cutout.top + cutout.height) - bottomMargin - 10
      const targetMidY = cutout.top + cutout.height / 2
      const placeBottom = targetMidY <= vh * 0.5
        ? (spaceBelow >= popoverHeight || spaceBelow >= spaceAbove)
        : (spaceAbove < popoverHeight && spaceBelow > spaceAbove)
      return placeBottom ? bottomCenter() : topCenter()
    }
    if (!cutout) {
      return toStyle((vw - cardW) / 2, (vh - popoverHeight) / 2, cardW)
    }
    const spaceBelow = vh - (cutout.top + cutout.height) - bottomMargin
    const spaceAbove = cutout.top - topMin
    const centeredLeft = clampLeft(cutout.left + cutout.width / 2 - cardW / 2, cardW)
    if (spaceBelow >= popoverHeight + 14) {
      return toStyle(centeredLeft, cutout.top + cutout.height + 14, cardW)
    }
    if (spaceAbove >= popoverHeight + 14) {
      return toStyle(centeredLeft, cutout.top - popoverHeight - 14, cardW)
    }
    const rightSpace = vw - (cutout.left + cutout.width)
    if (rightSpace >= cardW + margin + 16) {
      return toStyle(cutout.left + cutout.width + 16, cutout.top, cardW)
    }
    if (cutout.left >= cardW + margin + 16) {
      return toStyle(cutout.left - cardW - 16, cutout.top, cardW)
    }
    return bottomRight()
  }, [activeStep?.moduleId, cutout, effectiveInsideModal, freeInteract, modalActionsTop, narrow, popoverHeight, titlebarBottom, union, viewportSize.h, viewportSize.w])

  const handleSkipWelcome = (): void => {
    dismissWelcome()
    setHintToast('随时可在「我的 → 设置 → 新手教程」中分模块体验')
    window.setTimeout(() => setHintToast(''), 3200)
  }

  return (
    <>
      {hintToast && createPortal(
        <div className="tutorial-toast" role="status">{hintToast}</div>,
        document.body
      )}

      {showWelcome && (
        <GlassModal onMaskClick={handleSkipWelcome} contentWidth="min(460px, calc(100vw - 32px))" className="tutorial-modal">
          <div className="tutorial-welcome-head">
            <span className="tutorial-welcome-icon" aria-hidden="true"><Sparkles size={20} /></span>
            <div>
              <h3>欢迎使用象限 · 互动新手引导</h3>
              <p>用独立示例数据带你动手体验全部核心亮点，零污染你的真实记录。</p>
            </div>
          </div>
          <ul className="tutorial-welcome-list">
            <li>此刻首页：日历、时钟、点阵指标直达与双色番茄专注全屏</li>
            <li>四象限：新建卡片、查看事件详情、悬停叠放成组与自由操作列表视图</li>
            <li>周计划时间轴 + 金钱系统：预设拖拽、实时扣费 HUD 与模拟日结</li>
            <li>课表与离线 OCR、待排撞课检测、长期目标拆解、随记自然语言与周日复盘</li>
          </ul>
          <p className="tutorial-privacy-note">纯本地离线运行，零账号零上传（个人同步版同样支持按需体验）。</p>
          <div className="modal-actions">
            <button type="button" className="modal-btn" onClick={handleSkipWelcome}>
              跳过，直接开始
            </button>
            <button type="button" className="modal-btn primary" onClick={() => void startFullTour('first-launch')}>
              2 分钟互动上手（推荐）
            </button>
          </div>
        </GlassModal>
      )}

      {showCompletionChoice && (
        <GlassModal contentWidth="min(480px, calc(100vw - 32px))" className="tutorial-modal">
          <div className="tutorial-welcome-head">
            <span className="tutorial-welcome-icon is-done" aria-hidden="true"><CheckCircle2 size={22} /></span>
            <div>
              <h3>新手引导已完成</h3>
              <p>你已经体验完象限的全部核心工作流，随时可以在「我的 → 设置 → 新手教程」按模块重温。</p>
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="modal-btn" onClick={() => exitTutorial(true)}>
              保留示例继续改
            </button>
            <button type="button" className="modal-btn primary" onClick={() => exitTutorial(false)}>
              清空示例开始
            </button>
          </div>
        </GlassModal>
      )}

      <SpotlightHint
        active={Boolean(active && activeMeta && cutout)}
        targetRect={
          cutout
            ? {
                x: cutout.left,
                y: cutout.top,
                w: cutout.width,
                h: cutout.height,
                r: (union?.radius ?? 10) + 4
              }
            : null
        }
        padding={0}
        zIndex={inPageStack ? 120 : 48}
        interactiveCutout
        className={`tutorial-spotlight${stepSuccess ? ' is-success' : ''}`}
      />

      {active && activeMeta && createPortal(
        <>
          {(effectiveInsideModal || targetRects.length > 1 || stepSuccess) &&
            targetRects.map((rect, idx) => (
              <div
                key={`${activeMeta.step.id}-${idx}`}
                className={`tutorial-ring${effectiveInsideModal ? ' is-modal' : inPageStack ? ' is-stack' : ''}${stepSuccess ? ' is-success' : ''}`}
                style={{
                  left: 0,
                  top: 0,
                  transform: `translate3d(${rect.left - 4}px, ${rect.top - 4}px, 0)`,
                  width: rect.width + 8,
                  height: rect.height + 8,
                  borderRadius: (rect.radius ?? 10) + 4
                }}
              />
            ))}

          <div
            ref={popoverRef}
            className={`tutorial-popover${popoverPositioned ? ' is-positioned' : ''}${effectiveInsideModal ? ' is-modal-step' : ''}${stepSuccess ? ' is-success' : ''}`}
            style={popoverStyle}
            role="dialog"
            aria-label={activeMeta.step.title}
            aria-live="polite"
          >
            <div className="tutorial-popover-head">
              <span className="tutorial-meta">
                {activeMeta.module.title} · {stepIndex + 1}/{activeMeta.stepCount}
              </span>
              {stepSuccess && (
                <span className="tutorial-success-badge">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  已完成
                </span>
              )}
              {!stepSuccess && activeMeta.step.id === 'q-detail' && detailOpenedInStep && (
                <span className="tutorial-success-badge">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  已打开详情
                </span>
              )}
              {!stepSuccess && activeMeta.step.id === 'q-list' && listEnteredInStep && (
                <span className="tutorial-success-badge">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  已在列表视图
                </span>
              )}
              {!stepSuccess && activeMeta.step.id === 'tt-override' && occurrenceOpenedInStep && (
                <span className="tutorial-success-badge">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  已打开单次调课
                </span>
              )}
              <button type="button" className="tutorial-close-x" aria-label="退出教程" onClick={() => exitTutorial(false)}>
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <strong className="tutorial-step-title">{activeMeta.step.title}</strong>
            <p className="tutorial-instruction">
              {activeMeta.step.id === 'q-list' && listEnteredInStep
                ? '现在可以自由体验列表视图：展开卡组、跨象限拖动卡片或点开事件详情，准备好后点击下方按钮继续。'
                : narrow && activeMeta.step.mobileInstruction
                  ? activeMeta.step.mobileInstruction
                  : activeMeta.step.instruction}
            </p>
            <p className="tutorial-highlight">{activeMeta.step.highlight}</p>

            {activeMeta.step.actionKind === 'run-sample-ocr' && (
              <div className="tutorial-ocr-box">
                <img src={sampleTimetableUrl} alt="示例课表截图（i大工 第16周）" className="tutorial-ocr-thumb" />
                <div className="tutorial-ocr-actions">
                  <button
                    type="button"
                    className="tutorial-btn primary"
                    disabled={ocrBusy}
                    onClick={() => void runSampleOcr(false)}
                  >
                    {ocrBusy
                      ? `本机离线识图中 ${Math.round((ocrProgress ?? 0) * 100)}%`
                      : '用示例课表截图一键离线识图'}
                  </button>
                  <button
                    type="button"
                    className="tutorial-btn ghost"
                    disabled={ocrBusy}
                    onClick={() => void runSampleOcr(true)}
                  >
                    <Eye size={13} aria-hidden="true" />
                    跳过等待，直接看校对界面
                  </button>
                  {ocrError && <span className="tutorial-ocr-error" role="alert">{ocrError}</span>}
                </div>
              </div>
            )}

            <div className="tutorial-popover-actions">
              <button type="button" className="tutorial-btn ghost" onClick={() => exitTutorial(false)}>
                退出教程
              </button>
              <button type="button" className="tutorial-btn ghost" onClick={advanceStep}>
                跳过此步
              </button>
              {(activeMeta.step.manualContinue ||
                (activeMeta.step.id === 'q-detail' && detailOpenedInStep) ||
                (activeMeta.step.id === 'q-list' && listEnteredInStep) ||
                (activeMeta.step.id === 'tt-override' && occurrenceOpenedInStep)) && (
                <button type="button" className="tutorial-btn primary" onClick={advanceStep}>
                  {stepIndex + 1 === activeMeta.stepCount
                    ? (mode === 'single' ? '完成本模块' : activeMeta.isLastModule ? '完成引导' : '进入下一模块')
                    : '下一步'}
                </button>
              )}
            </div>
          </div>
        </>,
        document.body
      )}
    </>
  )
})
