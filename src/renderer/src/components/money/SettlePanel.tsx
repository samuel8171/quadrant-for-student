import { useEffect, useMemo, useState } from 'react'
import { useModalClosing } from '../../hooks/useModalClosing'
import GlassModal from '../glass/GlassModal'
import type {
  LedgerDay,
  LedgerEntry,
  MoneyConfig,
  Quadrant,
  WeekEvent
} from '../../../../shared/types'
import { dateKey } from '../../../../shared/dateKey'
import {
  commitmentToday,
  getCommitmentStatus,
  selectCommitmentsForSettlement,
  type Commitment
} from '../../../../shared/commitments'
import {
  consumptionDeltaLT,
  dayLimitOf,
  isFreeUnplannedSettlement,
  openNightsBefore,
  pendingDays,
  previousLatePhone,
  restDayCost
} from '../../../../shared/money'
import { useAppStore } from '../../state/appStore'
import { CommitmentCompletionDialog } from '../../pages/CommitmentsPage'
import LeisureSection from './settle/LeisureSection'
import NightCheckSection from './settle/NightCheckSection'
import PlannedTaskList from './settle/PlannedTaskList'
import SettleFooter from './settle/SettleFooter'
import UnplannedBranchCard from './settle/UnplannedBranchCard'
import UnplannedTaskSection from './settle/UnplannedTaskSection'
import {
  DEFAULT_NIGHT_ANSWER,
  buildRows,
  carriedOverdraftOf,
  formatSemanticDate,
  rowCost,
  rowDelta,
  toEntry,
  type NightAnswer,
  type Row
} from './settle/settleModel'

interface DayFormProps {
  date: string
  day: LedgerDay | undefined
  events: WeekEvent[]
  commitments: Commitment[]
  config: MoneyConfig
  dayLimit: number
  openNights: LedgerDay[]
  carriedLatePhone: boolean
  total: number
  onCommitted: () => void
  onOpenDay: (date: string) => void
}

