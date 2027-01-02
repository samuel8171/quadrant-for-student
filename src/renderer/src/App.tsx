import { memo, useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { Maximize2, Pause, Play, RotateCcw, X } from 'lucide-react'
import Sidebar from './components/Sidebar'
import DockGlass from './components/glass/DockGlass'
import LeaveConfirmDialog from './components/LeaveConfirmDialog'
import SplashScreen from './components/SplashScreen'
import TutorialOverlay from './components/tutorial/TutorialOverlay'
import { MorphPill } from './components/dawn/MorphPill'
import { RewindUndo } from './components/dawn/RewindUndo'
import {
  PomodoroFocusView,
  RestSproutIcon,
  WorkMonitorIcon,
  formatPomodoroTime
} from './components/now/PomodoroFocusView'
import { isEmptyData } from '../../shared/defaults'
import { useIsMobileViewport } from './hooks/useIsMobileViewport'
import { useThemeStore } from './lib/themeSettings'
import { useIconStore } from './lib/iconSettings'
import { useEffectiveMotionMode } from './lib/motionSettings'
import { useSplashSettingsStore } from './lib/splashSettings'
import { usePomodoroOverlayStore } from './lib/pomodoroOverlaySettings'
import { useTutorialStore } from './state/tutorialStore'
import NowPage from './pages/NowPage'
import QuadrantPage from './pages/QuadrantPage'
import WeeklyPage from './pages/WeeklyPage'
import NotesPage from './pages/NotesPage'
import MinePage from './pages/MinePage'
import { installInertialScroll } from './lib/inertialScroll'
import { useAppStore, type Page } from './state/appStore'
import { isAndroidRuntime } from './lib/androidRuntime'
import { useAndroidShell } from './lib/useAndroidShell'

const PAGE_ORDER: Page[] = ['now', 'quadrant', 'weekly', 'notes', 'mine']
const SPLASH_PRELOAD_ORDER: Page[] = ['now', 'quadrant', 'weekly', 'mine', 'notes']
const SPLASH_PRELOAD_BUDGET_MS = 1150

/** 仅在 Android 运行时挂载的原生壳桥接层：把数据与番茄钟订阅隔离在叶子组件，避免根组件与五个常驻页面连带重渲染。 */
const AndroidShellBridge = memo(function AndroidShellBridge(props: {
  loaded: boolean
  saveNow: () => Promise<void>
}): null {
  useAndroidShell(props)
  return null
})

/** 全局唯一番茄钟计时器：仅订阅 running 布尔态，避免每 250ms 触发根组件重渲染。 */
const AppPomodoroTicker = memo(function AppPomodoroTicker(): null {
  const running = useAppStore((s) => s.pomodoroStatus === 'running')
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => useAppStore.getState().tickPomodoro(Date.now()), 250)
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') useAppStore.getState().tickPomodoro(Date.now())
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [running])
  return null
})

