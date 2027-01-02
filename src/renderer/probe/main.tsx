/**
 * 开发期探测页：直接挂载真实页面组件，**绕开网页端登录门禁**，
 * 供 `scripts/ui-probe.mjs` 在真实浏览器里采集事件序列与验证交互。
 *
 * 存在的理由：本项目的多处缺陷只在真实指针事件的时序下暴露（例如浏览器在 `pointerup`
 * 之后补发的兼容性 `mousedown` 会抢走刚打开输入框的焦点），靠读代码推断已多次得出错误结论。
 * 它不参与构建产物（Vite 默认只以 `index.html` 为入口），可在地址栏直接打开调试。
 *
 * 用法：/probe.html?page=quadrant|weekly|goals|review|mine[&strict=0][&sidebar=1][&crash=1]
 */
import React from 'react'
import ReactDOM from 'react-dom/client'
import { Maximize2, Pause, Play, RotateCcw, X } from 'lucide-react'
import ErrorBoundary from '../src/components/ErrorBoundary'
import LeaveConfirmDialog from '../src/components/LeaveConfirmDialog'
import Sidebar from '../src/components/Sidebar'
import DockGlass from '../src/components/glass/DockGlass'
import { installGlassTriggerCapture } from '../src/components/glass/glassTrigger'
import { startGlassScrollbars } from '../src/lib/glassScrollbars'
import { useIsMobileViewport } from '../src/hooks/useIsMobileViewport'
import { isAndroidDevice } from '../src/lib/androidRuntime'
import { sanitizeTheme, useThemeStore } from '../src/lib/themeSettings'
import NowPage from '../src/pages/NowPage'
import MinePage from '../src/pages/MinePage'
import NotesPage from '../src/pages/NotesPage'
import QuadrantPage from '../src/pages/QuadrantPage'
import WeeklyPage from '../src/pages/WeeklyPage'
import { MorphPill } from '../src/components/dawn/MorphPill'
import { RewindUndo } from '../src/components/dawn/RewindUndo'
import {
  PomodoroFocusView,
  RestSproutIcon,
  WorkMonitorIcon,
  formatPomodoroTime
} from '../src/components/now/PomodoroFocusView'
import { useAppStore, type NavPageTarget, type Page } from '../src/state/appStore'
import { useTutorialStore } from '../src/state/tutorialStore'
import SplashScreenDemo from '../src/components/SplashScreenDemo'
import TutorialOverlay from '../src/components/tutorial/TutorialOverlay'
import { DEFAULT_MONEY_CONFIG } from '../../shared/money'
import '../src/styles/theme.css'
import '../src/components/dawn/dawn.css'
import '../src/components/dawn/dawn-gestures.css'
import '../src/components/now/now.css'
import '../src/components/notes/notes.css'
import '../src/styles/theme-light.css'
import '../src/components/dawn/dawn-light.css'
import '../src/styles/responsive-buttons.css'

startGlassScrollbars()
const stopGlassTriggerCapture = installGlassTriggerCapture()
import.meta.hot?.dispose(stopGlassTriggerCapture)

const params = new URLSearchParams(location.search)
const rawPageParam = (params.get('page') ?? 'quadrant') as NavPageTarget
const pageName: Page =
  rawPageParam === 'goals' ? 'now' : rawPageParam === 'review' ? 'notes' : rawPageParam
const subtabParam = params.get('subtab')
const pomoParam = params.get('pomo')
const withSidebar = params.get('sidebar') === '1'
const withTutorial = params.get('tutorial') === '1'
const splashDemo = params.get('splash') === 'demo'
const strict = params.get('strict') !== '0'

/*
 * `theme=light[&style=blend|paper|frost]`：浅色主题取证。不带参数时保持深色，
 * 既有探针（多数在默认 colorScheme=light 的无头浏览器里跑）读数不受影响。
 * `glass=1`：模拟网页端的整页玻璃（data-web-glass + data-page-glass）。
 */
