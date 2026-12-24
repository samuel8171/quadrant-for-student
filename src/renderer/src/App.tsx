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
          onComplete={() => setShowSplash(false)}
        />
      )}
    </AnimatePresence>
  )
  const index = PAGE_ORDER.indexOf(page)
  const dir = index >= prevIndexRef.current ? 'up' : 'down'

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

  if (!loaded) return <>{splashOverlay}<main role="status">{storageNotice || '正在读取存档…'}</main></>

  return (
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
          <div
            className={`page-switch${page === 'mine' ? ' page-switch--mine' : ''}${firstRef.current ? '' : ` page-switch-${dir}`}`}
            key={page}
          >
            {page === 'goals' && <GoalsPage />}
            {page === 'quadrant' && <QuadrantPage />}
            {page === 'weekly' && <WeeklyPage />}
            {page === 'review' && <ReviewPage />}
            {page === 'mine' && <MinePage />}
          </div>
        )}
      </main>
      {pendingPage && (
        <LeaveConfirmDialog
          onResolve={(action) => resolveLeave(action)}
          onCancel={() => resolveLeave('cancel')}
        />
      )}
      <TutorialOverlay />
      {splashOverlay}
    </div>
  )
}