/** 移动端悬浮番茄钟胶囊：将高频 pomodoroRemainingMs 订阅隔离在自身内部。 */
const AppPomodoroPill = memo(function AppPomodoroPill(): JSX.Element | null {
  const pomodoroMode = useAppStore((s) => s.pomodoroMode)
  const pomodoroStatus = useAppStore((s) => s.pomodoroStatus)
  const pomodoroFullscreen = useAppStore((s) => s.pomodoroFullscreen)
  const pomodoroOverlayActive = usePomodoroOverlayStore((s) => s.activeOnScreen)
  const visible = !pomodoroOverlayActive && pomodoroStatus !== 'idle' && !pomodoroFullscreen
  const pomodoroRemainingMs = useAppStore((s) => (visible ? s.pomodoroRemainingMs : -1))
  const pomodoroTaskLabel = useAppStore((s) => s.pomodoroTaskLabel)
  const togglePomodoro = useAppStore((s) => s.togglePomodoro)
  const resetPomodoro = useAppStore((s) => s.resetPomodoro)
  const setPomodoroFullscreen = useAppStore((s) => s.setPomodoroFullscreen)
  const [morphOpen, setMorphOpen] = useState(false)

  useEffect(() => {
    if (pomodoroStatus === 'idle' || pomodoroFullscreen) setMorphOpen(false)
  }, [pomodoroStatus, pomodoroFullscreen])

  if (!visible) return null
  const displayRemainingMs = pomodoroRemainingMs >= 0 ? pomodoroRemainingMs : useAppStore.getState().pomodoroRemainingMs

  return (
    <MorphPill
      open={morphOpen}
      onOpenChange={setMorphOpen}
      placement="bottom"
      tone={pomodoroMode}
      compactWidth={148}
      compactHeight={40}
      expandedWidth={332}
      expandedHeight={176}
      ariaLabel={pomodoroMode === 'work' ? '番茄专注胶囊' : '番茄休息胶囊'}
      compactContent={
        <div className="app-pomo-pill-mini">
          <span className={`app-pomo-pill-dot app-pomo-pill-dot--${pomodoroMode}${pomodoroStatus === 'running' ? ' is-running' : ''}`} />
          {pomodoroMode === 'work' ? <WorkMonitorIcon size={14} /> : <RestSproutIcon size={14} />}
          <strong className="app-pomo-pill-time">{formatPomodoroTime(displayRemainingMs)}</strong>
        </div>
      }
      expandedContent={
        <div className="app-pomo-pill-full">
          <div className="app-pomo-pill-head">
            <div className="app-pomo-pill-meta">
              {pomodoroMode === 'work' ? <WorkMonitorIcon size={16} /> : <RestSproutIcon size={16} />}
              <span>
                {pomodoroMode === 'work'
                  ? pomodoroStatus === 'paused' ? '专注已暂停' : '专注中'
                  : pomodoroStatus === 'paused' ? '休息已暂停' : '休息中'}
              </span>
            </div>
            <button
              type="button"
              className="app-pomo-pill-close"
              aria-label="收起番茄钟胶囊"
              onClick={() => setMorphOpen(false)}
            >
              <X size={15} />
            </button>
          </div>
          <div className="app-pomo-pill-center">
            <strong className="app-pomo-pill-big-time">{formatPomodoroTime(displayRemainingMs)}</strong>
            {pomodoroTaskLabel.trim() && (
              <span className="app-pomo-pill-task">{pomodoroTaskLabel}</span>
            )}
          </div>
          <div className="app-pomo-pill-actions">
            <button
              type="button"
              className="app-pomo-pill-btn primary"
              onClick={() => togglePomodoro()}
            >
              {pomodoroStatus === 'running' ? <Pause size={14} /> : <Play size={14} />}
              <span>{pomodoroStatus === 'running' ? '暂停' : '继续'}</span>
            </button>
            <button
              type="button"
              className="app-pomo-pill-btn"
              onClick={resetPomodoro}
            >
              <RotateCcw size={14} />
              <span>重置</span>
            </button>
            <button
              type="button"
              className="app-pomo-pill-btn"
              onClick={() => {
                setMorphOpen(false)
                setPomodoroFullscreen(true)
              }}
            >
              <Maximize2 size={14} />
              <span>沉浸</span>
            </button>
          </div>
        </div>
      }
    />
  )
})

const AppPomodoroFullscreenFallback = memo(function AppPomodoroFullscreenFallback({
  isMobile
}: {
  isMobile: boolean
}): JSX.Element | null {
  const pomodoroFullscreen = useAppStore((s) => s.pomodoroFullscreen)
  if (!pomodoroFullscreen) return null
  return <PomodoroFocusView isMobile={isMobile} />
})

