import { memo } from 'react'
import { Maximize2, Pause, PictureInPicture2, Play, RotateCcw } from 'lucide-react'
import { isAndroidRuntime } from '../../lib/androidRuntime'
import { toggleAndroidPomodoroOverlay, usePomodoroOverlayStore } from '../../lib/pomodoroOverlaySettings'
import { useAppStore } from '../../state/appStore'
import { GlassMetrics } from '../dawn/GlassMetrics'
import { clamp } from '../dawn/springPhysics'
import {
  PomodoroCycleNodes,
  RestSproutIcon,
  WorkMonitorIcon,
  computePomodoroRingGeometry,
  formatPomodoroTime,
  pomodoroDurationTotalMs
} from './PomodoroFocusView'

export interface NowPomodoroCardProps {
  active?: boolean
  compact?: boolean
  onOpenFocus?: () => void
}

export const NowPomodoroCard = memo(function NowPomodoroCard({
  active = true,
  compact = false,
  onOpenFocus
}: NowPomodoroCardProps): JSX.Element {
  const mode = useAppStore((s) => s.pomodoroMode)
  const status = useAppStore((s) => s.pomodoroStatus)
  const workMin = useAppStore((s) => s.pomodoroWorkMin)
  const restMin = useAppStore((s) => s.pomodoroRestMin)
  const longRestMin = useAppStore((s) => s.pomodoroLongRestMin)
  const cyclesTotal = useAppStore((s) => s.pomodoroCyclesTotal)
  const cycleIndex = useAppStore((s) => s.pomodoroCycleIndex)
  const completedInCycle = useAppStore((s) => s.pomodoroCompletedInCycle)
  const liveRemainingMs = useAppStore((s) => (active ? s.pomodoroRemainingMs : -1))
  const remainingMs = liveRemainingMs >= 0 ? liveRemainingMs : useAppStore.getState().pomodoroRemainingMs
  const taskLabel = useAppStore((s) => s.pomodoroTaskLabel)

  const togglePomodoro = useAppStore((s) => s.togglePomodoro)
  const resetPomodoro = useAppStore((s) => s.resetPomodoro)
  const setPomodoroFullscreen = useAppStore((s) => s.setPomodoroFullscreen)
  const android = isAndroidRuntime()
  const overlayEnabled = usePomodoroOverlayStore((s) => s.enabled)

  const totalMs = pomodoroDurationTotalMs(mode, workMin, restMin, longRestMin, completedInCycle, cyclesTotal)
  const progress = clamp(1 - remainingMs / totalMs, 0, 1)
  const ring = computePomodoroRingGeometry(progress)
  const timeStr = formatPomodoroTime(remainingMs)
  const openFull = onOpenFocus ?? (() => setPomodoroFullscreen(true))

  const statusBadge =
    status === 'running'
      ? mode === 'work'
        ? '专注中'
        : '休息中'
      : status === 'paused'
        ? '已暂停'
        : mode === 'work'
          ? '专注就绪'
          : '休息就绪'

  if (compact) {
    return (
      <GlassMetrics
        tone={mode === 'work' ? 'accent' : 'neutral'}
        className={`now-card now-card--compact now-pomo-card now-pomo-card--${mode}`}
      >
        <div className="now-card-head">
          <span className="now-card-eyebrow">
            {mode === 'work' ? <WorkMonitorIcon size={13} /> : <RestSproutIcon size={13} />}
            番茄钟
          </span>
          <span className="now-card-chip">{statusBadge}</span>
        </div>
        <div className="now-pomo-compact-body">
          <strong className="now-pomo-compact-time">{timeStr}</strong>
          <PomodoroCycleNodes
            completedInCycle={completedInCycle}
            cycleIndex={cycleIndex}
            cyclesTotal={cyclesTotal}
            activeProgress={progress}
            mode={mode}
          />
        </div>
      </GlassMetrics>
    )
  }

  return (
    <GlassMetrics
      tone={mode === 'work' ? 'accent' : 'neutral'}
      className={`now-card now-pomo-card now-pomo-card--${mode}`}
    >
      <div className="now-card-head">
        <span className="now-card-eyebrow">
          {mode === 'work' ? <WorkMonitorIcon size={14} /> : <RestSproutIcon size={14} />}
          番茄钟 · {statusBadge}
        </span>
        <div className="now-pomo-head-actions">
          {android && (
            <button
              type="button"
              className={`now-pomo-expand-btn now-pomo-overlay-btn${overlayEnabled ? ' is-active' : ''}`}
              aria-pressed={overlayEnabled}
              aria-label={overlayEnabled ? '关闭番茄钟悬浮窗' : '开启番茄钟悬浮窗'}
              title={overlayEnabled ? '关闭悬浮窗' : '开启悬浮窗'}
              onClick={() => void toggleAndroidPomodoroOverlay()}
            >
              <PictureInPicture2 size={13} aria-hidden="true" />
              <span>{overlayEnabled ? '悬浮中' : '悬浮窗'}</span>
            </button>
          )}
          <button
            type="button"
            className="now-pomo-expand-btn"
            aria-label="进入番茄钟全屏双模式"
            title="展开专注/休息全屏视图"
            onClick={openFull}
          >
            <Maximize2 size={13} aria-hidden="true" />
            <span>沉浸模式</span>
          </button>
        </div>
      </div>

      <div className="now-pomo-card-body">
        <button
          type="button"
          className="now-pomo-mini-dial"
          aria-label={`番茄钟 ${timeStr}，点击进入全屏视图`}
          onClick={openFull}
        >
          <svg viewBox="0 0 240 240" className="now-pomo-mini-svg" aria-hidden="true">
            <circle cx="120" cy="120" r="104" fill="none" className="now-pomo-ring-track" strokeWidth="4.5" />
            <circle
              cx="120"
              cy="120"
              r="104"
              fill="none"
              className="now-pomo-ring-progress"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={ring.circumference.toFixed(2)}
              strokeDashoffset={ring.dashOffset.toFixed(2)}
              transform="rotate(-90 120 120)"
            />
            <circle cx={ring.dotX.toFixed(2)} cy={ring.dotY.toFixed(2)} r="6.5" className="now-pomo-ring-dot" />
          </svg>
          <span className="now-pomo-mini-time">{timeStr}</span>
        </button>

        <div className="now-pomo-card-meta">
          <div className="now-pomo-cycle-row">
            <PomodoroCycleNodes
              completedInCycle={completedInCycle}
              cycleIndex={cycleIndex}
              cyclesTotal={cyclesTotal}
              activeProgress={progress}
              mode={mode}
            />
            <span className="now-pomo-cycle-count">
              {completedInCycle}/{cyclesTotal} 轮
            </span>
          </div>
          <p className="now-pomo-card-sub">
            {taskLabel.trim() || (mode === 'work' ? `本轮专注 ${workMin} 分钟` : `放松休息 ${restMin} 分钟`)}
          </p>
          <div className="now-pomo-card-actions">
            <button
              type="button"
              className={`now-pomo-card-cta${status === 'running' ? ' is-running' : ''}`}
              aria-label={status === 'running' ? '暂停番茄钟' : status === 'paused' ? '继续番茄钟' : '开始番茄钟'}
              title={status === 'running' ? '暂停' : status === 'paused' ? '继续' : '开始'}
              onClick={() => togglePomodoro()}
            >
              {status === 'running' ? (
                <Pause size={16} fill="currentColor" strokeWidth={1.6} />
              ) : (
                <Play size={16} fill="currentColor" strokeWidth={1.6} className="now-pomo-play-offset" />
              )}
            </button>
            {status !== 'idle' && (
              <button
                type="button"
                className="now-pomo-card-secondary"
                aria-label="重置当前轮次"
                title="重置"
                onClick={resetPomodoro}
              >
                <RotateCcw size={14} aria-hidden="true" />
              </button>
            )}
            <span className="now-pomo-card-state">
              {status === 'running' ? '计时中' : status === 'paused' ? '已暂停' : '点击开始'}
            </span>
          </div>
        </div>
      </div>
    </GlassMetrics>
  )
})

export default NowPomodoroCard
