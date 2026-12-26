import {
  findOpenCommitmentForCard,
  selectCommitmentsForSettlement
} from '../../../../shared/commitments'
import { dateKey } from '../../../../shared/dateKey'
import {
  DEFAULT_MONEY_CONFIG,
  abandonExpiredDays,
  applyMoneyQuotaChange,
  applyPendingMoneyConfig,
  ensureLedgerDays,
  ensureWeekRollover,
  isFreeUnplannedSettlement,
  previousLatePhone,
  settleDay
} from '../../../../shared/money'
import type { AppData, LedgerDay, MoneyState } from '../../../../shared/types'
import * as eventRules from '../../lib/eventRules'
import * as weekRules from '../../lib/weekRules'
import {
  billedNightMin,
  buildNightEntry,
  carriedOverdraft,
  upsertLedgerDay,
  withQuadrantBilling
} from './moneyHelpers'
import { pruneEmptyEventGroups } from './quadrantHelpers'
import type { AppState, AppStoreGet, AppStoreSet, StoreRuntimeDeps } from './types'

export function createMoneySlice(
  set: AppStoreSet,
  get: AppStoreGet,
  { saveSoon }: StoreRuntimeDeps
): Pick<
  AppState,
  | 'setMoneyEnabled'
  | 'updateMoneyQuotas'
  | 'clearPendingMoneyConfig'
  | 'applyPendingMoney'
  | 'materializeLedgerDays'
  | 'abandonExpiredLedgerDays'
  | 'rolloverMoneyWeek'
  | 'commitDaySettlement'
  | 'markRestDay'
  | 'addUnplannedEntry'
  | 'removeUnplannedEntry'
  | 'completeQuadrantEvent'
  | 'confirmNight'
