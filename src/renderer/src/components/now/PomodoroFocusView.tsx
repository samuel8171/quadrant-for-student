import { memo, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Pause, PictureInPicture2, Play, RotateCcw, Settings2, SkipForward } from 'lucide-react'
import { isAndroidRuntime } from '../../lib/androidRuntime'
import { GLASS_MODAL_SPRING } from '../../lib/motion'
import { useEffectiveMotionMode } from '../../lib/motionSettings'
import { toggleAndroidPomodoroOverlay, usePomodoroOverlayStore } from '../../lib/pomodoroOverlaySettings'
import { useThemeStore } from '../../lib/themeSettings'
import type { PomodoroMode, PomodoroStatus } from '../../state/appStore'
import { useAppStore } from '../../state/appStore'
import { BottomSheet10 } from '../dawn/BottomSheet10'
import { DawnSignal } from '../dawn/DawnSignal'
import { FullscreenFrame, FullscreenToggleButton } from '../dawn/FullscreenFrame'
import { WheelPicker, type WheelColumnConfig } from '../dawn/WheelPicker'
import { clamp, isReducedMotion } from '../dawn/springPhysics'

const RING_RADIUS = 104
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

export function formatPomodoroTime(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

/**
 * Compute exact SVG progress ring offset and circular endpoint dot coordinates
 * on a 240x240 viewBox (center 120,120, radius 104, starting at 12 o'clock).
 */
export function computePomodoroRingGeometry(progressRaw: number): {
  progress: number
  circumference: number
  dashOffset: number
  dotX: number
  dotY: number
} {
  const progress = clamp(Number.isFinite(progressRaw) ? progressRaw : 0, 0, 1)
  const rad = (progress * 360 - 90) * (Math.PI / 180)
  return {
    progress,
    circumference: RING_CIRCUMFERENCE,
    dashOffset: RING_CIRCUMFERENCE * (1 - progress),
    dotX: 120 + RING_RADIUS * Math.cos(rad),
    dotY: 120 + RING_RADIUS * Math.sin(rad)
  }
}

/**
 * Build SVG pie/sector path for the active node inside the 4-node cycle indicator
 * (12x12 viewBox, center (6,6), radius 5, starting at 12 o'clock).
 */
export function buildCycleSectorPath(progressRaw: number): string {
  const p = clamp(progressRaw, 0, 1)
  if (p <= 0.001) return ''
  if (p >= 0.999) return 'M 6 1 A 5 5 0 1 1 5.999 1 Z'
  const angle = p * Math.PI * 2 - Math.PI / 2
  const x = 6 + 5 * Math.cos(angle)
  const y = 6 + 5 * Math.sin(angle)
  const largeArc = p > 0.5 ? 1 : 0
  return `M 6 6 L 6 1 A 5 5 0 ${largeArc} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`
}

/** Minimal linear desktop monitor SVG icon for Work Mode (spec Section 3.2). */
export function WorkMonitorIcon({ size = 20 }: { size?: number }): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="4" width="19" height="12.5" rx="2.2" />
      <path d="M8.5 20h7M12 16.5V20" />
    </svg>
  )
}

/** Minimal linear sprout / seedling SVG icon for Rest Mode (spec Section 3.2). */
export function RestSproutIcon({ size = 20 }: { size?: number }): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 21v-9" />
      <path d="M12 14c-4.2 0-7.5-3-7.5-7.2C8.6 6.8 12 9.8 12 14Z" />
      <path d="M12 12c3.8 0 7-2.7 7-6.5-3.8 0-7 2.7-7 6.5Z" />
    </svg>
  )
}

export function PomodoroCycleNodes({
  completedInCycle,
  cycleIndex,
  cyclesTotal = 4,
  activeProgress,
  mode
}: {
  completedInCycle: number
  cycleIndex: number
  cyclesTotal?: number
  activeProgress: number
  mode: PomodoroMode
}): JSX.Element {
  const count = Math.max(2, Math.min(8, Math.round(cyclesTotal)))
  return (
    <div
      className="now-pomo-cycles"
      role="img"
      aria-label={`番茄钟 ${count} 轮进度：已完成 ${completedInCycle} / ${count} 轮`}
    >
      {Array.from({ length: count }, (_, idx) => {
        const isDone = idx < completedInCycle
        const isCurrent = !isDone && idx === cycleIndex
        const sectorPath = isCurrent && mode === 'work' ? buildCycleSectorPath(activeProgress) : ''
        return (
          <svg
            key={idx}
            viewBox="0 0 12 12"
            width="12"
            height="12"
            className={`now-pomo-node${isDone ? ' is-done' : isCurrent ? ' is-current' : ' is-upcoming'}`}
            aria-hidden="true"
          >
            {isDone ? (
              <circle cx="6" cy="6" r="5" fill="currentColor" />
            ) : isCurrent ? (
              <>
                <circle
                  cx="6"
                  cy="6"
                  r="4.7"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.62"
                  strokeWidth="1.35"
                />
                {sectorPath && <path d={sectorPath} fill="currentColor" />}
                {mode === 'rest' && <circle cx="6" cy="6" r="2.2" fill="currentColor" />}
              </>
            ) : (
              <circle cx="6" cy="6" r="3.8" fill="currentColor" fillOpacity="0.34" />
            )}
          </svg>
        )
      })}
    </div>
  )
}