export default function App(): JSX.Element {
  const android = isAndroidRuntime()
  const page = useAppStore((s) => s.page)
  const motionMode = useEffectiveMotionMode()
  const storageNotice = useAppStore((s) => s.storageNotice)
  const recoveryData = useAppStore((s) => s.recoveryMode ? s.data : null)
  const loaded = useAppStore((s) => s.loaded)
  const saveNow = useAppStore((s) => s.saveNow)
  const init = useAppStore((s) => s.init)
  const applyEscalations = useAppStore((s) => s.applyEscalations)
  const pendingPage = useAppStore((s) => s.pendingPage)
  const pendingNotesTab = useAppStore((s) => s.pendingNotesTab)
  const pendingReviewClose = useAppStore((s) => s.pendingReviewClose)
  const resolveLeave = useAppStore((s) => s.resolveLeave)
  const undoEntry = useAppStore((s) => s.undoEntry)
  const executeUndo = useAppStore((s) => s.executeUndo)
  const dismissUndo = useAppStore((s) => s.dismissUndo)
  const isMobile = useIsMobileViewport()

  const prevIndexRef = useRef(0)
  const firstRef = useRef(true)
  const welcomeCheckedRef = useRef(false)
  const [showSplash, setShowSplash] = useState<boolean>(() => useSplashSettingsStore.getState().enabled)
  const [appMountReady, setAppMountReady] = useState<boolean>(() => !useSplashSettingsStore.getState().enabled)
  const [preloadDone, setPreloadDone] = useState<boolean>(() => !useSplashSettingsStore.getState().enabled)
  useEffect(() => {
    useSplashSettingsStore.getState().setPlaying(showSplash)
    if (!showSplash) {
      setAppMountReady(true)
      setPreloadDone(true)
    }
  }, [showSplash])
  const resolvedTheme = useThemeStore((s) => s.resolved)
  const iconStyle = useIconStore((s) => s.style)
  const splashTargetBg = resolvedTheme === 'light' ? '#F5F3EF' : '#0F1115'
  const splashHoldForPreload = !recoveryData && (!loaded || !preloadDone)
  const splashOverlay = (
    <AnimatePresence>
      {showSplash && (
        <SplashScreen
          key="app-splash"
          iconStyle={iconStyle}
          targetBackgroundColor={splashTargetBg}
          holdForPreload={splashHoldForPreload}
          maxHoldMs={1500}
          onReadyToMountApp={() => setAppMountReady(true)}
          onComplete={() => {
            setAppMountReady(true)
            setPreloadDone(true)
            setShowSplash(false)
          }}
        />
      )}
    </AnimatePresence>
  )
  const index = PAGE_ORDER.indexOf(page)
  const dir = index >= prevIndexRef.current ? 'up' : 'down'
  const [mountedPages, setMountedPages] = useState<Page[]>(() => [page])

  useEffect(() => {
    setMountedPages((prev) => (prev.includes(page) ? prev : [...prev, page]))
  }, [page])

  // 开屏静默分片预加载：在开屏定格与蓝色呼吸辉光阶段按优先级预热主页面与字体。
  useEffect(() => {
    if (!showSplash || preloadDone) return
    if (recoveryData) {
      setPreloadDone(true)
      return
    }
    if (!appMountReady || !loaded) return

    let cancelled = false
    const timers: number[] = []
    const rafs: number[] = []
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()

    const finishPreload = (): void => {
      if (!cancelled) setPreloadDone(true)
    }

    const waitFrame = (cb: () => void): void => {
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        rafs.push(window.requestAnimationFrame(() => {
          if (!cancelled) cb()
        }))
      } else {
        timers.push(window.setTimeout(() => {
          if (!cancelled) cb()
        }, 16))
      }
    }

    const fontReady =
      typeof document !== 'undefined' && document.fonts?.ready
        ? Promise.race([
            document.fonts.ready.catch(() => undefined),
            new Promise<void>((resolve) => {
              timers.push(window.setTimeout(resolve, 260))
            })
          ])
        : Promise.resolve()

    if (motionMode !== 'full') {
      void fontReady.then(() => waitFrame(finishPreload))
      return () => {
        cancelled = true
        timers.forEach((id) => window.clearTimeout(id))
        rafs.forEach((id) => window.cancelAnimationFrame(id))
      }
    }

    const queue = SPLASH_PRELOAD_ORDER.filter((p) => !mountedPages.includes(p))
    const step = (): void => {
      if (cancelled) return
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
      if (queue.length === 0 || now - startedAt >= SPLASH_PRELOAD_BUDGET_MS) {
        waitFrame(finishPreload)
        return
      }
      const nextPage = queue.shift()!
      setMountedPages((prev) => (prev.includes(nextPage) ? prev : [...prev, nextPage]))
      waitFrame(() => {
        timers.push(window.setTimeout(step, 28))
      })
    }

    void fontReady.then(() => {
      if (!cancelled) waitFrame(step)
    })

    return () => {
      cancelled = true
      timers.forEach((id) => window.clearTimeout(id))
      rafs.forEach((id) => window.cancelAnimationFrame(id))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSplash, preloadDone, Boolean(recoveryData), appMountReady, loaded, motionMode])

  // 空闲时按序静默预热其余主页面到 display:none 槽位（兜底开屏预算未覆盖的剩余页；「更少动画」改为按访问挂载）。
  useEffect(() => {
    if (motionMode !== 'full' || !loaded || !appMountReady || showSplash || recoveryData) return
    const pending = PAGE_ORDER.filter((p) => !mountedPages.includes(p))
    if (pending.length === 0) return
    let cancelled = false
    let timerId: number | undefined
    let idleId: number | undefined
    const scheduleNext = (): void => {
      const next = pending.shift()
      if (!next || cancelled) return
      setMountedPages((prev) => (prev.includes(next) ? prev : [...prev, next]))
      if (pending.length > 0 && !cancelled) {
        timerId = window.setTimeout(queue, 120)
      }
    }
    const queue = (): void => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(scheduleNext, { timeout: 300 })
      } else {
        timerId = window.setTimeout(scheduleNext, 60)
      }
    }
    timerId = window.setTimeout(queue, 180)
    return () => {
      cancelled = true
      if (timerId !== undefined) window.clearTimeout(timerId)
      if (idleId !== undefined && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motionMode, loaded, appMountReady, showSplash, Boolean(recoveryData)])

  useEffect(() => {
    prevIndexRef.current = index
    firstRef.current = false
  }, [index])

  useEffect(() => {
    void init()
    const timer = window.setInterval(() => { if (!useAppStore.getState().recoveryMode) applyEscalations() }, 60_000)
    const dispose = installInertialScroll()
    return () => {
      window.clearInterval(timer)
      dispose()
    }
  }, [init, applyEscalations])

  useEffect(() => {
    if (!loaded || recoveryData || showSplash || welcomeCheckedRef.current) return
    welcomeCheckedRef.current = true
    useTutorialStore.getState().maybePromptWelcome(isEmptyData(useAppStore.getState().data))
  }, [loaded, recoveryData, showSplash])

  useEffect(() => {
    // 保存防抖是 500ms，而浏览器/Electron 关闭页面时不会等定时器。
    const onHide = (): void => { void saveNow().catch(() => undefined) }
    window.addEventListener('pagehide', onHide)
    window.addEventListener('beforeunload', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('beforeunload', onHide)
    }
  }, [saveNow])

  // 始终把 {splashOverlay} 固定在根 Fragment 的同一稳定子节点位置，
  // 防止 loaded / appMountReady 切换时 React 卸载重挂开屏导致重播两遍。
  let body: JSX.Element | null = null
  if (!loaded || !appMountReady) {
    body = !showSplash ? <main role="status">{storageNotice || '正在读取存档…'}</main> : null
  } else {
    body = (
      <div className="app">
        <DockGlass />
        <Sidebar />
        <main className="content">
          {storageNotice && (
            <div className="storage-notice">
              <span role="status">{storageNotice}</span>
            </div>
          )}
          {recoveryData ? (
            <details className="storage-notice" open>
              <summary>可读存档内容</summary>
              <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {JSON.stringify(recoveryData, null, 2)}
              </pre>
            </details>
          ) : (
            PAGE_ORDER.map((p) => {
              if (!mountedPages.includes(p)) return null
              const isActive = page === p
              return (
                <div
                  key={p}
                  className={`page-switch${p === 'mine' ? ' page-switch--mine' : ''}${
                    isActive && !firstRef.current ? ` page-switch-${dir}` : ''
                  }`}
                  style={isActive ? undefined : { display: 'none' }}
                  aria-hidden={isActive ? undefined : true}
                >
                  {p === 'now' && <NowPage active={isActive} />}
                  {p === 'quadrant' && <QuadrantPage active={isActive} />}
                  {p === 'weekly' && <WeeklyPage />}
                  {p === 'notes' && <NotesPage active={isActive} />}
                  {p === 'mine' && <MinePage active={isActive} />}
                </div>
              )
            })
          )}
        </main>
        {(pendingPage || pendingNotesTab || pendingReviewClose) && (
          <LeaveConfirmDialog
            onResolve={(action) => resolveLeave(action)}
            onCancel={() => resolveLeave('cancel')}
          />
        )}
        {isMobile && !recoveryData && <AppPomodoroPill />}
        {!mountedPages.includes('now') && <AppPomodoroFullscreenFallback isMobile={isMobile} />}
        {isMobile && undoEntry && (
          <RewindUndo
            entryId={undoEntry.id}
            label={undoEntry.label}
            detail={undoEntry.detail}
            durationMs={undoEntry.durationMs}
            onRestore={executeUndo}
            onDismiss={dismissUndo}
          />
        )}
        <TutorialOverlay />
      </div>
    )
  }

  return (
    <>
      {android && (
        <AndroidShellBridge
          loaded={loaded}
          saveNow={saveNow}
        />
      )}
      <AppPomodoroTicker />
      {body}
      {splashOverlay}
    </>
  )
}
