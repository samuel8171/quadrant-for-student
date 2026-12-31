import { useState, type CSSProperties } from 'react'
import { AnimatePresence } from 'motion/react'
import {
  AlertCircle, Calendar, CalendarCheck, CalendarPlus, CheckCircle2, Clock, Coins, Link2
} from 'lucide-react'
import {
  commitmentDateMatches, commitmentGraceEndDate, commitmentRange, commitmentToday, getCommitmentStatus,
  previewCommitmentPenalty, type Commitment, type CommitmentScope, type CommitmentSource, type CommitmentStatus
} from '../../../shared/commitments'
import { dateKey } from '../../../shared/dateKey'
import { canBillCommitmentOnDate } from '../../../shared/money'
import { overlappingCourses } from '../../../shared/timetable'
import { useModalClosing } from '../hooks/useModalClosing'
import { DAY_END_MIN, formatDuration, minutesToLabel } from '../lib/weekRules'
import { QUADRANT_META } from '../lib/quadrantMath'
import { useAppStore } from '../state/appStore'
import { useTutorialStore } from '../state/tutorialStore'
import { TUTORIAL_COMMITMENT_ID, TUTORIAL_CONFLICT_START_MIN } from '../lib/tutorialFixtures'
import ConfirmDialog from '../components/ConfirmDialog'
import { ElasticTabs } from '../components/dawn/ElasticTabs'
import { ShootDaysPicker } from '../components/dawn/ShootDays'
import { SnoozePicker, type SnoozeSelection } from '../components/dawn/SnoozePicker'
import { SwipeActions, type SwipeActionItem } from '../components/dawn/SwipeActions'
import { TimeWheelPicker } from '../components/dawn/WheelPicker'
import GlassModal from '../components/glass/GlassModal'
import ResponsiveLabel from '../components/ResponsiveLabel'
import { isMobileViewport } from '../lib/responsiveLayout'

const SCOPE_TABS = [
  { value: 'day' as const, label: '按日' },
  { value: 'week' as const, label: '按周' }
]

const statusLabels: Record<CommitmentStatus, string> = {
  pending: '待安排', scheduled: '已安排', grace: '待补录', expired: '已逾期',
  completed: '已完成', 'late-completed': '已补做', canceled: '已取消'
}

function shortDate(key: string, today: string): string {
  return key.slice(0, 4) === today.slice(0, 4) ? key.slice(5) : key
}

function shortDateRange(item: Pick<Commitment, 'startDate' | 'endDate'>, today: string): string {
  const start = shortDate(item.startDate, today)
  return item.startDate === item.endDate ? start : `${start}~${shortDate(item.endDate, today)}`
}

function dateRange(item: Pick<Commitment, 'startDate' | 'endDate'>): string {
  return item.startDate === item.endDate ? item.startDate : `${item.startDate} 至 ${item.endDate}`
}

interface DialogProps {
  onClose: () => void
}

