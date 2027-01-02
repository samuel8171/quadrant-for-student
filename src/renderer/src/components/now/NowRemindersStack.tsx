import { memo, useMemo, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { ArrowRight, Bell, CalendarClock, Coins, RefreshCcw, X } from 'lucide-react'
import { dateKey } from '../../../../shared/dateKey'
import { pendingDays } from '../../../../shared/money'
import { shouldShowSundayReviewReminder } from '../../../../shared/nowDashboard'
import { courseOccurrences } from '../../../../shared/timetable'
import type { AppData } from '../../../../shared/types'
import { useNowPrefsStore } from '../../lib/nowPrefs'
import { useAppStore } from '../../state/appStore'
import { BottomSheet10 } from '../dawn/BottomSheet10'
import { NoticeStack, type NoticeStackItem } from '../dawn/NoticeStack'
import { SnoozePicker } from '../dawn/SnoozePicker'
import GlassModal from '../glass/GlassModal'

export interface SmartReminderModel {
  id: 'today-timeline' | 'sunday-review' | 'daily-settle'
  title: string
  subtitle: string
  meta: string
  tone: 'accent' | 'warning' | 'danger'
  snoozable: boolean
}

function formatMinHHMM(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** Pure selector computing the active smart reminders for the Now middle section. */
export function buildNowSmartReminders(
  data: Pick<AppData, 'weekEvents' | 'timetable' | 'money' | 'nowDashboard'>,
  now: Date,
  snoozedMap: Record<string, string>
): SmartReminderModel[] {
  const today = dateKey(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const nowMs = now.getTime()

  const isSnoozed = (key: string): boolean => {
    const iso = snoozedMap[key]
    if (!iso) return false
    const ts = Date.parse(iso)
    return Number.isFinite(ts) && ts > nowMs
  }

  // 1. Always-available Today's Weekly single-day timeline quick entry
  const todayItems = [
    ...data.weekEvents
      .filter((e) => e.date === today)
      .map((e) => ({ title: e.title, startMin: e.startMin, endMin: e.endMin })),
    ...courseOccurrences(data.timetable, today, today).map((c) => ({
      title: c.title,
      startMin: c.startMin,
      endMin: c.endMin
    }))
  ].sort((a, b) => a.startMin - b.startMin)

  const nextItem = todayItems.find((it) => it.endMin > nowMin)
  const list: SmartReminderModel[] = [
    {
      id: 'today-timeline',
      title: '今日单日时间轴',
      subtitle: nextItem
        ? `下一项 ${formatMinHHMM(nextItem.startMin)} · ${nextItem.title}`
        : todayItems.length > 0
          ? `今日 ${todayItems.length} 项日程已全部结束`
          : '今天还没有排程，点击打开单日时间轴',
      meta: `${todayItems.length} 项`,
      tone: 'accent',
      snoozable: false
    }
  ]

  // 2. Dynamic Sunday Review Reminder
  if (
    shouldShowSundayReviewReminder(now, data.nowDashboard?.lastReviewSavedWeek) &&
    !isSnoozed('sunday-review')
  ) {
    list.push({
      id: 'sunday-review',
      title: '周日复盘尚未保存',
      subtitle: '花几分钟回顾本周完成度、节奏与随记',
      meta: '本周日',
      tone: 'warning',
      snoozable: true
    })
  }

  // 3. Dynamic Unsettled Daily Settlement Reminder
  if (data.money?.enabled && !isSnoozed('daily-settle')) {
    const unsettled = pendingDays(data.money, today)
    if (unsettled.length > 0) {
      list.push({
        id: 'daily-settle',
        title: `有 ${unsettled.length} 天待日结`,
        subtitle: `最早待结算日期 ${unsettled[0]}，点击前往核对`,
        meta: '待日结',
        tone: 'danger',
        snoozable: true
      })
    }
  }

  return list
}

export interface NowRemindersStackProps {
  now: Date
  isMobile?: boolean
}

export const NowRemindersStack = memo(function NowRemindersStack({
  now,
  isMobile = false
}: NowRemindersStackProps): JSX.Element {
  const today = dateKey(now)
  const weekEvents = useAppStore((s) => s.data.weekEvents)
  const timetable = useAppStore((s) => s.data.timetable)
  const money = useAppStore((s) => s.data.money)
  const nowDashboard = useAppStore((s) => s.data.nowDashboard)
  const openPlannerTarget = useAppStore((s) => s.openPlannerTarget)
  const openReview = useAppStore((s) => s.openReview)

  const snoozedReminders = useNowPrefsStore((s) => s.snoozedReminders)
  const snoozeReminder = useNowPrefsStore((s) => s.snoozeReminder)
  const clearReminderSnooze = useNowPrefsStore((s) => s.clearReminderSnooze)

  const [snoozeTarget, setSnoozeTarget] = useState<SmartReminderModel | null>(null)

  const reminders = useMemo(
    () => buildNowSmartReminders({ weekEvents, timetable, money, nowDashboard }, now, snoozedReminders),
    [weekEvents, timetable, money, nowDashboard, now, snoozedReminders]
  )

  const handleTrigger = (item: SmartReminderModel): void => {
    if (item.id === 'today-timeline') {
      openPlannerTarget({ kind: 'day', date: today })
    } else if (item.id === 'sunday-review') {
      openReview()
    } else if (item.id === 'daily-settle') {
      openPlannerTarget({ kind: 'settlement', date: today })
    }
  }

  const iconFor = (id: SmartReminderModel['id']): JSX.Element => {
    if (id === 'sunday-review') return <RefreshCcw size={15} aria-hidden="true" />
    if (id === 'daily-settle') return <Coins size={15} aria-hidden="true" />
    return <CalendarClock size={15} aria-hidden="true" />
  }

  const snoozePanel = snoozeTarget && (
    <SnoozePicker
      title={`稍后提醒：${snoozeTarget.title}`}
      now={now}
      onSnooze={(sel) => {
        snoozeReminder(snoozeTarget.id, sel.iso)
        setSnoozeTarget(null)
      }}
      onUndo={() => clearReminderSnooze(snoozeTarget.id)}
    />
  )

  if (isMobile) {
    const noticeItems: NoticeStackItem[] = reminders.map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      meta: item.meta,
      tone: item.tone,
      icon: iconFor(item.id),
      dismissible: item.snoozable,
      onClick: () => handleTrigger(item),
      actions: item.snoozable ? (
        <button
          type="button"
          className="now-reminder-snooze-btn"
          aria-label={`稍后提醒 ${item.title}`}
          onClick={(e) => {
            e.stopPropagation()
            setSnoozeTarget(item)
          }}
        >
          <Bell size={13} />
        </button>
      ) : undefined
    }))

    return (
      <section className="now-reminders-section" aria-label="智能提醒与快捷入口">
        <NoticeStack
          items={noticeItems}
          title="智能提醒"
          collapseLabel="收起提醒"
          onDismiss={(id) => {
            if (id === 'sunday-review' || id === 'daily-settle') {
              // Swiping away snoozes for 2 hours from the later of render clock or wall clock
              const baseMs = Math.max(now.getTime(), Date.now())
              const twoHoursLater = new Date(baseMs + 2 * 3_600_000).toISOString()
              snoozeReminder(id, twoHoursLater)
            }
          }}
        />
        <BottomSheet10
          open={Boolean(snoozeTarget)}
          onClose={() => setSnoozeTarget(null)}
          initialDetent="half"
          title="稍后提醒"
        >
          {snoozePanel}
        </BottomSheet10>
      </section>
    )
  }

  return (
    <section className="now-reminders-section" aria-label="智能提醒与快捷入口">
      <div className="now-reminders-grid">
        {reminders.map((item) => (
          <div key={item.id} className={`now-reminder-card is-${item.tone}`}>
            <button
              type="button"
              className="now-reminder-main"
              onClick={() => handleTrigger(item)}
            >
              <span className="now-reminder-icon">{iconFor(item.id)}</span>
              <span className="now-reminder-copy">
                <strong>{item.title}</strong>
                <small>{item.subtitle}</small>
              </span>
              <span className="now-reminder-meta">{item.meta}</span>
              <ArrowRight size={15} className="now-reminder-arrow" aria-hidden="true" />
            </button>
            {item.snoozable && (
              <button
                type="button"
                className="now-reminder-snooze-btn"
                title="稍后提醒"
                aria-label={`稍后提醒 ${item.title}`}
                onClick={() => setSnoozeTarget((cur) => (cur?.id === item.id ? null : item))}
              >
                <Bell size={14} />
              </button>
            )}
          </div>
        ))}
      </div>

      <AnimatePresence>
        {snoozeTarget && (
          <GlassModal
            key={`reminder-snooze-${snoozeTarget.id}`}
            onMaskClick={() => setSnoozeTarget(null)}
            className="notes-snooze-modal"
            contentWidth="min(440px, calc(100vw - 2 * var(--modal-edge-x, 24px)))"
            padding="20px"
          >
            <div className="notes-snooze-head">
              <h3>稍后提醒 · {snoozeTarget.title}</h3>
              <button
                type="button"
                className="notes-snooze-close"
                aria-label="关闭"
                onClick={() => setSnoozeTarget(null)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            {snoozePanel}
          </GlassModal>
        )}
      </AnimatePresence>
    </section>
  )
})

export default NowRemindersStack
