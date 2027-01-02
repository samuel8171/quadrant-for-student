import { AnimatePresence, motion } from 'motion/react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DayView from '../components/weekly/DayView'
import WeekOverview, { WeekOverviewControls } from '../components/weekly/WeekOverview'
import TimetablePage from './TimetablePage'
import CommitmentsPage from './CommitmentsPage'
import SettleCard from '../components/money/SettleCard'
import SettlePanel from '../components/money/SettlePanel'
import ResponsiveLabel from '../components/ResponsiveLabel'
import { ElasticTabs } from '../components/dawn/ElasticTabs'
import { GLASS_MODAL_SPRING } from '../lib/motion'
import { useMotionSettingsStore } from '../lib/motionSettings'
import { addDays, dateKey, mondayOf, parseDateKey } from '../lib/weekRules'
import { pendingDays } from '../../../shared/money'
import { useAppStore } from '../state/appStore'
import { useTutorialStore } from '../state/tutorialStore'
import '../styles/planner.css'

type WeeklyView = { kind: 'week'; monday: Date } | { kind: 'day'; date: string }
type DayMorphOrigin = { top: number; right: number; bottom: number; left: number; radius: string }
type DayMorphPhase = 'idle' | 'opening' | 'closing'
const FULL_CLIP = 'inset(0px 0px 0px 0px round 0px)'
const plannerSections = [
  ['week', '周计划', undefined],
  ['courses', '课表', undefined],
  ['commitments', '待排事项', '待排']
] as const
type PlannerSection = typeof plannerSections[number][0]
type PlannerSelection = { section: PlannerSection; entry?: 'from-left' | 'from-right' }

function originClip(origin: DayMorphOrigin): string {
  return `inset(${origin.top}px ${origin.right}px ${origin.bottom}px ${origin.left}px round ${origin.radius})`
}

/**
 * 周计划页 —— 同时是**日结卡片的宿主**（spec 7.1：卡片常驻在周计划页顶部）。
 *
 * 卡片只在这一页出现：它是「时间即金钱」唯一的日常入口，挂在用户每天都会打开的
 * 视图上比单开一个页面更贴合使用动线。周视图与日视图都要显示它（这里用一个
 * `.weekly-shell` 包住两者），否则从周视图点进某一天卡片就消失了。
 */
