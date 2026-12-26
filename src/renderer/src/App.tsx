import { useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import Sidebar from './components/Sidebar'
import DockGlass from './components/glass/DockGlass'
import LeaveConfirmDialog from './components/LeaveConfirmDialog'
import SplashScreen from './components/SplashScreen'
import TutorialOverlay from './components/tutorial/TutorialOverlay'
import { isEmptyData } from '../../shared/defaults'
import { useThemeStore } from './lib/themeSettings'
import { useIconStore } from './lib/iconSettings'
import { useSplashSettingsStore } from './lib/splashSettings'
import { useMotionSettingsStore } from './lib/motionSettings'
import { useTutorialStore } from './state/tutorialStore'
import GoalsPage from './pages/GoalsPage'
import QuadrantPage from './pages/QuadrantPage'
import WeeklyPage from './pages/WeeklyPage'
import ReviewPage from './pages/ReviewPage'
import MinePage from './pages/MinePage'
import { installInertialScroll } from './lib/inertialScroll'
import { useAppStore, type Page } from './state/appStore'
import { useAndroidShell } from './lib/useAndroidShell'

const PAGE_ORDER: Page[] = ['goals', 'quadrant', 'weekly', 'review', 'mine']

export default function App(): JSX.Element {
  const page = useAppStore((s) => s.page)
  const storageNotice = useAppStore((s) => s.storageNotice)
  const recoveryData = useAppStore((s) => s.recoveryMode ? s.data : null)
  const loaded = useAppStore((s) => s.loaded)
  const saveNow = useAppStore((s) => s.saveNow)
  const init = useAppStore((s) => s.init)
  const applyEscalations = useAppStore((s) => s.applyEscalations)
  const pendingPage = useAppStore((s) => s.pendingPage)
  const resolveLeave = useAppStore((s) => s.resolveLeave)
  useAndroidShell({ loaded, saveNow })

  const prevIndexRef = useRef(0)
  const firstRef = useRef(true)
  const welcomeCheckedRef = useRef(false)
  const [showSplash, setShowSplash] = useState<boolean>(() => useSplashSettingsStore.getState().enabled)
  const [appMountReady, setAppMountReady] = useState<boolean>(() => !useSplashSettingsStore.getState().enabled)
  useEffect(() => {
    useSplashSettingsStore.getState().setPlaying(showSplash)
    if (!showSplash) setAppMountReady(true)
  }, [showSplash])
  const resolvedTheme = useThemeStore((s) => s.resolved)
  const iconStyle = useIconStore((s) => s.style)
  const splashTargetBg = resolvedTheme === 'light' ? '#F5F3EF' : '#0F1115'
  const splashOverlay = (
    <AnimatePresence>
      {showSplash && (
        <SplashScreen
          key="app-splash"
          iconStyle={iconStyle}
          targetBackgroundColor={splashTargetBg}
          onReadyToMountApp={() => setAppMountReady(true)}
          onComplete={() => {
            setAppMountReady(true)
            setShowSplash(false)
          }}
        />
      )}
    </AnimatePresence>
  )
  const index = PAGE_ORDER.indexOf(page)
  const dir = index >= prevIndexRef.current ? 'up' : 'down'
  const motionMode = useMotionSettingsStore((s) => s.mode)
  const [mountedPages, setMountedPages] = useState<Page[]>(() => [page])

  useEffect(() => {
    setMountedPages((prev) => (prev.includes(page) ? prev : [...prev, page]))
  }, [page])

  // 空闲时按序静默预热其余主页面到 display:none 槽位，避免首次切换整页冷挂载导致的起播延迟。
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
  }, [loaded, appMountReady, showSplash, Boolean(recoveryData), motionMode])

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
                  {p === 'goals' && <GoalsPage />}
                  {p === 'quadrant' && <QuadrantPage active={isActive} />}
                  {p === 'weekly' && <WeeklyPage />}
                  {p === 'review' && <ReviewPage active={isActive} />}
                  {p === 'mine' && <MinePage active={isActive} />}
                </div>
              )
            })
          )}
        </main>
        {pendingPage && (
          <LeaveConfirmDialog
            onResolve={(action) => resolveLeave(action)}
            onCancel={() => resolveLeave('cancel')}
          />
        )}
        <TutorialOverlay />
      </div>
    )
  }

  return (
    <>
      {body}
      {splashOverlay}
    </>
  )
}