export function pomodoroDurationTotalMs(
  mode: PomodoroMode,
  workMin: number,
  restMin: number,
  longRestMin: number,
  completedInCycle: number,
  cyclesTotal = 4
): number {
  if (mode === 'work') return Math.max(1, workMin) * 60_000
  return Math.max(1, completedInCycle >= Math.max(2, cyclesTotal) ? longRestMin : restMin) * 60_000
}

function statusActionLabel(mode: PomodoroMode, status: PomodoroStatus): string {
  if (status === 'running') return '点击暂停'
  if (status === 'paused') return '已暂停 · 点击继续'
  return mode === 'work' ? '开始专注' : '开始休息'
}

function modeCaption(mode: PomodoroMode, status: PomodoroStatus): string {
  if (mode === 'work') {
    return status === 'paused' ? '专注已暂停' : '专注中'
  }
  return status === 'paused' ? '休息已暂停' : '休息中'
}

export interface PomodoroFocusViewProps {
  isMobile?: boolean
  /** Override open state (defaults to store `pomodoroFullscreen`) */
  open?: boolean
  onClose?: () => void
}

const WORK_PRESETS = [15, 20, 25, 30, 40, 45, 50, 60].map((v) => ({ value: v, label: `${v} 分` }))
const REST_PRESETS = [3, 5, 10, 15, 20].map((v) => ({ value: v, label: `${v} 分` }))
const CYCLE_PRESETS = [2, 3, 4, 5, 6, 7, 8].map((v) => ({ value: v, label: `${v} 轮` }))

