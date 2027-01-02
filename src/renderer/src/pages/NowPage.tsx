import { memo, useEffect, useState } from 'react'
import { useIsMobileViewport } from '../hooks/useIsMobileViewport'
import { useAppStore } from '../state/appStore'
import { FullscreenFrame, FullscreenToggleButton } from '../components/dawn/FullscreenFrame'
import { PageStack } from '../components/dawn/PageStack'
import { ZoomInto, type ZoomIntoItem } from '../components/dawn/ZoomInto'
import { NowClockCard } from '../components/now/NowClockCard'
import { NowDateCalendarCard } from '../components/now/NowDateCalendarCard'
import { NowGoalsSection } from '../components/now/NowGoalsSection'
import { NowMetricsCarousel } from '../components/now/NowMetricsCarousel'
import { NowMottoCountdownCard } from '../components/now/NowMottoCountdownCard'
import { NowPomodoroCard } from '../components/now/NowPomodoroCard'
import { NowRemindersStack } from '../components/now/NowRemindersStack'
import { NowTideProgressCard } from '../components/now/NowTideProgressCard'
import { PomodoroFocusView } from '../components/now/PomodoroFocusView'
import GoalsPage from './GoalsPage'
import '../components/now/now.css'

export default memo(function NowPage({ active = true }: { active?: boolean } = {}): JSX.Element {
  const isMobile = useIsMobileViewport()
  const [now, setNow] = useState<Date>(() => new Date())
  const [dashboardFullscreen, setDashboardFullscreen] = useState(false)
  const [zoomedCardId, setZoomedCardId] = useState<string | null>(null)

  const nowGoalsStackOpen = useAppStore((s) => s.nowGoalsStackOpen)
  const setNowGoalsStackOpen = useAppStore((s) => s.setNowGoalsStackOpen)
  const activeGoalId = useAppStore((s) => s.activeGoalId)
  const closeGoal = useAppStore((s) => s.closeGoal)
  const setPomodoroFullscreen = useAppStore((s) => s.setPomodoroFullscreen)

  useEffect(() => {
    if (!active) {
      setZoomedCardId(null)
      setDashboardFullscreen(false)
    }
  }, [active])

  // Low-frequency minute/tide clock: pauses completely when tab is hidden or Now page is inactive
  useEffect(() => {
    if (!active) return
    const sync = (): void => {
      if (!document.hidden) setNow(new Date())
    }
    sync()
    const id = window.setInterval(sync, 30_000)
    const onVis = (): void => {
      if (!document.hidden) sync()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [active])

  const bgActive = active && !dashboardFullscreen

  const renderDesktopCoreGrid = (gridActive: boolean): JSX.Element => (
    <div className="now-bento-grid">
      <div className="now-bento-slot now-bento-slot--calendar">
        <NowDateCalendarCard now={now} />
      </div>
      <div className="now-bento-slot now-bento-slot--clock">
        <NowClockCard active={gridActive} />
      </div>
      <div className="now-bento-slot now-bento-slot--pomo" data-tutorial-id="now-pomodoro-card">
        <NowPomodoroCard active={gridActive} />
      </div>
      <div className="now-bento-slot now-bento-slot--tide">
        <NowTideProgressCard now={now} active={gridActive} />
      </div>
      <div className="now-bento-slot now-bento-slot--metrics">
        <NowMetricsCarousel now={now} active={gridActive} />
      </div>
      <div className="now-bento-slot now-bento-slot--motto">
        <NowMottoCountdownCard now={now} isMobile={false} />
      </div>
    </div>
  )

  const mobileZoomItems: ZoomIntoItem[] = [
    {
      id: 'clock',
      title: '此刻时间',
      card: <NowClockCard active={bgActive} compact />,
      detail: <NowClockCard active={bgActive} />
    },
    {
      id: 'pomodoro',
      title: '番茄钟',
      dataTutorialId: 'now-pomodoro-card',
      card: <NowPomodoroCard active={bgActive} compact />,
      detail: (
        <NowPomodoroCard
          active={bgActive}
          onOpenFocus={() => {
            setZoomedCardId(null)
            setPomodoroFullscreen(true)
          }}
        />
      )
    },
    {
      id: 'calendar',
      title: '日历与档期',
      card: <NowDateCalendarCard now={now} compact />,
      detail: <NowDateCalendarCard now={now} />
    },
    {
      id: 'tide',
      title: '当日进度',
      card: <NowTideProgressCard now={now} compact />,
      detail: <NowTideProgressCard now={now} />
    },
    {
      id: 'metrics',
      title: '核心指标',
      card: <NowMetricsCarousel now={now} active={bgActive} compact />,
      detail: <NowMetricsCarousel now={now} active={bgActive} />
    },
    {
      id: 'motto',
      title: '座右铭与倒计时',
      card: <NowMottoCountdownCard now={now} isMobile compact />,
      detail: <NowMottoCountdownCard now={now} isMobile />
    }
  ]

  const mainContent = (
    <div className={`page now-page${isMobile ? ' is-mobile' : ''}`}>
      <div className="now-corner-strip" data-tutorial-id="now-fullscreen-btn">
        <FullscreenToggleButton
          expanded={dashboardFullscreen}
          onToggle={() => setDashboardFullscreen((v) => !v)}
          ariaLabel={dashboardFullscreen ? '退出此刻全屏仪表盘' : '进入此刻全屏仪表盘'}
        />
      </div>

      <section className="now-core-section" aria-label="核心仪表盘" data-tutorial-id="now-core-grid">
        {isMobile ? (
          <ZoomInto
            items={mobileZoomItems}
            activeId={zoomedCardId}
            onActiveIdChange={setZoomedCardId}
            columns={2}
            closeLabel="收起"
          />
        ) : (
          renderDesktopCoreGrid(bgActive)
        )}
      </section>

      <NowRemindersStack now={now} isMobile={isMobile} />

      <NowGoalsSection
        active={bgActive}
        isMobile={isMobile}
        onOpenAllMobile={() => setNowGoalsStackOpen(true)}
      />

      {/* Fullscreen Dashboard Immersion (4-corner push-out/retract) */}
      <FullscreenFrame
        expanded={dashboardFullscreen}
        onClose={() => setDashboardFullscreen(false)}
        className="now-dashboard-fs"
        ariaLabel="此刻沉浸仪表盘"
      >
        <div className="now-fs-shell">
          <div className="now-fs-bar">
            <h2>此刻 · 沉浸仪表盘</h2>
            <FullscreenToggleButton
              expanded={dashboardFullscreen}
              onToggle={() => setDashboardFullscreen(false)}
              ariaLabel="退出全屏"
            />
          </div>
          {renderDesktopCoreGrid(active && dashboardFullscreen)}
        </div>
      </FullscreenFrame>

      {/* Dual-Mode Pomodoro Fullscreen View (Work bright accent / Rest inverted dark white) */}
      <PomodoroFocusView isMobile={isMobile} />
    </div>
  )

  if (isMobile) {
    return (
      <PageStack
        open={active && nowGoalsStackOpen}
        overlayTitle={activeGoalId ? '目标详情' : '全部目标'}
        onClose={() => {
          if (activeGoalId) {
            closeGoal()
          } else {
            setNowGoalsStackOpen(false)
          }
        }}
        overlay={<GoalsPage embedded active={active && nowGoalsStackOpen} />}
      >
        {mainContent}
      </PageStack>
    )
  }

  return mainContent
})