> {
  return {
    setMoneyEnabled: (enabled) => {
      const current = get().data
      if (!current.money && !enabled) return
      const entering = enabled && current.money?.enabled !== true
      const enabledAt = dateKey(new Date())
      const baseMoney: MoneyState = current.money
        ? { ...current.money, enabled, ...(entering ? { enabledAt } : {}) }
        : { enabled: true, config: DEFAULT_MONEY_CONFIG, days: [], weeks: [], enabledAt }
      const money = enabled ? applyPendingMoneyConfig(baseMoney, enabledAt) : baseMoney
      const data = { ...current, money }
      saveSoon(data)
      set({ data })
    },

    updateMoneyQuotas: (patch, mode) => {
      const data = get().data
      if (data.money?.enabled !== true) return
      const money = applyMoneyQuotaChange(data.money, patch, mode, dateKey(new Date()))
      if (money === data.money) return
      const next = { ...data, money }
      saveSoon(next)
      set({ data: next })
    },

    clearPendingMoneyConfig: () => {
      const data = get().data
      if (data.money?.enabled !== true || !data.money.pendingConfig) return
      const { pendingConfig: _removed, ...rest } = data.money
      const next = { ...data, money: rest }
      saveSoon(next)
      set({ data: next })
    },

    applyPendingMoney: () => {
      const data = get().data
      if (data.money?.enabled !== true) return
      const money = applyPendingMoneyConfig(data.money, dateKey(new Date()))
      if (money === data.money) return
      const next = { ...data, money }
      saveSoon(next)
      set({ data: next })
    },

    materializeLedgerDays: () => {
      const data = get().data
      if (data.money?.enabled !== true) return
      const money = ensureLedgerDays(data.money, dateKey(new Date()))
      if (money === data.money) return
      const next = { ...data, money }
      saveSoon(next)
      set({ data: next })
    },

    abandonExpiredLedgerDays: () => {
      const data = get().data
      if (data.money?.enabled !== true) return
      const money = abandonExpiredDays(data.money, dateKey(new Date()))
      if (money === data.money) return
      const next = { ...data, money }
      saveSoon(next)
      set({ data: next })
    },

    rolloverMoneyWeek: () => {
      const data = get().data
      if (data.money?.enabled !== true) return
      const today = dateKey(new Date())
      const afterPending = applyPendingMoneyConfig(data.money, today)
      const money = ensureWeekRollover(afterPending, today)
      if (money === data.money) return
      const next = { ...data, money }
      saveSoon(next)
      set({ data: next })
    },

    commitDaySettlement: (date, entries, answers) => {
      const data = get().data
      const rawMoney = data.money
      if (rawMoney?.enabled !== true) return
      const money = applyPendingMoneyConfig(rawMoney, dateKey(new Date()))
      const existing = money.days.find((d) => d.date === date)
      if (existing?.settledAt != null) return
      const linkedIds = new Set(
        data.weekEvents.filter((event) => event.commitmentId).map((event) => event.id)
      )
      const charges = (existing?.entries ?? []).filter((entry) => entry.commitmentId)
      const settlementEntries = [
        ...entries.filter(
          (entry) => !entry.commitmentId && (!entry.sourceId || !linkedIds.has(entry.sourceId))
        ),
        ...charges
      ]
      if (
        isFreeUnplannedSettlement(settlementEntries, money.config) &&
        !selectCommitmentsForSettlement(data, date).length
      ) {
        return
      }
      const settled = settleDay({
        date,
        entries: settlementEntries,
        previousOverdraft: carriedOverdraft(money, date),
        previousLatePhone: previousLatePhone(money.days, date),
        videoMin: answers.videoMin,
        gameMin: answers.gameMin,
        latePhone: answers.latePhone,
        settledAt: new Date().toISOString(),
        config: money.config
      })
      const next = { ...data, money: { ...money, days: upsertLedgerDay(money.days, settled) } }
      saveSoon(next)
      set({ data: next })
      get().rolloverMoneyWeek()
    },

    markRestDay: (date, answers) => {
      const data = get().data
      const rawMoney = data.money
      if (rawMoney?.enabled !== true) return
      const money = applyPendingMoneyConfig(rawMoney, dateKey(new Date()))
      if (money.days.find((d) => d.date === date)?.settledAt != null) return
      const settled = settleDay({
        date,
        entries: [],
        isRestDay: true,
        previousOverdraft: carriedOverdraft(money, date),
        previousLatePhone: previousLatePhone(money.days, date),
        latePhone: answers.latePhone,
        settledAt: new Date().toISOString(),
        config: money.config
      })
      const next = { ...data, money: { ...money, days: upsertLedgerDay(money.days, settled) } }
      saveSoon(next)
      set({ data: next })
      get().rolloverMoneyWeek()
    },

    addUnplannedEntry: (date, entry) => {
      const data = get().data
      const money = data.money
      if (money?.enabled !== true) return
      const existing = money.days.find((d) => d.date === date)
      if (existing?.settledAt != null) return
      const day: LedgerDay = existing
        ? { ...existing, entries: [...existing.entries, entry] }
        : {
            date,
            settledAt: null,
            entries: [entry],
            videoMin: 0,
            gameMin: 0,
            latePhone: false,
            dayLimit: 0,
            spentTC: 0,
            overdraft: 0,
            deltaLT: 0,
            nightPending: true,
            isRestDay: false
          }
      const next = { ...data, money: { ...money, days: upsertLedgerDay(money.days, day) } }
      saveSoon(next)
      set({ data: next })
    },

    removeUnplannedEntry: (date, entryId) => {
      const data = get().data
      const money = data.money
      if (money?.enabled !== true) return
      const existing = money.days.find((d) => d.date === date)
      if (!existing || existing.settledAt != null) return
      const entries = existing.entries.filter(
        (entry) => !(entry.id === entryId && entry.kind === 'unplanned' && !entry.commitmentId)
      )
      if (entries.length === existing.entries.length) return
      const next = {
        ...data,
        money: { ...money, days: upsertLedgerDay(money.days, { ...existing, entries }) }
      }
      saveSoon(next)
      set({ data: next })
    },

    completeQuadrantEvent: (event, answer, nowMin, date) => {
      const { data, recoveryMode } = get()
      if (recoveryMode) return false
      const commitment = findOpenCommitmentForCard(data.commitments ?? [], event.id)
      if (commitment) {
        return get().completeCommitment(
          commitment.id,
          date,
          'quadrant',
          answer.billable ? { actualMin: answer.actualMin, nowMin } : undefined
        )
      }
      if (data.money?.enabled !== true) return false
      if (
        !data.events.some((item) => item.id === event.id) &&
        data.commitments?.some((item) => item.quadrantEventId === event.id && item.completion)
      ) {
        return false
      }
      const mirroredWeekId = data.weekEvents.find((w) => w.quadrantEventId === event.id)?.id
      const removedGroupId = data.events.find((item) => item.id === event.id)?.groupId
      const events = eventRules.deleteEventFromList(data.events, event.id)
      const weekEvents = weekRules.unlinkQuadrantEvent(data.weekEvents, event.id)
      let next: AppData = {
        ...data,
        events,
        eventGroups: pruneEmptyEventGroups(events, data.eventGroups, [removedGroupId]),
        weekEvents
      }
      if (answer.billable) {
        next = withQuadrantBilling(
          next,
          event,
          date,
          { actualMin: answer.actualMin, nowMin },
          undefined,
          mirroredWeekId
        )
      }
      saveSoon(next)
      set({ data: next })
      return true
    },

    confirmNight: (previousDate, answer) => {
      const data = get().data
      const money = data.money
      if (money?.enabled !== true) return
      const day = money.days.find((d) => d.date === previousDate)
      if (!day || day.settledAt === null) return
      const nightEntry =
        answer.worked && answer.endMin !== undefined
          ? buildNightEntry(answer.endMin, billedNightMin(day), money.config)
          : null
      const entries = nightEntry ? [...day.entries, nightEntry] : day.entries
      const recomputed = settleDay({
        date: previousDate,
        entries,
        videoMin: day.videoMin ?? 0,
        gameMin: day.gameMin ?? 0,
        isRestDay: day.isRestDay === true,
        latePhone: day.latePhone === true,
        previousLatePhone: previousLatePhone(money.days, previousDate),
        previousOverdraft: carriedOverdraft(money, previousDate),
        settledAt: day.settledAt,
        config: money.config
      })
      const patched: LedgerDay = { ...recomputed, nightPending: false }
      const next = { ...data, money: { ...money, days: upsertLedgerDay(money.days, patched) } }
      saveSoon(next)
      set({ data: next })
      get().rolloverMoneyWeek()
    }
  }
}