function DayForm({
  date,
  day,
  events,
  commitments,
  config,
  dayLimit,
  openNights,
  carriedLatePhone,
  total,
  onCommitted,
  onOpenDay
}: DayFormProps): JSX.Element {
  const commitDaySettlement = useAppStore((s) => s.commitDaySettlement)
  const addUnplannedEntry = useAppStore((s) => s.addUnplannedEntry)
  const removeUnplannedEntry = useAppStore((s) => s.removeUnplannedEntry)
  const confirmNight = useAppStore((s) => s.confirmNight)
  const markRestDay = useAppStore((s) => s.markRestDay)

  // 初始行只在本组件挂载时算一次 —— 外层用 `key={date}` 保证换一天就重挂载。
  const [editableRows, setRows] = useState<Row[]>(() =>
    buildRows(day, events).filter((row) => !row.commitmentId)
  )
  const [completionDialog, setCompletionDialog] = useState<Commitment | null>(null)
  const billedRows = buildRows(day, []).filter((row) => row.commitmentId)
  const rows = [...editableRows, ...billedRows]

  const [newTitle, setNewTitle] = useState('')
  const [newMin, setNewMin] = useState('30')
  const [newQuadrant, setNewQuadrant] = useState<Quadrant>(2)
  const [addingUnplanned, setAddingUnplanned] = useState(false)

  // 每个未收尾深夜各自一份答案（key = 那一天自己的日期），默认「没有」。
  const [nightAnswers, setNightAnswers] = useState<Record<string, NightAnswer>>(() =>
    Object.fromEntries(openNights.map((night) => [night.date, DEFAULT_NIGHT_ANSWER]))
  )

  const [videoMin, setVideoMin] = useState(0)
  const [gameMin, setGameMin] = useState(0)
  const [videoCustom, setVideoCustom] = useState(false)
  const [gameCustom, setGameCustom] = useState(false)
  const [latePhone, setLatePhone] = useState(false)

  const [showNightHelp, setShowNightHelp] = useState(false)
  const [confirmNothing, setConfirmNothing] = useState(false)
  const [confirmRest, setConfirmRest] = useState(false)

  const needed = rows.filter((r) => r.kind === 'planned')
  const extra = rows.filter((r) => r.kind === 'unplanned')
  const hasPlan = needed.length > 0 || commitments.length > 0
  const [unplannedSectionOpen, setUnplannedSectionOpen] = useState(() => extra.length > 0)

  const totalCost = rows.reduce((sum, r) => sum + rowCost(r, config), 0)
  const totalDelta = rows.reduce((sum, r) => sum + rowDelta(r, config), 0)
  const restCost = restDayCost(config)

  const videoDelta = consumptionDeltaLT({ videoMin, gameMin: 0 }, config)
  const gameDelta = consumptionDeltaLT({ videoMin: 0, gameMin }, config)
  const consumptionDelta = consumptionDeltaLT({ videoMin, gameMin }, config)
  const carriedTC = carriedLatePhone ? config.latePhoneTC : 0
  const carriedLT = carriedLatePhone ? config.latePhoneLT : 0

  const dayCost = totalCost + carriedTC
  const dayDelta = totalDelta + consumptionDelta - carriedLT
  const overdraft = Math.max(0, dayCost - dayLimit)
  const quotaPct = dayLimit > 0 ? Math.min(100, Math.round((dayCost / dayLimit) * 100)) : 100

  const entryList = rows.map((r) => toEntry(r, config))
  const freeUnplanned = isFreeUnplannedSettlement(entryList, config) && commitments.length === 0

  const patchRow = (id: string, patch: Partial<Row>): void => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  const patchNightAnswer = (openDate: string, patch: Partial<NightAnswer>): void => {
    setNightAnswers((answers) => ({
      ...answers,
      [openDate]: { ...(answers[openDate] ?? DEFAULT_NIGHT_ANSWER), ...patch }
    }))
  }

  const addUnplanned = (): void => {
    const title = newTitle.trim()
    const actualMin = Math.round(Number(newMin))
    if (!title || !Number.isFinite(actualMin) || actualMin <= 0) return
    const id = crypto.randomUUID()
    const row: Row = {
      id,
      kind: 'unplanned',
      sourceId: null,
      title,
      quadrant: newQuadrant,
      plannedMin: null,
      actualMin,
      done: true,
      startMin: null,
      fixedNightMin: 0
    }
    // 立刻落盘：计划外事项不该因为中途关掉面板就丢。
    addUnplannedEntry(date, toEntry(row, config))
    setRows((rs) => [...rs, row])
    setNewTitle('')
    setAddingUnplanned(false)
  }

  const removeUnplanned = (id: string): void => {
    removeUnplannedEntry(date, id)
    setRows((rs) => rs.filter((r) => r.id !== id))
  }

  const answerOpenNights = (): void => {
    for (const night of openNights) {
      const answer = nightAnswers[night.date] ?? DEFAULT_NIGHT_ANSWER
      confirmNight(night.date, {
        worked: answer.worked,
        endMin: answer.worked ? answer.endMin : undefined
      })
    }
  }

  const commitEntries = (entries: LedgerEntry[]): void => {
    answerOpenNights()
    commitDaySettlement(date, entries, { videoMin, gameMin, latePhone })
    onCommitted()
  }

  const commit = (): void => commitEntries(entryList)

  const commitNothingDone = (): void => {
    const entries = needed.map((r) => toEntry({ ...r, done: false, actualMin: 0 }, config))
    answerOpenNights()
    commitDaySettlement(date, entries, { videoMin, gameMin, latePhone })
    confirmNight(date, { worked: false })
    onCommitted()
  }

  const commitRestDay = (): void => {
    answerOpenNights()
    markRestDay(date, { videoMin, gameMin, latePhone })
    onCommitted()
  }

  const restDiscards: string[] = []
  if (extra.length > 0) restDiscards.push(`${extra.length} 条计划外事项`)
  if (videoMin > 0 || gameMin > 0) restDiscards.push('已填的娱乐时长')

  const handleRestCardClick = (): void => {
    if (restDiscards.length > 0) {
      setConfirmRest(true)
      return
    }
    commitRestDay()
  }

  const showDetailSections = hasPlan || unplannedSectionOpen
  const showNightSection = showDetailSections || openNights.length > 0
  const showFooter = showDetailSections || extra.length > 0
  const doneCount = needed.filter((r) => r.done).length

  return (
    <div className="settle-day">
      <div className="settle-body">
        {!hasPlan && (
          <UnplannedBranchCard
            date={date}
            restCost={restCost}
            confirmRest={confirmRest}
            restDiscards={restDiscards}
            unplannedSectionOpen={unplannedSectionOpen}
            onRestCardClick={handleRestCardClick}
            onCancelRest={() => setConfirmRest(false)}
            onConfirmRest={commitRestDay}
            onOpenDay={onOpenDay}
            onToggleUnplanned={() => setUnplannedSectionOpen((open) => !open)}
          />
        )}

        {commitments.length > 0 && (
          <div className="settle-section">
            <h3 className="settle-section-title">限期事项</h3>
            <ul className="settle-rows">
              {commitments.map((item) => {
                const status = getCommitmentStatus(item, commitmentToday(new Date(), item.timeZone))
                return (
                  <li className="settle-row settle-commitment-row" key={item.id}>
                    <span className="settle-row-title">{item.title}</span>
                    {item.completion ? (
                      <span className="settle-plan">
                        {status === 'completed' ? '按期完成' : '逾期补做'} · {item.completion.actualDate}
                      </span>
                    ) : (
                      <button type="button" className="modal-btn" onClick={() => setCompletionDialog(item)}>
                        {status === 'expired' ? '记录补做' : '补录完成'}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
            {completionDialog && (
              <CommitmentCompletionDialog
                commitment={completionDialog}
                source="settlement"
                defaultDate={date}
                onClose={() => setCompletionDialog(null)}
              />
            )}
          </div>
        )}

        {hasPlan && needed.length > 0 && (
          <PlannedTaskList
            rows={needed}
            doneCount={doneCount}
            config={config}
            onPatchRow={patchRow}
          />
        )}

        {showDetailSections && (
          <UnplannedTaskSection
            rows={extra}
            config={config}
            adding={addingUnplanned}
            newTitle={newTitle}
            newMin={newMin}
            newQuadrant={newQuadrant}
            onSetAdding={setAddingUnplanned}
            onChangeTitle={setNewTitle}
            onChangeMin={setNewMin}
            onChangeQuadrant={setNewQuadrant}
            onAdd={addUnplanned}
            onRemove={removeUnplanned}
            onPatchRow={patchRow}
          />
        )}

        {showDetailSections && (
          <LeisureSection
            videoMin={videoMin}
            gameMin={gameMin}
            videoCustom={videoCustom}
            gameCustom={gameCustom}
            videoDelta={videoDelta}
            gameDelta={gameDelta}
            onSelectVideo={setVideoMin}
            onSelectGame={setGameMin}
            onSetVideoCustom={setVideoCustom}
            onSetGameCustom={setGameCustom}
          />
        )}

        {showNightSection && (
          <NightCheckSection
            date={date}
            config={config}
            latePhone={latePhone}
            openNights={openNights}
            nightAnswers={nightAnswers}
            showNightHelp={showNightHelp}
            onToggleHelp={() => setShowNightHelp((v) => !v)}
            onChangeLatePhone={setLatePhone}
            onPatchNightAnswer={patchNightAnswer}
          />
        )}
      </div>

      {showFooter && (
        <SettleFooter
          config={config}
          dayCost={dayCost}
          dayLimit={dayLimit}
          dayDelta={dayDelta}
          quotaPct={quotaPct}
          overdraft={overdraft}
          carriedLatePhone={carriedLatePhone}
          freeUnplanned={freeUnplanned}
          extraCount={extra.length}
          neededCount={needed.length}
          billedCount={billedRows.length}
          hasPlan={hasPlan}
          total={total}
          confirmNothing={confirmNothing}
          onRequestNothing={() => setConfirmNothing(true)}
          onCancelNothing={() => setConfirmNothing(false)}
          onConfirmNothing={commitNothingDone}
          onCommit={commit}
        />
      )}
    </div>
  )
}

interface Props {
  onClose: () => void
  /** 分支 B 的出口：请宿主把视图切到 `date` 那天的日视图（spec R2 §4.3）。 */
  onOpenDay: (date: string) => void
}

export default function SettlePanel({ onClose, onOpenDay }: Props): JSX.Element | null {
  const money = useAppStore((s) => s.data.money)
  const weekEvents = useAppStore((s) => s.data.weekEvents)
  const commitments = useAppStore((s) => s.data.commitments)
  const today = dateKey(new Date())
  const { closing, close, reopen, finish: finishClose } = useModalClosing(onClose)

  const pending = useMemo(
    () => (money?.enabled === true ? pendingDays(money, today) : []),
    [money, today]
  )

  const [sessionTotal, setSessionTotal] = useState(() => pending.length)
  useEffect(() => {
    if (pending.length > sessionTotal) setSessionTotal(pending.length)
  }, [pending.length, sessionTotal])

  if (!money || money.enabled !== true || pending.length === 0) return null

  const effectiveTotal = Math.max(sessionTotal, pending.length)
  const currentStep = effectiveTotal - pending.length + 1
  const progressPct = Math.round((currentStep / effectiveTotal) * 100)

  // 永远结算最早的那一天：结算完成后 pending 会自减，同一条路径自然推进到次日。
  const date = pending[0]
  const day = money.days.find((d) => d.date === date)
  const events = weekEvents.filter((event) => event.date === date)
  const openNights = openNightsBefore(money.days, date)
  const carriedLatePhone = previousLatePhone(money.days, date)
  const dayLimit = dayLimitOf(carriedOverdraftOf(money.days, date, money.config), money.config)

  const handleCommitted = (): void => {
    const fresh = useAppStore.getState().data.money
    if (!fresh || fresh.enabled !== true || pendingDays(fresh, today).length === 0) close()
  }

  return (
    <GlassModal
      closing={closing}
      onExitComplete={finishClose}
      onReopen={reopen}
      onMaskClick={close}
      className="settle-panel"
      contentWidth="min(600px, calc(100vw - 2 * var(--modal-edge-x, 24px)))"
      padding="0px"
    >
      <div className="settle-frame">
        <header className="settle-head" data-tutorial-id="settle-panel-body">
          <div className="settle-head-main">
            <div className="settle-head-text">
              <div className="settle-title-row">
                <h2 className="settle-title">日结</h2>
                {effectiveTotal > 1 && (
                  <span className="settle-step-badge">
                    第 {currentStep} / {effectiveTotal} 天
                  </span>
                )}
              </div>
              <p className="settle-sub">{formatSemanticDate(date, today)}</p>
            </div>
            <button type="button" className="settle-close" onClick={close} aria-label="关闭日结">
              ×
            </button>
          </div>
          {effectiveTotal > 1 && (
            <div className="settle-progress" aria-hidden="true">
              <div className="settle-progress-fill" style={{ transform: `scaleX(${(progressPct / 100).toFixed(4)})` }} />
            </div>
          )}
        </header>
        <DayForm
          key={date}
          date={date}
          day={day}
          events={events}
          commitments={selectCommitmentsForSettlement({ commitments, weekEvents }, date)}
          config={money.config}
          dayLimit={dayLimit}
          openNights={openNights}
          carriedLatePhone={carriedLatePhone}
          total={pending.length}
          onCommitted={handleCommitted}
          onOpenDay={onOpenDay}
        />
      </div>
    </GlassModal>
  )
}