export const PomodoroFocusView = memo(function PomodoroFocusView({
  isMobile = false,
  open: openProp,
  onClose: onCloseProp
}: PomodoroFocusViewProps): JSX.Element | null {
  const storeFullscreen = useAppStore((s) => s.pomodoroFullscreen)
  const expanded = openProp ?? storeFullscreen
  const mode = useAppStore((s) => s.pomodoroMode)
  const status = useAppStore((s) => s.pomodoroStatus)
  const workMin = useAppStore((s) => s.pomodoroWorkMin)
  const restMin = useAppStore((s) => s.pomodoroRestMin)
  const longRestMin = useAppStore((s) => s.pomodoroLongRestMin)
  const cyclesTotal = useAppStore((s) => s.pomodoroCyclesTotal)
  const cycleIndex = useAppStore((s) => s.pomodoroCycleIndex)
  const completedInCycle = useAppStore((s) => s.pomodoroCompletedInCycle)
  const liveRemainingMs = useAppStore((s) => (expanded ? s.pomodoroRemainingMs : -1))
  const remainingMs = liveRemainingMs >= 0 ? liveRemainingMs : useAppStore.getState().pomodoroRemainingMs
  const taskLabel = useAppStore((s) => s.pomodoroTaskLabel)

  const togglePomodoro = useAppStore((s) => s.togglePomodoro)
  const resetPomodoro = useAppStore((s) => s.resetPomodoro)
  const skipPomodoroPhase = useAppStore((s) => s.skipPomodoroPhase)
  const setPomodoroMode = useAppStore((s) => s.setPomodoroMode)
  const setPomodoroDurations = useAppStore((s) => s.setPomodoroDurations)
  const setPomodoroFullscreen = useAppStore((s) => s.setPomodoroFullscreen)
  const setPomodoroTaskLabel = useAppStore((s) => s.setPomodoroTaskLabel)

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [lockPulse, setLockPulse] = useState(0)
  const android = isAndroidRuntime()
  const overlayEnabled = usePomodoroOverlayStore((s) => s.enabled)
  const motionMode = useEffectiveMotionMode()
  const resolvedTheme = useThemeStore((s) => s.resolved)
  const isLight = resolvedTheme === 'light'
  const viewRef = useRef<HTMLDivElement>(null)
  const glowPosRef = useRef({ x: 50, y: 50, tx: 50, ty: 50, rafId: 0 })

  const close = onCloseProp ?? (() => setPomodoroFullscreen(false))
  const isRunning = status === 'running'
  const isTimeLocked = status !== 'idle' && remainingMs > 0

  // Dark-theme ambient blue glow:
  // - Idle/paused: smoothly follows pointer across the viewport
  // - Running: smoothly glides back to center (50%, 50%) and hands off to jellyfish breathing aura
  useEffect(() => {
    if (!expanded || isLight) return
    const el = viewRef.current
    if (!el) return
    const g = glowPosRef.current

    const paint = (): void => {
      el.style.setProperty('--pomo-glow-x', `${g.x.toFixed(2)}%`)
      el.style.setProperty('--pomo-glow-y', `${g.y.toFixed(2)}%`)
    }

    const tick = (): void => {
      g.rafId = 0
      if (isReducedMotion()) {
        g.x = g.tx
        g.y = g.ty
        paint()
        return
      }
      g.x += (g.tx - g.x) * 0.11
      g.y += (g.ty - g.y) * 0.11
      paint()
      if (Math.abs(g.tx - g.x) > 0.08 || Math.abs(g.ty - g.y) > 0.08) {
        g.rafId = requestAnimationFrame(tick)
      }
    }

    const wake = (): void => {
      if (!g.rafId) g.rafId = requestAnimationFrame(tick)
    }

    if (isRunning) {
      g.tx = 50
      g.ty = 50
      wake()
      return () => {
        if (g.rafId) {
          cancelAnimationFrame(g.rafId)
          g.rafId = 0
        }
      }
    }

    paint()
    const onMove = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') return
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      g.tx = clamp(((e.clientX - rect.left) / rect.width) * 100, 4, 96)
      g.ty = clamp(((e.clientY - rect.top) / rect.height) * 100, 4, 96)
      wake()
    }
    const onLeave = (): void => {
      g.tx = 50
      g.ty = 50
      wake()
    }

    el.addEventListener('pointermove', onMove, { passive: true })
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      if (g.rafId) {
        cancelAnimationFrame(g.rafId)
        g.rafId = 0
      }
    }
  }, [expanded, isLight, isRunning])

  // Space toggles Pause/Resume; Escape closes desktop settings popover before fullscreen
  useEffect(() => {
    if (!expanded) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && settingsOpen && !isMobile) {
        e.preventDefault()
        e.stopPropagation()
        setSettingsOpen(false)
        return
      }
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.code === 'Space') {
        e.preventDefault()
        togglePomodoro()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded, isMobile, settingsOpen, togglePomodoro])

  const totalMs = pomodoroDurationTotalMs(mode, workMin, restMin, longRestMin, completedInCycle, cyclesTotal)
  const elapsedProgress = clamp(1 - remainingMs / totalMs, 0, 1)
  const ring = computePomodoroRingGeometry(elapsedProgress)
  const timeStr = formatPomodoroTime(remainingMs)

  const wheelCols: WheelColumnConfig[] = [
    {
      id: 'workMin',
      options: WORK_PRESETS,
      value: WORK_PRESETS.some((o) => o.value === workMin) ? workMin : 25,
      loop: false,
      width: 82,
      ariaLabel: '专注时长'
    },
    {
      id: 'restMin',
      options: REST_PRESETS,
      value: REST_PRESETS.some((o) => o.value === restMin) ? restMin : 5,
      loop: false,
      width: 82,
      ariaLabel: '休息时长'
    },
    {
      id: 'cyclesTotal',
      options: CYCLE_PRESETS,
      value: CYCLE_PRESETS.some((o) => o.value === cyclesTotal) ? cyclesTotal : 4,
      loop: false,
      width: 74,
      ariaLabel: '周期数'
    }
  ]

  const settingsBody = (
    <div className="now-pomo-settings-body">
      <div className="now-pomo-settings-head">
        <span>专注时长</span>
        <span>休息时长</span>
        <span>周期数</span>
      </div>
      <div className={`now-pomo-wheel-wrap${isTimeLocked ? ' is-locked' : ''}`}>
        <WheelPicker
          columns={wheelCols}
          height={158}
          itemHeight={32}
          onChange={(colId, val) => {
            if (isTimeLocked) {
              setLockPulse((n) => n + 1)
              return
            }
            if (colId === 'workMin') setPomodoroDurations({ workMin: Number(val) })
            if (colId === 'restMin') setPomodoroDurations({ restMin: Number(val) })
            if (colId === 'cyclesTotal') setPomodoroDurations({ cyclesTotal: Number(val) })
          }}
          ariaLabel="番茄钟时长与周期设置"
        />
        {isTimeLocked && (
          <button
            type="button"
            className="now-pomo-wheel-shield"
            aria-label="当前计时未结束，请先重置计时后再修改时长"
            onClick={() => setLockPulse((n) => n + 1)}
          />
        )}
      </div>
      {isTimeLocked && (
        <div
          key={lockPulse}
          className={`now-pomo-lock-notice${lockPulse > 0 ? ' is-pulsing' : ''}`}
          role="alert"
        >
          <span>计时已开始且尚未结束，暂不可修改时长与周期。如需修改，请先重置当前计时。</span>
          <button
            type="button"
            className="now-pomo-lock-reset-btn"
            onClick={() => resetPomodoro()}
          >
            <RotateCcw size={12} aria-hidden="true" />
            <span>重置当前计时</span>
          </button>
        </div>
      )}
      <label className="now-pomo-task-field">
        <span>专注主题（可选）</span>
        <input
          value={taskLabel}
          placeholder="例如：完成周报、阅读第 3 章"
          onChange={(e) => setPomodoroTaskLabel(e.target.value)}
        />
      </label>
      {android && (
        <div className="now-pomo-overlay-setting">
          <div className="now-pomo-overlay-setting-copy">
            <span>番茄钟悬浮显示</span>
            <small>在所有应用上层显示，清后台后自动关闭</small>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={overlayEnabled}
            aria-label="番茄钟悬浮显示"
            className={`mine-switch${overlayEnabled ? ' on' : ''}`}
            onClick={() => void toggleAndroidPomodoroOverlay()}
          >
            <span className="mine-switch-knob" />
          </button>
        </div>
      )}
    </div>
  )

  return (
    <FullscreenFrame
      expanded={expanded}
      onClose={close}
      disableEscape={settingsOpen}
      className={`now-pomo-fs now-pomo-fs--${mode}`}
      ariaLabel={mode === 'work' ? '番茄钟专注模式' : '番茄钟休息模式'}
    >
      <div
        ref={viewRef}
        className={`now-pomo-view now-pomo-view--${mode}${isRunning ? ' is-running' : ''}${isLight ? ' is-light' : ' is-dark'}`}
      >
        {/* Dark theme only: large interactive mouse-tracking blue glow (idle) / jellyfish breathing glow (running) */}
        {!isLight && (
          <div
            className={`now-pomo-dark-glow${isRunning ? ' is-jellyfish' : ' is-tracking'}`}
            aria-hidden="true"
          >
            <span className="now-pomo-glow-orb" />
            <span className="now-pomo-jelly-bell" />
            <span className="now-pomo-jelly-plume" />
          </div>
        )}

        {/* Top Bar: Back arrow (screen left), cycle dots (strict viewport center), Settings + Fullscreen (screen right) */}
        <header className="now-pomo-topbar">
          <div className="now-pomo-topbar-left">
            <button
              type="button"
              className="now-pomo-icon-btn"
              aria-label="返回此刻页"
              title="返回"
              onClick={close}
            >
              <ArrowLeft size={20} />
            </button>
          </div>

          <PomodoroCycleNodes
            completedInCycle={completedInCycle}
            cycleIndex={cycleIndex}
            cyclesTotal={cyclesTotal}
            activeProgress={elapsedProgress}
            mode={mode}
          />

          <div className="now-pomo-topbar-right">
            {android && (
              <button
                type="button"
                className={`now-pomo-icon-btn${overlayEnabled ? ' is-active' : ''}`}
                aria-pressed={overlayEnabled}
                aria-label={overlayEnabled ? '关闭番茄钟悬浮窗' : '开启番茄钟悬浮窗'}
                title={overlayEnabled ? '关闭悬浮窗' : '开启悬浮窗'}
                onClick={() => void toggleAndroidPomodoroOverlay()}
              >
                <PictureInPicture2 size={18} />
              </button>
            )}
            <button
              type="button"
              className="now-pomo-icon-btn"
              aria-label="调整专注时长、休息时长与周期数"
              title="时长与周期设置"
              onClick={() => setSettingsOpen((v) => !v)}
            >
              <Settings2 size={18} />
            </button>
            <FullscreenToggleButton expanded={expanded} onToggle={close} size={36} className="now-pomo-fs-btn" />
          </div>
        </header>

        {/* Center Hero: Thin Progress Ring + Endpoint Dot + Tabular Countdown + Mode Icon & Label */}
        <main className="now-pomo-hero">
          <div className="now-pomo-ring-wrap">
            {/* Light theme only: Dawn Signal emerges naturally from behind the dial + translucent frosted disc partially veils animation */}
            {isLight && (
              <>
                <div className="now-pomo-signal-backdrop" aria-hidden="true">
                  <DawnSignal active={expanded && isRunning} tone={mode} size={isMobile ? 390 : 540} />
                </div>
                <span className="now-pomo-light-frost-disc" aria-hidden="true" />
              </>
            )}
            <svg viewBox="0 0 240 240" className="now-pomo-ring-svg" aria-hidden="true">
              <circle
                cx="120"
                cy="120"
                r={RING_RADIUS}
                fill="none"
                className="now-pomo-ring-track"
                strokeWidth="3"
              />
              <circle
                cx="120"
                cy="120"
                r={RING_RADIUS}
                fill="none"
                className="now-pomo-ring-progress"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={ring.circumference.toFixed(2)}
                strokeDashoffset={ring.dashOffset.toFixed(2)}
                transform="rotate(-90 120 120)"
              />
              <circle
                cx={ring.dotX.toFixed(2)}
                cy={ring.dotY.toFixed(2)}
                r="5.5"
                className="now-pomo-ring-dot"
              />
            </svg>

            <div className="now-pomo-ring-center">
              <div className="now-pomo-countdown" aria-live="off">
                {timeStr}
              </div>
              <div className="now-pomo-mode-row">
                {mode === 'work' ? <WorkMonitorIcon size={20} /> : <RestSproutIcon size={20} />}
                <span>{modeCaption(mode, status)}</span>
              </div>
              {taskLabel.trim() && <div className="now-pomo-task-pill">{taskLabel}</div>}
            </div>
          </div>
        </main>

        {/* Bottom Control: Single Prominent Round Pause/Resume Button + Status Label */}
        <footer className="now-pomo-controls">
          <button
            type="button"
            className={`now-pomo-primary-btn${status === 'running' ? ' is-running' : ''}`}
            aria-label={statusActionLabel(mode, status)}
            onClick={() => togglePomodoro()}
          >
            {status === 'running' ? (
              <Pause size={24} fill="currentColor" strokeWidth={1.6} />
            ) : (
              <Play size={24} fill="currentColor" strokeWidth={1.6} className="now-pomo-play-offset" />
            )}
          </button>
          <span className="now-pomo-status-text" role="status">
            {statusActionLabel(mode, status)}
          </span>

          <div className="now-pomo-secondary-row">
            <button
              type="button"
              className="now-pomo-ghost-btn"
              onClick={() => setPomodoroMode(mode === 'work' ? 'rest' : 'work')}
            >
              {mode === 'work' ? '切到休息' : '切到专注'}
            </button>
            <button type="button" className="now-pomo-ghost-btn" onClick={resetPomodoro}>
              <RotateCcw size={13} aria-hidden="true" />
              <span>重置</span>
            </button>
            <button type="button" className="now-pomo-ghost-btn" onClick={skipPomodoroPhase}>
              <SkipForward size={13} aria-hidden="true" />
              <span>下一阶段</span>
            </button>
          </div>
        </footer>

        {/* Desktop spring-zoom popover settings vs Mobile BottomSheet10 */}
        <AnimatePresence>
          {settingsOpen && !isMobile && (
            <motion.div
              key="pomo-desktop-popover"
              className="now-pomo-desktop-popover"
              role="dialog"
              aria-label="番茄钟设置"
              style={{ transformOrigin: 'top right' }}
              initial={
                motionMode === 'os-reduced'
                  ? false
                  : motionMode === 'reduced'
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.86, y: -8 }
              }
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={
                motionMode === 'os-reduced'
                  ? { opacity: 0, transition: { duration: 0 } }
                  : motionMode === 'reduced'
                    ? { opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } }
                    : { opacity: 0, scale: 0.9, y: -6, transition: { duration: 0.14, ease: 'easeIn' } }
              }
              transition={
                motionMode === 'os-reduced'
                  ? { duration: 0 }
                  : motionMode === 'reduced'
                    ? { duration: 0.16, ease: 'easeOut' }
                    : GLASS_MODAL_SPRING
              }
            >
              <div className="now-pomo-desktop-popover-head">
                <strong>时长与周期</strong>
                <button type="button" onClick={() => setSettingsOpen(false)}>
                  完成
                </button>
              </div>
              <div className="now-pomo-desktop-popover-scroll">
                {settingsBody}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {isMobile && (
          <BottomSheet10
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            initialDetent="half"
            title="番茄钟设置"
            disableSink
          >
            {settingsBody}
          </BottomSheet10>
        )}
      </div>
    </FullscreenFrame>
  )
})

export default PomodoroFocusView
