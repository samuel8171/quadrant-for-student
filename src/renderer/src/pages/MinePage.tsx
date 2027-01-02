import { memo, useMemo, useRef, useState } from 'react'
import { Coins, Settings } from 'lucide-react'
import { addDays, dateKey, mondayOf } from '../../../shared/dateKey'
import { selectMoneyStats } from '../../../shared/money'
import GlassSettingsDialog, { type SettingsSection } from '../components/GlassSettingsDialog'
import ActivityHeatmapWidget from '../components/mine/ActivityHeatmapWidget'
import BalanceWidget from '../components/mine/BalanceWidget'
import CategoryTimeDonutWidget from '../components/mine/CategoryTimeDonutWidget'
import DashboardGlass from '../components/mine/DashboardGlass'
import MoneyTrendWidget from '../components/mine/MoneyTrendWidget'
import NightWidget from '../components/mine/NightWidget'
import QualityWidget, { CompletionMetric } from '../components/mine/QualityWidget'
import { useAppStore } from '../state/appStore'
import '../styles/mine-dashboard.css'

function monthDay(date: string): string {
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`
}

export default memo(function MinePage({ active = true }: { active?: boolean } = {}): JSX.Element {
  const money = useAppStore((s) => s.data.money)
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const today = dateKey(new Date())
  const fallbackWeekStart = dateKey(mondayOf(new Date()))
  const fallbackWeekEnd = dateKey(addDays(mondayOf(new Date()), 6))
  const lastStatsRef = useRef<{ money: typeof money; today: string; stats: ReturnType<typeof selectMoneyStats> | null }>({
    money: undefined,
    today: '',
    stats: null
  })
  const stats = useMemo(() => {
    if (!money?.enabled) {
      lastStatsRef.current = { money, today, stats: null }
      return null
    }
    if (!active && lastStatsRef.current.money === money && lastStatsRef.current.today === today) {
      return lastStatsRef.current.stats
    }
    if (!active && lastStatsRef.current.stats !== null) {
      return lastStatsRef.current.stats
    }
    const next = selectMoneyStats(money, today)
    lastStatsRef.current = { money, today, stats: next }
    return next
  }, [active, money, today])
  const hasWeekRecords = !!stats && !!money?.days.some((day) =>
    day.date >= stats.weekStart && day.date <= today && day.entries.length > 0)

  const openSettings = (section?: SettingsSection): void => {
    setSettingsSection(section ?? null)
    setSettingsOpen(true)
  }

  return (
    <div className="page mine-page">
      <div className="mine-content">
        <header className="page-header mine-page-header"><h1>我的</h1>
          <button type="button" aria-label="设置" data-tutorial-id="mine-settings-btn" className="dashboard-settings" onClick={() => openSettings()}>
            <Settings size={20} aria-hidden="true" />
          </button>
        </header>
        {money && stats ? (
          <section aria-labelledby="mine-overview-title" data-tutorial-id="mine-dashboard">
            <div className="mine-overview-heading">
              <h2 id="mine-overview-title">本周账目</h2>
              <span>{monthDay(stats.weekStart)}–{monthDay(stats.daily[6].date)}</span>
            </div>
            <div className="money-grid mine-dashboard-grid">
              <BalanceWidget stats={stats} />
              <NightWidget stats={stats} hasRecords={hasWeekRecords} />
              <CompletionMetric stats={stats} />
              <MoneyTrendWidget money={money} today={today} />
              <div className="mine-insights">
                <CategoryTimeDonutWidget weekStart={stats.weekStart} weekEnd={stats.daily[6].date} />
                <QualityWidget stats={stats} />
              </div>
            </div>
          </section>
        ) : (
          <>
            <section className="mine-card mine-utility-card mine-money-empty" aria-label="开启账目引导">
              <DashboardGlass />
              <div className="mine-money-empty-body">
                <span className="mine-money-empty-icon" aria-hidden="true"><Coins size={22} /></span>
                <div>
                  <strong>金钱系统未开启</strong>
                  <p>可在设置中开启并自定义时币、娱币周额度与日额度。</p>
                </div>
                <button type="button" className="mine-money-empty-btn" onClick={() => openSettings('money')}>
                  前往金钱设置
                </button>
              </div>
            </section>
            <section aria-label="事件分类时间占比">
              <CategoryTimeDonutWidget weekStart={fallbackWeekStart} weekEnd={fallbackWeekEnd} />
            </section>
          </>
        )}
        <section className="mine-heatmap-section" aria-label="活动热力图">
          <ActivityHeatmapWidget today={today} />
        </section>
      </div>

      {settingsOpen && (
        <GlassSettingsDialog
          initialSection={settingsSection ?? undefined}
          onClose={() => {
            setSettingsOpen(false)
            setSettingsSection(null)
          }}
        />
      )}
    </div>
  )
})