const probeTheme = params.get('theme')
if (probeTheme === 'light' || probeTheme === 'dark') {
  const { lightStyle } = sanitizeTheme({ lightStyle: params.get('style') as never })
  useThemeStore.setState({ mode: probeTheme, resolved: probeTheme, lightStyle })
  document.documentElement.dataset.theme = probeTheme
  document.documentElement.dataset.lightStyle = lightStyle
  document.documentElement.style.colorScheme = probeTheme
} else {
  // 未显式指定 theme 时强制保持深色，不让本机系统偏好污染既有深色探针读数。
  useThemeStore.setState({ mode: 'dark', resolved: 'dark' })
  document.documentElement.dataset.theme = 'dark'
  document.documentElement.style.colorScheme = 'dark'
}
if (params.get('android') === '1' || isAndroidDevice()) {
  document.documentElement.setAttribute('data-android', '')
}
if (params.get('glass') === '1') {
  document.documentElement.setAttribute('data-web-glass', '')
  document.documentElement.setAttribute('data-page-glass', '')
  void import('../src/styles/page-glass.css')
}

/*
 * 把 `DEFAULT_MONEY_CONFIG` 暴露到 window 上，供探针**播种合法载荷**用。
 *
 * 为什么需要：`validMoney` 要求 config 里每个数值键都齐（缺一个整份 money 会被
 * 静默丢弃，表现为"菜单里没有「标记完成」、气泡永远打不开"）。探针若手抄一份常量，
 * 就是同一个真源的第二处定义，改了真源探针会静默失配。所以让它直接读这里。
 *
 * 只存在于探测页（不参与构建产物），与 `__probeStore` 同性质。
 */
;(window as unknown as Record<string, unknown>).__DEFAULT_MONEY_CONFIG__ = DEFAULT_MONEY_CONFIG
/**
 * `crash=1`：故意在树里抛一次错。
 *
 * 专门给顶层错误边界用的一条自检路径。它是"只在出事故时才生效"的那种代码，
 * 平时没有任何机会被执行；不主动制造一次崩溃，就只能靠信任它写对了 ——
 * 而这一轮恰恰是因为"没有错误边界"导致整个窗口空白，不能再用信任代替验证。
 */
const crash = params.get('crash') === '1'

const PAGES: Record<Page, () => JSX.Element> = {
  now: NowPage,
  quadrant: QuadrantPage,
  weekly: WeeklyPage,
  notes: NotesPage,
  mine: MinePage
}

const PAGE_ORDER: Page[] = ['now', 'quadrant', 'weekly', 'notes', 'mine']