export function CommitmentBindingDialog({
  selectedDate, initialCardId, commitment, defaultScope, onSaved, onClose
}: DialogProps & {
  selectedDate: string
  initialCardId?: string
  commitment?: Commitment
  defaultScope?: CommitmentScope
  onSaved: (commitmentId: string, scope: CommitmentScope, date: string) => void
}): JSX.Element {
  const data = useAppStore((s) => s.data)
  const bind = useAppStore((s) => s.bindCommitment)
  const changeWindow = useAppStore((s) => s.changeCommitmentWindow)
  const { closing, close, reopen, finish: finishClose } = useModalClosing(onClose)
  const [cardId, setCardId] = useState(initialCardId ?? '')
  const [scope, setScope] = useState<CommitmentScope>(commitment?.scope ?? defaultScope ?? 'day')
  const [date, setDate] = useState(commitment?.startDate ?? selectedDate)
  const [duration, setDuration] = useState(commitment?.durationMin?.toString() ?? '')
  const [error, setError] = useState('')
  const schedule = data.weekEvents.find((event) => commitment
    ? event.commitmentId === commitment.id
    : event.quadrantEventId === cardId)
  const zone = commitment?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC'
  const now = new Date()
  const today = commitmentToday(now, zone)
  const range = commitmentRange(scope, date)
  const validRange = range && range.endDate >= today
  const eligibleCards = data.events.filter((card) => !(data.commitments ?? []).some((item) => {
    if (item.quadrantEventId !== card.id) return false
    const status = getCommitmentStatus(item, commitmentToday(now, item.timeZone))
    return status === 'pending' || status === 'grace'
  }))
  const currentCard = data.events.find((item) => item.id === cardId)
  const scheduleMatches = schedule && range && commitmentDateMatches(range, schedule.date)

  return <GlassModal closing={closing} onExitComplete={finishClose} onReopen={reopen} onMaskClick={close}>
    <form className="planner-form" data-tutorial-id="commitment-bind-modal" onSubmit={(event) => {
      event.preventDefault()
      if (!validRange) return
      const fields = { scope, date, durationMin: duration === '' ? undefined : Number(duration) }
      const id = commitment
        ? changeWindow(commitment.id, fields) && commitment.id
        : bind(cardId, { ...fields, timeZone: zone })
      if (!id) {
        setError('无法保存。请检查事项是否已有有效绑定，或原日程能否放入这个期限。')
        return
      }
      onSaved(id, scope, date)
      close()
    }}>
      <h3>{commitment ? '调整期限' : '绑定四象限事项'}</h3>
      {commitment || initialCardId ? <p>{commitment?.title ?? currentCard?.text}</p> : <label>
        原事项
        <select required value={cardId} onChange={(event) => setCardId(event.target.value)}>
          <option value="">请选择事项</option>
          {eligibleCards.map((card) => <option key={card.id} value={card.id}>{card.text} · {QUADRANT_META[card.quadrant].label}</option>)}
        </select>
      </label>}
      <div className="planner-fields">
        <label>期限
          <select value={scope} onChange={(event) => setScope(event.target.value as CommitmentScope)}>
            <option value="day">按日</option><option value="week">按周</option>
          </select>
        </label>
        <div className="planner-field">
          <span>{scope === 'day' ? '目标日期' : '该周中的任一天'}</span>
          <ShootDaysPicker
            required
            value={date}
            ariaLabel={scope === 'day' ? '目标日期' : '该周中的任一天'}
            onChange={(nextDate) => setDate(nextDate)}
          />
        </div>
        <label>预计时长（分钟，可留空）
          <input type="number" min="5" max="600" value={duration} onChange={(event) => setDuration(event.target.value)} />
        </label>
      </div>
      {validRange ? <p className="planner-muted">{dateRange(range)}。可补录至 {commitmentGraceEndDate(range)}。</p> :
        <p className="planner-error">选择尚未结束的日期或周。</p>}
      {schedule && <p className="planner-muted">
        原日程 {schedule.date} {minutesToLabel(schedule.startMin)}。
        {scheduleMatches ? '保存后沿用该日程。' : commitment ? '保存后解除原日程占位。' : '请选择包含该日程的期限。'}
      </p>}
      {error && <p className="planner-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="modal-btn" type="button" onClick={close}>返回</button>
        <button className="modal-btn primary" type="submit" disabled={!validRange || (!commitment && (!cardId || Boolean(schedule && !scheduleMatches)))}>
          {commitment ? '确认改期' : '确认绑定'}
        </button>
      </div>
    </form>
  </GlassModal>
}

export function CommitmentScheduleDialog({
  commitment, selectedDate, initialStartMin, onSaved, onClose
}: DialogProps & { commitment: Commitment; selectedDate: string; initialStartMin?: number; onSaved: (date: string) => void }): JSX.Element {
  const timetable = useAppStore((s) => s.data.timetable)
  const existing = useAppStore((s) => s.data.weekEvents.find((event) => event.commitmentId === commitment.id))
  const schedule = useAppStore((s) => s.scheduleCommitment)
  const { closing, close, reopen, finish: finishClose } = useModalClosing(onClose)
  const today = commitmentToday(new Date(), commitment.timeZone)
  const earliest = commitment.startDate > today ? commitment.startDate : today
  const [date, setDate] = useState(existing?.date ?? (commitmentDateMatches(commitment, selectedDate) && selectedDate >= earliest ? selectedDate : earliest))
  const [start, setStart] = useState(minutesToLabel(existing?.startMin ?? initialStartMin ?? 9 * 60).padStart(5, '0'))
  const [duration, setDuration] = useState(String(existing ? existing.endMin - existing.startMin : commitment.durationMin ?? 30))
  const [error, setError] = useState('')
  const [confirmOverlap, setConfirmOverlap] = useState(false)
  const [hours, minutes] = start.split(':').map(Number)
  const startMin = hours * 60 + minutes
  const endMin = startMin + Number(duration)
  const conflicts = overlappingCourses(timetable, date, startMin, endMin)

  const submit = (): void => {
    if (!schedule(commitment.id, { date, startMin, endMin })) {
      setError('请选择期限内尚未开始的时间，安排须在 07:00 至 24:00 之间。')
      return
    }
    onSaved(date)
    close()
  }

  return <GlassModal closing={closing} onExitComplete={finishClose} onReopen={reopen} onMaskClick={close}>
    <form className="planner-form" data-tutorial-id="commitment-schedule-modal" onSubmit={(event) => {
      event.preventDefault()
      if (conflicts.length) setConfirmOverlap(true)
      else submit()
    }}>
      <h3>{existing ? '调整日程' : '排入日程'} · {commitment.title}</h3>
      <div className="planner-fields">
        <div className="planner-field">
          <span>日期</span>
          <ShootDaysPicker
            required
            minDate={earliest}
            maxDate={commitment.endDate}
            value={date}
            ariaLabel="排程日期"
            onChange={(nextDate) => setDate(nextDate)}
          />
        </div>
        <div className="planner-field">
          <span>开始</span>
          <TimeWheelPicker
            value={start}
            minTime="07:00"
            maxTime="23:55"
            stepMin={5}
            ariaLabel="开始时间"
            onChange={(nextTime) => setStart(nextTime)}
          />
        </div>
        <label>时长（分钟）<input type="number" required min="5" max="600" value={duration}
          onChange={(event) => setDuration(event.target.value)} /></label>
      </div>
      {Number.isFinite(endMin) && endMin <= DAY_END_MIN && <p className="planner-muted">结束时间 {minutesToLabel(endMin)}</p>}
      {conflicts.length > 0 && <p className="planner-error">与课程「{conflicts.map((course) => course.title).join('、')}」重叠。</p>}
      {error && <p className="planner-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="modal-btn" type="button" onClick={close}>返回</button>
        <button className="modal-btn primary" type="submit">确认安排</button>
      </div>
    </form>
    <AnimatePresence propagate>{confirmOverlap && <ConfirmDialog key="overlap" message="安排与课程重叠，仍要保留吗？"
      onCancel={() => setConfirmOverlap(false)} onConfirm={submit} />}
    </AnimatePresence>
  </GlassModal>
}

export function CommitmentCompletionDialog({
  commitment, source, defaultDate, onClose, onSaved
}: DialogProps & {
  commitment: Commitment
  source: CommitmentSource
  defaultDate?: string
  onSaved?: () => void
}): JSX.Element {
  const complete = useAppStore((s) => s.completeCommitment)
  const money = useAppStore((s) => s.data.money)
  const cardExists = useAppStore((s) => s.data.events.some((card) => card.id === commitment.quadrantEventId))
  const today = commitmentToday(new Date(), commitment.timeZone)
  const status = getCommitmentStatus(commitment, today)
  const latest = status === 'grace' ? commitment.endDate : today
  const [date, setDate] = useState(defaultDate && defaultDate >= commitment.startDate && defaultDate <= latest ? defaultDate : latest)
  const [duration, setDuration] = useState('')
  const [end, setEnd] = useState('')
  const [error, setError] = useState('')
  const { closing, close, reopen, finish: finishClose } = useModalClosing(onClose)
  const canBill = canBillCommitmentOnDate(money, date, today)

  return <GlassModal closing={closing} onExitComplete={finishClose} onReopen={reopen} onMaskClick={close}>
    <form className="planner-form" data-tutorial-id="commitment-schedule-modal" onSubmit={(event) => {
      event.preventDefault()
      if (canBill && duration && !end) {
        setError('请选择实际结束时间。')
        return
      }
      const [hours, minutes] = end.split(':').map(Number)
      const billing = canBill && duration ? { actualMin: Number(duration), nowMin: hours * 60 + minutes } : undefined
      if (!complete(commitment.id, date, source, billing)) {
        setError('无法保存完成记录，请检查实际完成日期。')
        return
      }
      onSaved?.()
      close()
    }}>
      <h3>{status === 'grace' ? '补录完成' : status === 'expired' ? '记录补做' : '标记完成'} · {commitment.title}</h3>
      <div className="planner-field">
        <span>实际完成日期</span>
        <ShootDaysPicker
          required
          minDate={commitment.startDate}
          maxDate={latest}
          value={date}
          ariaLabel="实际完成日期"
          onChange={(nextDate) => setDate(nextDate)}
        />
      </div>
      {canBill && <div className="planner-fields">
        <label>实际时长（分钟，可留空）
          <input type="number" min="1" max="1440" value={duration} onChange={(event) => setDuration(event.target.value)} />
        </label>
        {duration && (
          <div className="planner-field">
            <span>实际结束时间</span>
            <TimeWheelPicker
              value={end}
              minTime="00:00"
              maxTime="23:55"
              stepMin={5}
              placeholder="选择结束时间"
              ariaLabel="实际结束时间"
              onChange={(nextTime) => {
                setEnd(nextTime)
                setError('')
              }}
            />
          </div>
        )}
      </div>}
      {cardExists && <p className="planner-muted">确认完成后，原四象限卡片会移出画布。</p>}
      {status === 'expired' && <p className="planner-muted">补录期已结束，这次记录为逾期补做。</p>}
      {error && <p className="planner-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="modal-btn" type="button" onClick={close}>返回</button>
        <button className="modal-btn primary" type="submit" disabled={latest < commitment.startDate}>确认完成</button>
      </div>
    </form>
  </GlassModal>
}

type Dialog = { kind: 'bind' } | { kind: 'window' | 'schedule' | 'complete' | 'cancel' | 'unschedule' | 'snooze'; item: Commitment }

export default function CommitmentsPage({ selectedDate, initialScope = 'day', onOpenDay }: {
  selectedDate: string
  initialScope?: CommitmentScope
  onOpenDay: (date: string) => void
}): JSX.Element {
  const data = useAppStore((s) => s.data)
  const cancel = useAppStore((s) => s.cancelCommitment)
  const changeWindow = useAppStore((s) => s.changeCommitmentWindow)
  const unschedule = useAppStore((s) => s.deleteWeekEvent)
  const locate = useAppStore((s) => s.openQuadrantCard)
  const pushUndo = useAppStore((s) => s.pushUndo)
  const recovery = useAppStore((s) => s.recoveryMode)
  const [scope, setScope] = useState<CommitmentScope>(initialScope)
  const [date, setDate] = useState(selectedDate)
  const [history, setHistory] = useState(false)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [error, setError] = useState('')
  const now = new Date()
  const range = commitmentRange(scope, date)
  const scheduledById = new Map(data.weekEvents.map((event) => [event.commitmentId, event]))
  const rows = (data.commitments ?? []).map((item) => {
    const scheduled = scheduledById.get(item.id)
    const today = commitmentToday(now, item.timeZone)
    return { item, scheduled, today, status: getCommitmentStatus(item, today, Boolean(scheduled)) }
  }).filter(({ item, status }) => history || status === 'grace' || status === 'expired' ||
    (item.scope === scope && range && item.startDate <= range.endDate && item.endDate >= range.startDate))
  const close = (): void => setDialog(null)

  const executeCancel = (item: Commitment): void => {
    const prevCommitments = useAppStore.getState().data.commitments
    if (!cancel(item.id)) {
      setError('该事项的修改期限已结束。')
      return
    }
    setError('')
    pushUndo({
      label: `已取消绑定「${item.title}」`,
      restore: () => {
        useAppStore.setState((s) => ({ data: { ...s.data, commitments: prevCommitments } }))
        void useAppStore.getState().saveNow()
      }
    })
  }

  const executeUnschedule = (item: Commitment): void => {
    const scheduled = scheduledById.get(item.id)
    if (!scheduled) return
    const prevData = useAppStore.getState().data
    const prevWeekEvents = prevData.weekEvents
    const prevEvents = prevData.events
    unschedule(scheduled.id)
    pushUndo({
      label: `已移出日程「${item.title}」`,
      restore: () => {
        useAppStore.setState((s) => ({
          data: { ...s.data, weekEvents: prevWeekEvents, events: prevEvents }
        }))
        useAppStore.getState().updateWeekEvent(scheduled.id, { remark: scheduled.remark })
      }
    })
  }

  const requestCancel = (item: Commitment): void => {
    if (isMobileViewport()) executeCancel(item)
    else setDialog({ kind: 'cancel', item })
  }

  const requestUnschedule = (item: Commitment): void => {
    if (isMobileViewport()) executeUnschedule(item)
    else setDialog({ kind: 'unschedule', item })
  }

  return <section className="weekly-page planner-page" aria-label="待排事项">
    <div className="planner-controls planner-card">
      <ElasticTabs
        className="planner-scope-tabs"
        size="sm"
        shape="rounded"
        semantics="pressed"
        ariaLabel="切换按日或按周"
        value={scope}
        onChange={setScope}
        items={SCOPE_TABS}
      />
      <div className="planner-date-field">
        <ShootDaysPicker
          value={date}
          triggerClassName="planner-date-picker-trigger"
          ariaLabel={scope === 'day' ? '日期' : '选择周'}
          onChange={(nextDate) => setDate(nextDate)}
        />
      </div>
      <label className="planner-history-toggle">
        <input type="checkbox" checked={history} onChange={(event) => setHistory(event.target.checked)} />
        <span>全部</span>
      </label>
      <button
        type="button"
        data-tutorial-id="commitment-bind-btn"
        className="modal-btn primary planner-bind rbtn"
        title="绑定事项"
        aria-label="绑定事项"
        disabled={!data.events.length || recovery}
        onClick={() => setDialog({ kind: 'bind' })}
      >
        <Link2 size={15} aria-hidden="true" />
        <ResponsiveLabel full="绑定事项" short="绑定" />
      </button>
    </div>
    <div className="planner-commitment-list">
      {!rows.length && <p className="planner-muted planner-card">{data.events.length ? '暂无待排事项' : '请先在四象限创建事项'}</p>}
      {rows.map(({ item, scheduled, today, status }) => {
        const open = status === 'pending' || status === 'scheduled'
        const completable = today >= item.startDate && (open || status === 'grace' || status === 'expired')
        const penalty = previewCommitmentPenalty(item, today)
        const hasCard = data.events.some((card) => card.id === item.quadrantEventId)
        const leftActions: SwipeActionItem[] = []
        if (open && !recovery) {
          leftActions.push({
            id: 'schedule',
            label: scheduled ? '改排' : '安排',
            icon: <CalendarPlus size={15} aria-hidden="true" />,
            tone: 'accent',
            onAction: () => setDialog({ kind: 'schedule', item })
          })
        }
        if (completable && !recovery) {
          leftActions.push({
            id: 'complete',
            label: '完成',
            icon: <CheckCircle2 size={15} aria-hidden="true" />,
            tone: 'accent',
            onAction: () => setDialog({ kind: 'complete', item })
          })
        }
        const rightActions: SwipeActionItem[] = []
        if (open && !recovery) {
          rightActions.push({
            id: 'snooze',
            label: '推迟',
            icon: <Clock size={15} aria-hidden="true" />,
            tone: 'warning',
            onAction: () => setDialog({ kind: 'snooze', item })
          })
          rightActions.push({
            id: 'cancel',
            label: '取消',
            icon: <AlertCircle size={15} aria-hidden="true" />,
            tone: 'danger',
            onAction: () => requestCancel(item)
          })
        }
        return (
          <SwipeActions
            key={item.id}
            className="planner-commitment-swipe"
            leftActions={leftActions}
            rightActions={rightActions}
            disabled={recovery || (leftActions.length === 0 && rightActions.length === 0)}
          >
            <article className="planner-course planner-card planner-commitment"
              style={{ '--planner-item-color': QUADRANT_META[item.quadrant].color } as CSSProperties}>
              <div className="planner-commitment-head">
                <strong>{item.title}</strong>
                <span className="planner-status-badge" data-status={status}>{statusLabels[status]}</span>
              </div>
              <div className="planner-commitment-meta">
                <span className="planner-meta-chip">
                  <Calendar size={12} aria-hidden="true" />
                  {shortDateRange(item, today)}
                </span>
                {item.durationMin !== undefined && <span className="planner-meta-chip">
                  <Clock size={12} aria-hidden="true" />
                  {formatDuration(item.durationMin)}
                </span>}
                {scheduled && <span className="planner-meta-chip is-accent">
                  <CalendarCheck size={12} aria-hidden="true" />
                  {shortDate(scheduled.date, today)} {minutesToLabel(scheduled.startMin)}–{minutesToLabel(scheduled.endMin)}
                </span>}
                {status === 'grace' && <span className="planner-meta-chip is-warn">
                  <AlertCircle size={12} aria-hidden="true" />
                  补录至 {shortDate(commitmentGraceEndDate(item), today)}
                </span>}
                {item.completion && <span className="planner-meta-chip">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  {shortDate(item.completion.actualDate, today)} 完成
                </span>}
                {penalty && <span className="planner-meta-chip is-warn">
                  <Coins size={12} aria-hidden="true" />
                  {penalty.deltaLT}
                </span>}
              </div>
              <div className="planner-actions" data-no-swipe>
                {open && !recovery && <>
                  <button
                    type="button"
                    className="modal-btn primary"
                    data-tutorial-id={item.id === TUTORIAL_COMMITMENT_ID ? 'commitment-schedule-btn' : undefined}
                    onClick={() => setDialog({ kind: 'schedule', item })}
                  >
                    <CalendarPlus size={14} aria-hidden="true" /> {scheduled ? '改排' : '安排'}
                  </button>
                  <button type="button" className="modal-btn" onClick={() => setDialog({ kind: 'snooze', item })}>推迟</button>
                  <button type="button" className="modal-btn" onClick={() => setDialog({ kind: 'window', item })}>调整期限</button>
                  {scheduled && <button type="button" className="modal-btn" onClick={() => requestUnschedule(item)}>移出日程</button>}
                  <button type="button" className="modal-btn" onClick={() => requestCancel(item)}>取消绑定</button>
                </>}
                {completable && !recovery && <button type="button" className="modal-btn" onClick={() => setDialog({ kind: 'complete', item })}>
                  {status === 'grace' ? '补录完成' : status === 'expired' ? '记录补做' : '标记完成'}
                </button>}
                {scheduled && <button type="button" className="modal-btn" onClick={() => onOpenDay(scheduled.date)}>查看日程</button>}
                {hasCard && <button type="button" className="modal-btn" onClick={() => locate(item.quadrantEventId)}>查看原卡</button>}
              </div>
            </article>
          </SwipeActions>
        )
      })}
    </div>
    {error && <p className="planner-error" role="alert">{error}</p>}
    <AnimatePresence>
      {(dialog?.kind === 'bind' || dialog?.kind === 'window') && <CommitmentBindingDialog key="commitment-binding"
        selectedDate={date || dateKey(now)} commitment={dialog.kind === 'window' ? dialog.item : undefined}
        defaultScope={scope}
        onClose={close} onSaved={(_id, nextScope, nextDate) => { setScope(nextScope); setDate(nextDate); setError('') }} />}
      {dialog?.kind === 'schedule' && <CommitmentScheduleDialog key="commitment-schedule"
        commitment={dialog.item}
        selectedDate={date}
        initialStartMin={
          useTutorialStore.getState().active && dialog.item.id === TUTORIAL_COMMITMENT_ID
            ? TUTORIAL_CONFLICT_START_MIN
            : undefined
        }
        onClose={close}
        onSaved={() => setError('')} />}
      {dialog?.kind === 'complete' && <CommitmentCompletionDialog key="commitment-completion"
        commitment={dialog.item} source="commitments" onClose={close} />}
      {dialog?.kind === 'snooze' && (
        <GlassModal
          key="commitment-snooze"
          contentWidth="min(380px, calc(100vw - 2 * var(--modal-edge-x, 24px)))"
          onMaskClick={close}
        >
          <div className="planner-snooze-modal">
            <SnoozePicker
              title={`推迟「${dialog.item.title}」`}
              onSnooze={(sel: SnoozeSelection) => {
                const target = dialog.item
                const prevFields = {
                  scope: target.scope,
                  date: target.startDate,
                  durationMin: target.durationMin
                }
                const ok = changeWindow(target.id, {
                  scope: target.scope,
                  date: sel.dateKey,
                  durationMin: target.durationMin
                })
                if (!ok) {
                  setError('无法推迟到所选日期，请检查该事项的修改期限。')
                  close()
                  return
                }
                setError('')
                setDate(sel.dateKey)
                close()
                pushUndo({
                  label: `已推迟「${target.title}」`,
                  detail: sel.dateKey,
                  restore: () => {
                    useAppStore.getState().changeCommitmentWindow(target.id, prevFields)
                  }
                })
              }}
            />
            <div className="modal-actions">
              <button type="button" className="modal-btn" onClick={close}>关闭</button>
            </div>
          </div>
        </GlassModal>
      )}
      {dialog?.kind === 'cancel' && <ConfirmDialog key="commitment-cancel" message={`取消「${dialog.item.title}」的绑定？`}
        onCancel={close} onConfirm={() => executeCancel(dialog.item)} />}
      {dialog?.kind === 'unschedule' && <ConfirmDialog key="commitment-unschedule" message={`把「${dialog.item.title}」移出日程？`}
        onCancel={close} onConfirm={() => executeUnschedule(dialog.item)} />}
    </AnimatePresence>
  </section>
}
