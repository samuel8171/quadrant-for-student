import { useRef } from 'react'
import { CalendarDays, Grid2x2, RefreshCcw, Target, User } from 'lucide-react'
import type { Page } from '../state/appStore'
import { useAppStore } from '../state/appStore'
import AppIcon from './AppIcon'

const NAV: { page: Page; label: string; icon: typeof Target }[] = [
  { page: 'goals', label: '目标', icon: Target },
  { page: 'quadrant', label: '四象限', icon: Grid2x2 },
  { page: 'weekly', label: '周计划', icon: CalendarDays },
  { page: 'review', label: '周日复盘', icon: RefreshCcw },
  { page: 'mine', label: '我的', icon: User }
]

export default function Sidebar(): JSX.Element {
  const page = useAppStore((s) => s.page)
  const requestPage = useAppStore((s) => s.requestPage)
  const pointerNavRef = useRef<Page | null>(null)
  const activeIndex = NAV.findIndex((n) => n.page === page)

  return (
    <aside className="sidebar">
      <div className="brand">
        <AppIcon className="brand-logo" />
        <span className="brand-name">象限</span>
      </div>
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
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </aside>
  )
}
