import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Clock, Grid2x2, StickyNote, User } from 'lucide-react'
import { MOBILE_BREAKPOINT } from '../lib/responsiveLayout'
import type { Page } from '../state/appStore'
import { useAppStore } from '../state/appStore'
import AppIcon from './AppIcon'
import { PrismDock, type PrismDockItem } from './dawn/PrismDock'

const NAV: { page: Page; label: string; icon: typeof Clock }[] = [
  { page: 'now', label: '此刻', icon: Clock },
  { page: 'quadrant', label: '四象限', icon: Grid2x2 },
  { page: 'weekly', label: '周计划', icon: CalendarDays },
  { page: 'notes', label: '随记', icon: StickyNote },
  { page: 'mine', label: '我的', icon: User }
]

function useIsMobileDock(): boolean {
  const [mobile, setMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= MOBILE_BREAKPOINT : false
  )
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`)
    const update = (): void => setMobile(mq.matches)
    update()
    mq.addEventListener?.('change', update)
    return () => mq.removeEventListener?.('change', update)
  }, [])
  return mobile
}

export default memo(function Sidebar(): JSX.Element {
  const page = useAppStore((s) => s.page)
  const requestPage = useAppStore((s) => s.requestPage)
  const pomodoroRunning = useAppStore((s) => s.pomodoroStatus === 'running')
  const pomodoroMode = useAppStore((s) => s.pomodoroMode)
  const isMobile = useIsMobileDock()
  const pointerNavRef = useRef<Page | null>(null)
  const activeIndex = Math.max(0, NAV.findIndex((n) => n.page === page))

  const dockItems = useMemo<PrismDockItem[]>(
    () =>
      NAV.map(({ page: p, label, icon: Icon }) => ({
        id: p,
        label,
        icon: (
          <i className="nav-icon-wrap" aria-hidden="true">
            <Icon size={20} />
            {p === 'now' && pomodoroRunning && (
              <b
                className={`nav-pomo-dot nav-pomo-dot--${pomodoroMode}`}
                aria-hidden="true"
              />
            )}
          </i>
        )
      })),
    [pomodoroRunning, pomodoroMode]
  )

  return (
    <aside className="sidebar">
      <div className="brand">
        <AppIcon className="brand-logo" />
        <span className="brand-name">象限</span>
      </div>
      {isMobile ? (
        <PrismDock
          variant="embedded"
          className="nav"
          itemClassName="nav-item"
          items={dockItems}
          activeId={page}
          onSelect={(id) => requestPage(id as Page)}
          ariaLabel="主导航"
        />
      ) : (
        <nav className="nav">
          <span
            className="nav-indicator"
            style={{ '--nav-index': activeIndex } as React.CSSProperties}
          />
          {NAV.map(({ page: p, label, icon: Icon }) => (
            <button
              key={p}
              className={`nav-item${page === p ? ' active' : ''}`}
              aria-current={page === p ? 'page' : undefined}
              onPointerDown={(e) => {
                if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
                pointerNavRef.current = p
                requestPage(p)
              }}
              onClick={() => {
                if (pointerNavRef.current === p) {
                  pointerNavRef.current = null
                  return
                }
                pointerNavRef.current = null
                requestPage(p)
              }}
            >
              <i className="nav-icon-wrap" aria-hidden="true">
                <Icon size={18} />
                {p === 'now' && pomodoroRunning && (
                  <b
                    className={`nav-pomo-dot nav-pomo-dot--${pomodoroMode}`}
                    aria-hidden="true"
                  />
                )}
              </i>
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}
    </aside>
  )
})