export default memo(function WeeklyPage(): JSX.Element {
  const shellRef = useRef<HTMLDivElement>(null)
  const morphTimerRef = useRef<number | null>(null)
  const [view, setView] = useState<WeeklyView>({ kind: 'week', monday: mondayOf(new Date()) })
  const [{ section, entry }, setSelection] = useState<PlannerSelection>({ section: 'week' })
  const [commitmentScope, setCommitmentScope] = useState<'day' | 'week'>('day')
  const [closing, setClosing] = useState(false)
  const [backAnim, setBackAnim] = useState(false)
  const [weekSlide, setWeekSlide] = useState<'left' | 'right' | null>(null)
  const [daySlide, setDaySlide] = useState<'left' | 'right' | null>(null)
  const [dayOrigin, setDayOrigin] = useState<DayMorphOrigin | null>(null)
  const [morphPhase, setMorphPhase] = useState<DayMorphPhase>('idle')
  const [settleOpen, setSettleOpen] = useState(false)
  /**
   * 非 null = 正在为日结的**分支 B** 补计划：这一天的日视图要多出一个右上角「完成」，
   * 点它回到日结页（spec R2 §4.3）。离开日视图时清掉，正常浏览日视图不再显示该按钮。
   */
  const [backfill, setBackfill] = useState<string | null>(null)

  const money = useAppStore((s) => s.data.money)
  const plannerTarget = useAppStore((s) => s.plannerTarget)
  const clearPlannerTarget = useAppStore((s) => s.clearPlannerTarget)

  /*
   * 待结算天数。`money` 的引用只要没变（store 每次改动都换新对象）就不重算，
   * 所以周视图/日视图之间的切换、动画重渲染都不会反复跑选择器。
   * 关闭开关或从未启用时恒为 0，卡片随之不渲染。
   *
   * `today` 每次渲染都现算、并进依赖（与 `SettlePanel`、`MinePage` 取法一致）：
   * 若只在 `[money]` 上记忆，跨零点后卡片计数会一直停在旧值，直到 `money` 再次变化
   * （往往要等到用户结算某一天），与面板当场算出的数字对不上。不引入轮询定时器 ——
   * 理由同 `MinePage`：`today` 只在渲染时有意义，而本页在交互/状态变化时必然重渲染。
   */
  const today = dateKey(new Date())
  const selectedDate = view.kind === 'day' ? view.date :
    dateKey(mondayOf(new Date())) === dateKey(view.monday) ? today : dateKey(view.monday)
  const pendingCount = useMemo(
    () => (money?.enabled === true ? pendingDays(money, today).length : 0),
    [money, today]
  )

  const selectSection = useCallback((next: PlannerSection, resetEntry = false): void => {
    setSelection((current) => {
      if (current.section === next) return resetEntry && current.entry ? { section: next } : current
      const previousIndex = plannerSections.findIndex(([key]) => key === current.section)
      const nextIndex = plannerSections.findIndex(([key]) => key === next)
      return { section: next, entry: nextIndex > previousIndex ? 'from-right' : 'from-left' }
    })
  }, [])

  const clearMorphTimer = useCallback((): void => {
    if (morphTimerRef.current !== null) {
      window.clearTimeout(morphTimerRef.current)
      morphTimerRef.current = null
    }
  }, [])

  useEffect(() => () => clearMorphTimer(), [clearMorphTimer])

  const measureOrigin = useCallback((originEl?: HTMLElement | null): DayMorphOrigin | null => {
    const shell = shellRef.current
    if (!shell || !originEl) return null
    const sr = shell.getBoundingClientRect()
    const er = originEl.getBoundingClientRect()
    if (!sr.width || !sr.height || !er.width || !er.height) return null
    const style = getComputedStyle(originEl)
    return {
      top: Math.max(0, Math.round(er.top - sr.top)),
      left: Math.max(0, Math.round(er.left - sr.left)),
      right: Math.max(0, Math.round(sr.right - er.right)),
      bottom: Math.max(0, Math.round(sr.bottom - er.bottom)),
      radius: style.borderTopLeftRadius && style.borderTopLeftRadius !== '0px' ? style.borderTopLeftRadius : '12px'
    }
  }, [])

  useEffect(() => {
    if (!plannerTarget) return
    clearMorphTimer()
    setBackfill(null)
    setClosing(false)
    setMorphPhase('idle')
    setDayOrigin(null)
    setWeekSlide(null)
    setDaySlide(null)
    if (plannerTarget.kind === 'week') {
      setView({ kind: 'week', monday: mondayOf(parseDateKey(plannerTarget.date)) })
      selectSection('week', true)
      setSettleOpen(false)
    } else {
      setView({ kind: 'day', date: plannerTarget.date })
      selectSection(plannerTarget.kind === 'courses' || plannerTarget.kind === 'commitments' ? plannerTarget.kind : 'week', true)
      setSettleOpen(plannerTarget.kind === 'settlement' && pendingCount > 0)
      if (plannerTarget.kind === 'commitments') setCommitmentScope(plannerTarget.scope ?? 'day')
    }
    clearPlannerTarget()
  }, [plannerTarget, pendingCount, clearPlannerTarget, selectSection, clearMorphTimer])

  const openDay = (key: string, originEl?: HTMLElement | null): void => {
    useTutorialStore.getState().signal('weekly-day-open')
    clearMorphTimer()
    selectSection('week', true)
    setBackAnim(false)
    setClosing(false)
    setDaySlide(null)
    const reduced =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      useMotionSettingsStore.getState().mode === 'reduced'
    const origin = reduced ? null : measureOrigin(originEl)
    setDayOrigin(origin)
    if (origin) {
      setMorphPhase('opening')
      morphTimerRef.current = window.setTimeout(() => setMorphPhase('idle'), 440)
    } else {
      setMorphPhase('idle')
    }
    setView({ kind: 'day', date: key })
  }

  const finishClose = useCallback((): void => {
    clearMorphTimer()
    setView((current) => {
      if (current.kind !== 'day') return current
      const day = parseDateKey(current.date)
      return { kind: 'week', monday: mondayOf(day) }
    })
    selectSection('week', true)
    setClosing(false)
    setMorphPhase('idle')
    setBackAnim(!dayOrigin)
  }, [clearMorphTimer, dayOrigin, selectSection])

  const closeDay = (): void => {
    clearMorphTimer()
    setBackfill(null)
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      useMotionSettingsStore.getState().mode === 'reduced'
    ) {
      finishClose()
      return
    }
    if (dayOrigin) {
      setMorphPhase('closing')
      morphTimerRef.current = window.setTimeout(() => finishClose(), 380)
    } else {
      setClosing(true)
    }
  }

  const shiftDay = (n: number): void => {
    if (view.kind !== 'day') return
    setDaySlide(n > 0 ? 'left' : 'right')
    setView({ kind: 'day', date: dateKey(addDays(parseDateKey(view.date), n)) })
  }

  const shiftWeek = (weeks: number): void => {
    if (view.kind !== 'week') return
    setWeekSlide(weeks > 0 ? 'left' : 'right')
    setView({ kind: 'week', monday: addDays(view.monday, weeks * 7) })
  }

  /**
   * 日结分支 B 的去程（spec R2 §4.3）：面板收起、视图切到该日的**时间轴**（日视图）。
   * 复用既有编辑器，不新建界面；`backfill` 让日视图多出一个右上角「完成」。
   */
  const openDayForBackfill = (date: string): void => {
    clearMorphTimer()
    selectSection('week', true)
    setBackfill(date)
    setSettleOpen(false)
    setBackAnim(false)
    setClosing(false)
    setDayOrigin(null)
    setMorphPhase('idle')
    setDaySlide(null)
    setView({ kind: 'day', date })
  }

  /** 日结分支 B 的回程：关掉补计划态、把日结面板重新打开（它仍会落在最早的那一天）。 */
  const finishBackfill = (): void => {
    setBackfill(null)
    setSettleOpen(true)
  }

  const dayViewClassName =
    morphPhase === 'opening'
      ? 'day-morph-entering'
      : morphPhase === 'closing'
        ? 'day-morph-exiting'
        : closing
          ? 'day-close'
          : entry || dayOrigin
            ? undefined
            : 'day-open'

  const content =
    view.kind === 'day' ? (
      <DayView
        date={parseDateKey(view.date)}
        onBack={closeDay}
        onShiftDay={shiftDay}
        onComplete={backfill ? finishBackfill : undefined}
        className={dayViewClassName}
        slideClass={daySlide ? `day-slide-${daySlide}` : undefined}
        onAnimationEnd={(e) => {
          if (closing && e.target === e.currentTarget &&
            (e.animationName === 'day-close' || e.animationName === 'glass-page-exit')) finishClose()
        }}
      />
    ) : (
      <WeekOverview
        monday={view.monday}
        onOpenDay={openDay}
        onOpenCommitments={() => selectSection('commitments')}
        className={backAnim && !entry ? 'page-enter-left' : undefined}
        slideClass={weekSlide ? `week-slide-${weekSlide}` : undefined}
      />
    )

  return (
    <div ref={shellRef} className={`weekly-shell${view.kind === 'day' && section === 'week' ? ' is-day-view' : ''}`}>
      {dayOrigin && morphPhase !== 'idle' && (
        <motion.div
          key={`day-morph-${morphPhase}`}
          className="day-morph-shell"
          aria-hidden="true"
          initial={{
            clipPath: morphPhase === 'opening' ? originClip(dayOrigin) : FULL_CLIP,
            opacity: morphPhase === 'opening' ? 0.94 : 1
          }}
          animate={{
            clipPath: morphPhase === 'opening' ? FULL_CLIP : originClip(dayOrigin),
            opacity: morphPhase === 'opening' ? 1 : 0.9
          }}
          transition={
            morphPhase === 'opening'
              ? { ...GLASS_MODAL_SPRING, restDelta: 0.8, restSpeed: 12 }
              : { ...GLASS_MODAL_SPRING, delay: 0.035, restDelta: 0.8, restSpeed: 12 }
          }
          onAnimationComplete={() => {
            if (morphPhase === 'opening') {
              clearMorphTimer()
              setMorphPhase('idle')
            } else if (morphPhase === 'closing') {
              finishClose()
            }
          }}
        />
      )}
      {!backfill && (view.kind === 'week' || section !== 'week') && <header className="planner-header">
        <nav className="planner-nav" aria-label="计划表页面">
          <ElasticTabs
            className="planner-nav-tabs"
            size="md"
            shape="rounded"
            semantics="pressed"
            ariaLabel="计划表页面"
            value={section}
            onChange={(next) => selectSection(next)}
            items={plannerSections.map(([key, label, shortLabel]) => ({
              value: key,
              label: <ResponsiveLabel full={label} short={shortLabel} />,
              className: 'rbtn',
              title: label,
              ariaLabel: label
            }))}
          />
        </nav>
        {section === 'week' && view.kind === 'week' && <WeekOverviewControls monday={view.monday} onShift={shiftWeek} />}
      </header>}
      <div className="planner-body" key={section} data-planner-direction={entry}>
        {section === 'week' && <><SettleCard count={pendingCount} onOpen={() => setSettleOpen(true)} />{content}</>}
        {section === 'courses' && <TimetablePage key={selectedDate} selectedDate={selectedDate} onOpenWeek={(date) => {
          setView({ kind: 'week', monday: mondayOf(parseDateKey(date)) })
          selectSection('week')
        }} />}
        {section === 'commitments' && <CommitmentsPage key={`${selectedDate}:${commitmentScope}`} selectedDate={selectedDate} initialScope={commitmentScope} onOpenDay={openDay} />}
      </div>
      <AnimatePresence>{settleOpen && (
        <SettlePanel key="settle-panel" onClose={() => setSettleOpen(false)} onOpenDay={openDayForBackfill} />
      )}
      </AnimatePresence>
    </div>
  )
})