function Probe(): JSX.Element {
  const init = useAppStore((s) => s.init)
  const loaded = useAppStore((s) => s.loaded)
  const storePage = useAppStore((s) => s.page)
  const setPage = useAppStore((s) => s.setPage)
  const pendingPage = useAppStore((s) => s.pendingPage)
  const pendingNotesTab = useAppStore((s) => s.pendingNotesTab)
  const pendingReviewClose = useAppStore((s) => s.pendingReviewClose)
  const resolveLeave = useAppStore((s) => s.resolveLeave)
  const undoEntry = useAppStore((s) => s.undoEntry)
  const executeUndo = useAppStore((s) => s.executeUndo)
  const dismissUndo = useAppStore((s) => s.dismissUndo)
  const pomodoroMode = useAppStore((s) => s.pomodoroMode)
  const pomodoroStatus = useAppStore((s) => s.pomodoroStatus)
  const pomodoroRemainingMs = useAppStore((s) => s.pomodoroRemainingMs)
  const pomodoroFullscreen = useAppStore((s) => s.pomodoroFullscreen)
  const pomodoroTaskLabel = useAppStore((s) => s.pomodoroTaskLabel)
  const togglePomodoro = useAppStore((s) => s.togglePomodoro)
  const resetPomodoro = useAppStore((s) => s.resetPomodoro)
  const setPomodoroFullscreen = useAppStore((s) => s.setPomodoroFullscreen)
  const isMobile = useIsMobileViewport()
  const [morphOpen, setMorphOpen] = React.useState(false)
  const currentPage = withTutorial || withSidebar ? storePage : pageName
  const prevIndexRef = React.useRef(PAGE_ORDER.indexOf(pageName))
  const firstRef = React.useRef(true)
  const currentIndex = PAGE_ORDER.indexOf(currentPage)
  const dir = currentIndex >= prevIndexRef.current ? 'up' : 'down'
  const [mountedPages, setMountedPages] = React.useState<Page[]>(() => [pageName])

  React.useEffect(() => {
    setMountedPages((prev) => (prev.includes(currentPage) ? prev : [...prev, currentPage]))
  }, [currentPage])

  React.useEffect(() => {
    if (!loaded || !withSidebar) return
    const pending = PAGE_ORDER.filter((p) => !mountedPages.includes(p))
    if (pending.length === 0) return
    let cancelled = false
    let timerId: number | undefined
    const tick = (): void => {
      const next = pending.shift()
      if (!next || cancelled) return
      setMountedPages((prev) => (prev.includes(next) ? prev : [...prev, next]))
      if (pending.length > 0 && !cancelled) timerId = window.setTimeout(tick, 100)
    }
    timerId = window.setTimeout(tick, 150)
    return () => { cancelled = true; if (timerId !== undefined) window.clearTimeout(timerId) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded])

  React.useEffect(() => {
    prevIndexRef.current = currentIndex
    firstRef.current = false
  }, [currentIndex])

  React.useEffect(() => {
    void init()
  }, [init])

  React.useEffect(() => {
    setPage(rawPageParam)
    if (subtabParam === 'review') useAppStore.getState().openReview()
    else if (subtabParam === 'notes') useAppStore.getState().requestNotesTab('notes')
    if (pomoParam === 'work' || pomoParam === 'rest') {
      useAppStore.getState().setPomodoroMode(pomoParam)
      useAppStore.getState().setPomodoroFullscreen(true)
    }
  }, [setPage])

  React.useEffect(() => {
    if (pomodoroStatus !== 'running') return
    const id = window.setInterval(() => useAppStore.getState().tickPomodoro(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [pomodoroStatus])

  React.useEffect(() => {
    if (pomodoroStatus === 'idle' || pomodoroFullscreen) setMorphOpen(false)
  }, [pomodoroStatus, pomodoroFullscreen])

  /*
   * 照片功能的探测钩子。
   *
   * 加照片要经过系统文件选择器，自动化无法驱动；这里开一条后门直接把事件写进
   * store，让探针能验证「缩略图渲染 / 短按展开 / 查看器」这些真正要测的部分。
   * 仅存在于探测页（不参与构建产物），不进生产代码。
   */
  React.useEffect(() => {
    if (!loaded) return
    const store = useAppStore.getState()
    const view = { zoom: 1, panX: 0, panY: 0 }
    ;(window as unknown as Record<string, unknown>).__tutorialStore = useTutorialStore
    ;(window as unknown as Record<string, unknown>).__appStore = useAppStore
    ;(window as unknown as Record<string, unknown>).__probeStore = {      addEventWithPhotos(text: string, photos: string[]) {
        // addEvent 返回 void，新事件是列表里的最后一个（createEvent 只做追加）。
        store.addEvent(text, 1, 2, 3, view)
        const created = useAppStore.getState().data.events.at(-1)
        if (created) store.updateEvent(created.id, { photos }, view)
      },
      /**
       * 把事件的照片补到上限（3 张）。
       *
       * 补进去的必须也是**有实体**的照片——生产路径永远是"先存实体、再挂 id"，
       * 只挂 id 会制造一个真实代码到不了的状态（缩略图指向不存在的 blob，
       * 浏览器报 ERR_FILE_NOT_FOUND），那样测出来的失败是探针自己的产物。
       */
      async fillPhotosToCap() {
        const target = useAppStore.getState().data.events[0]
        if (!target) return
        const existing = target.photos ?? []
        const { compressPhoto } = await import('../src/lib/photoCompress')
        const { putPhoto, newPhotoId } = await import('../src/lib/photoStore')
        const added: string[] = []
        for (let i = existing.length; i < 3; i++) {
          const canvas = document.createElement('canvas')
          canvas.width = 400
          canvas.height = 300
          const ctx = canvas.getContext('2d')
          if (ctx) {
            ctx.fillStyle = '#b4a7e6'
            ctx.fillRect(0, 0, 400, 300)
          }
          const raw = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
          if (!raw) continue
          const { blob } = await compressPhoto(new File([raw], 'filler.png', { type: 'image/png' }))
          const id = newPhotoId()
          await putPhoto(id, blob)
          added.push(id)
        }
        store.updateEvent(target.id, { photos: [...existing, ...added].slice(0, 3) }, view)
      }
    }
  }, [loaded])

  if (!loaded) return <div style={{ padding: 20 }}>loading…</div>
  const Page = PAGES[currentPage] ?? QuadrantPage
  return (
    <div className="app">
      {/*
       * dock 玻璃层与 `<Sidebar>` 都是 `.app` 的直接子节点，顺序与 App.tsx 一致
       * （玻璃层在前 ⇒ 材质落在导航项之下）。探测页是独立入口，这一处不能
       * 用"反正生产那边也挂了"来省 —— 玻璃探针正是打在探测页上的。
       */}
      <DockGlass />
      {withSidebar && <Sidebar />}
      <main className="content">
        {withSidebar ? (
          PAGE_ORDER.map((p) => {
            if (!mountedPages.includes(p)) return null
            const isActive = currentPage === p
            return (
              <div
                key={p}
                className={`page-switch page-switch-${p}${p === 'mine' ? ' page-switch--mine' : ''}${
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
        ) : (
          <div className={`page-switch page-switch-${currentPage}`} key={currentPage}>
            <Page />
          </div>
        )}
      </main>
      {(pendingPage || pendingNotesTab || pendingReviewClose) && (
        <LeaveConfirmDialog
          onResolve={(action) => resolveLeave(action)}
          onCancel={() => resolveLeave('cancel')}
        />
      )}
      {isMobile && pomodoroStatus !== 'idle' && !pomodoroFullscreen && (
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
              <strong className="app-pomo-pill-time">{formatPomodoroTime(pomodoroRemainingMs)}</strong>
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
                <strong className="app-pomo-pill-big-time">{formatPomodoroTime(pomodoroRemainingMs)}</strong>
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
      )}
      {((!withSidebar && currentPage !== 'now') || (withSidebar && !mountedPages.includes('now'))) &&
        pomodoroFullscreen && <PomodoroFocusView isMobile={isMobile} />}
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
      {withTutorial && <TutorialOverlay />}
    </div>
  )
}

function Boom(): JSX.Element {
  throw new Error('探针故意抛出的错误：用来验证顶层错误边界')
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  /*
   * 探测页也套上错误边界，与真实入口 (src/main.tsx) 保持一致：
   * 否则探针跑在一条比生产更脆的路径上，量出来的"能挂载"没有意义。
   */
  <ErrorBoundary>
    {crash ? (
      <Boom />
    ) : splashDemo ? (
      strict ? (
        <React.StrictMode>
          <SplashScreenDemo />
        </React.StrictMode>
      ) : (
        <SplashScreenDemo />
      )
    ) : strict ? (
      <React.StrictMode>
        <Probe />
      </React.StrictMode>
    ) : (
      <Probe />
    )}
  </ErrorBoundary>
)
