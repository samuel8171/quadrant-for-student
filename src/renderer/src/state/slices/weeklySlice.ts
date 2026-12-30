import {
  cancelCommitment,
  commitmentDateMatches,
  commitmentToday,
  createCommitment,
  recordCommitmentCompletion,
  rescheduleCommitment
} from '../../../../shared/commitments'
import { canBillCommitmentOnDate } from '../../../../shared/money'
import { validTimetable } from '../../../../shared/timetable'
import type { AppData, WeekEvent } from '../../../../shared/types'
import * as eventRules from '../../lib/eventRules'
import * as quadrantSync from '../../lib/quadrantSync'
import * as weekRules from '../../lib/weekRules'
import {
  preservePastSchedule,
  validCommitmentSlot,
  writeCommitment
} from './commitmentHelpers'
import { withQuadrantBilling } from './moneyHelpers'
import { pruneEmptyEventGroups, setEventQuadrant, withQuadrantLayout } from './quadrantHelpers'
import type { AppState, AppStoreGet, AppStoreSet, StoreRuntimeDeps } from './types'

export function createWeeklySlice(
  set: AppStoreSet,
  get: AppStoreGet,
  { saveSoon }: StoreRuntimeDeps
): Pick<
  AppState,
  | 'addPreset'
  | 'updatePreset'
  | 'deletePreset'
  | 'setPresetOrder'
  | 'setTimetable'
  | 'bindCommitment'
  | 'changeCommitmentWindow'
  | 'scheduleCommitment'
  | 'cancelCommitment'
  | 'completeCommitment'
  | 'addWeekEvent'
  | 'updateWeekEvent'
  | 'deleteWeekEvent'
  | 'moveWeekEvent'
  | 'setWeekCounterOffset'
> {
  return {
    addPreset: (fields) => {
      if (!fields.title.trim()) return
      const preset = weekRules.createPreset(
        fields.title,
        fields.color,
        fields.quadrant,
        fields.durationMin,
        fields.remark,
        fields.categoryId
      )
      const data = { ...get().data, weekPresets: [...get().data.weekPresets, preset] }
      saveSoon(data)
      set({ data })
    },

    updatePreset: (id, patch) => {
      const data = {
        ...get().data,
        weekPresets: weekRules.updatePresetInList(get().data.weekPresets, id, patch)
      }
      saveSoon(data)
      set({ data })
    },

    deletePreset: (id) => {
      const data = {
        ...get().data,
        weekPresets: weekRules.deletePresetFromList(get().data.weekPresets, id)
      }
      saveSoon(data)
      set({ data })
    },

    setPresetOrder: (ids) => {
      const list = weekRules.reorderPresetsInList(get().data.weekPresets, ids)
      if (list === get().data.weekPresets) return
      const data = { ...get().data, weekPresets: list }
      saveSoon(data)
      set({ data })
    },

    setTimetable: (timetable) => {
      const { data, recoveryMode } = get()
      if (recoveryMode || !validTimetable(timetable)) return false
      const next: AppData = { ...data, version: 3, timetable }
      saveSoon(next)
      set({ data: next })
      return true
    },

    bindCommitment: (cardId, fields) => {
      const { data, recoveryMode } = get()
      const card = data.events.find((event) => event.id === cardId)
      if (recoveryMode || !card) return null
      const now = new Date()
      const commitment = createCommitment(data.commitments ?? [], {
        ...fields,
        id: crypto.randomUUID(),
        quadrantEventId: card.id,
        title: card.text,
        quadrant: card.quadrant,
        createdAt: now.toISOString()
      })
      if (!commitment) return null
      const linked = data.weekEvents.filter((event) => event.quadrantEventId === cardId)
      if (linked.length > 1 || (linked[0] && !validCommitmentSlot(commitment, linked[0], now))) {
        return null
      }
      const weekEvents = linked[0]
        ? data.weekEvents.map((event) =>
            event.id === linked[0].id
              ? { ...event, showInQuadrant: false, quadrantEventId: undefined, commitmentId: commitment.id }
              : event
          )
        : data.weekEvents
      const next = writeCommitment(data, commitment, weekEvents)
      saveSoon(next)
      set({ data: next })
      return commitment.id
    },

    changeCommitmentWindow: (id, fields) => {
      const { data, recoveryMode } = get()
      const commitment = data.commitments?.find((item) => item.id === id)
      if (recoveryMode || !commitment) return false
      const now = new Date()
      const updated = rescheduleCommitment(commitment, { ...fields, recordedAt: now.toISOString() })
      if (!updated) return false
      const weekEvents = data.weekEvents.filter(
        (event) => event.commitmentId !== id || commitmentDateMatches(updated, event.date)
      )
      const next = writeCommitment(data, updated, weekEvents)
      saveSoon(next)
      set({ data: next })
      return true
    },

    scheduleCommitment: (id, slot) => {
      const { data, recoveryMode } = get()
      const commitment = data.commitments?.find((item) => item.id === id)
      const now = new Date()
      if (recoveryMode || !commitment || !validCommitmentSlot(commitment, slot, now)) return false
      const { date, startMin, endMin } = slot
      const existing = data.weekEvents.find((event) => event.commitmentId === id)
      const event: WeekEvent = existing
        ? { ...existing, date, startMin, endMin }
        : {
            date,
            startMin,
            endMin,
            id: crypto.randomUUID(),
            commitmentId: id,
            title: commitment.title,
            quadrant: commitment.quadrant,
            color: '#8AB4F8',
            remark: '',
            showInQuadrant: false,
            createdAt: now.toISOString()
          }
      const weekEvents = existing
        ? data.weekEvents.map((item) => (item.id === existing.id ? event : item))
        : [...data.weekEvents, event]
      const next = { ...data, weekEvents }
      saveSoon(next)
      set({ data: next })
      return true
    },

    cancelCommitment: (id) => {
      const { data, recoveryMode } = get()
      const commitment = data.commitments?.find((item) => item.id === id)
      if (recoveryMode || !commitment) return false
      const now = new Date()
      const canceled = cancelCommitment(commitment, now.toISOString())
      if (!canceled) return false
      const next = writeCommitment(data, canceled, preservePastSchedule(data.weekEvents, canceled, now))
      saveSoon(next)
      set({ data: next })
      return true
    },

    completeCommitment: (id, actualDate, source, billing) => {
      const { data, recoveryMode } = get()
      const commitment = data.commitments?.find((item) => item.id === id)
      if (recoveryMode || !commitment) return false
      const now = new Date()
      const completed = recordCommitmentCompletion(commitment, {
        actualDate,
        source,
        recordedAt: now.toISOString()
      })
      if (!completed) return false
      const newerBinding = data.commitments?.some(
        (item) =>
          item.quadrantEventId === commitment.quadrantEventId &&
          item.createdAt > commitment.createdAt &&
          !item.canceledAt
      )
      const card = newerBinding
        ? undefined
        : data.events.find((event) => event.id === commitment.quadrantEventId)
      const events = card ? eventRules.deleteEventFromList(data.events, card.id) : data.events
      const past = preservePastSchedule(data.weekEvents, completed, now)
      const weekEvents = card ? weekRules.unlinkQuadrantEvent(past, card.id) : past
      let next = writeCommitment(
        { ...data, events, eventGroups: pruneEmptyEventGroups(events, data.eventGroups, [card?.groupId]) },
        completed,
        weekEvents
      )
      if (billing && canBillCommitmentOnDate(data.money, actualDate, commitmentToday(now, commitment.timeZone))) {
        const sourceEvent = card ?? {
          id: commitment.quadrantEventId,
          text: commitment.title,
          quadrant: commitment.quadrant
        }
        next = withQuadrantBilling(next, sourceEvent, actualDate, billing, id)
      }
      saveSoon(next)
      set({ data: next })
      return true
    },

    addWeekEvent: (fields) => {
      if (!fields.title.trim()) return { ok: true }
      const times = weekRules.clampEventTimes(fields.startMin, fields.endMin)
      const event: WeekEvent = {
        id: crypto.randomUUID(),
        date: fields.date,
        title: fields.title.trim(),
        color: fields.color,
        ...(fields.categoryId ? { categoryId: fields.categoryId } : {}),
        quadrant: fields.quadrant,
        startMin: times.startMin,
        endMin: times.endMin,
        remark: fields.remark,
        presetId: fields.presetId,
        showInQuadrant: fields.showInQuadrant ?? false,
        createdAt: new Date().toISOString()
      }
      let events = get().data.events
      if (event.showInQuadrant) {
        const pos = quadrantSync.findFreePosition(
          events,
          event.quadrant,
          quadrantSync.widthForTitle(event.title, Boolean(event.categoryId))
        )
        if (!pos) return { ok: false, reason: 'quadrant-full' }
        const synced = quadrantSync.buildQuadrantEvent(event, pos.x, pos.y)
        event.quadrantEventId = synced.id
        events = [...events, synced]
      }
      const data = { ...get().data, events, weekEvents: [...get().data.weekEvents, event] }
      saveSoon(data)
      set({ data })
      return { ok: true }
    },

    updateWeekEvent: (id, patch) => {
      const currentData = get().data
      const current = currentData.weekEvents.find((e) => e.id === id)
      if (!current) return { ok: true }
      const nextWeekEvents = weekRules.updateWeekEventInList(currentData.weekEvents, id, patch)
      const nextEvent = nextWeekEvents.find((e) => e.id === id)
      if (!nextEvent) return { ok: true }
      if (nextEvent.commitmentId !== current.commitmentId) {
        return { ok: false, reason: 'commitment-schedule' }
      }
      if (current.commitmentId) {
        const commitment = currentData.commitments?.find((item) => item.id === current.commitmentId)
        const slotChanged =
          nextEvent.date !== current.date ||
          nextEvent.startMin !== current.startMin ||
          nextEvent.endMin !== current.endMin
        if (
          nextEvent.showInQuadrant ||
          nextEvent.quadrantEventId ||
          (slotChanged && (!commitment || !validCommitmentSlot(commitment, nextEvent, new Date())))
        ) {
          return { ok: false, reason: 'commitment-schedule' }
        }
      }
      let events = currentData.events
      const show = patch.showInQuadrant !== undefined ? patch.showInQuadrant : current.showInQuadrant

      if (show && !nextEvent.quadrantEventId) {
        const pos = quadrantSync.findFreePosition(
          events,
          nextEvent.quadrant,
          quadrantSync.widthForTitle(nextEvent.title, Boolean(nextEvent.categoryId))
        )
        if (!pos) return { ok: false, reason: 'quadrant-full' }
        const synced = quadrantSync.buildQuadrantEvent(nextEvent, pos.x, pos.y)
        nextEvent.quadrantEventId = synced.id
        events = [...events, synced]
      } else if (!show && current.quadrantEventId) {
        events = events.filter((e) => e.id !== current.quadrantEventId)
        nextEvent.quadrantEventId = undefined
      } else if (show && current.quadrantEventId) {
        const existing = events.find((e) => e.id === current.quadrantEventId)
        const width = quadrantSync.widthForTitle(nextEvent.title, Boolean(nextEvent.categoryId))
        if (existing) {
          const quadrant =
            patch.quadrant !== undefined && patch.quadrant !== current.quadrant
              ? nextEvent.quadrant
              : existing.quadrant
          const updated = { ...existing }
          if (nextEvent.title !== current.title) {
            updated.text = nextEvent.title
            updated.width = width
          }
          if (nextEvent.categoryId !== current.categoryId) {
            if (nextEvent.categoryId) updated.categoryId = nextEvent.categoryId
            else delete updated.categoryId
            updated.width = width
          }
          if (nextEvent.remark !== current.remark) updated.remark = nextEvent.remark
          if (quadrant !== existing.quadrant) {
            const point = quadrantSync.findFreePosition(events, quadrant, updated.width)
            if (!point) return { ok: false, reason: 'quadrant-full' }
            Object.assign(updated, point, { quadrant })
          }
          const card =
            updated.width === existing.width && quadrant === existing.quadrant
              ? updated
              : setEventQuadrant(updated, quadrant)
          events = events.map((e) => (e.id === existing.id ? card : e))
        } else {
          const withoutOld = events.filter((e) => e.id !== current.quadrantEventId)
          const pos = quadrantSync.findFreePosition(withoutOld, nextEvent.quadrant, width)
          if (!pos) return { ok: false, reason: 'quadrant-full' }
          const synced = quadrantSync.buildQuadrantEvent(nextEvent, pos.x, pos.y)
          nextEvent.quadrantEventId = synced.id
          events = [...withoutOld, synced]
        }
      }
      const removedGroupId = current.quadrantEventId
        ? currentData.events.find((e) => e.id === current.quadrantEventId)?.groupId
        : undefined
      const data = {
        ...withQuadrantLayout(
          currentData,
          events,
          pruneEmptyEventGroups(events, currentData.eventGroups, [removedGroupId])
        ),
        weekEvents: nextWeekEvents
      }
      saveSoon(data)
      set({ data })
      return { ok: true }
    },

    deleteWeekEvent: (id) => {
      const currentData = get().data
      const current = currentData.weekEvents.find((e) => e.id === id)
      const events = current?.quadrantEventId
        ? currentData.events.filter((e) => e.id !== current.quadrantEventId)
        : currentData.events
      const removedGroupId = current?.quadrantEventId
        ? currentData.events.find((e) => e.id === current.quadrantEventId)?.groupId
        : undefined
      const data = {
        ...currentData,
        events,
        eventGroups: pruneEmptyEventGroups(events, currentData.eventGroups, [removedGroupId]),
        weekEvents: weekRules.deleteWeekEventFromList(currentData.weekEvents, id)
      }
      saveSoon(data)
      set({ data })
    },

    moveWeekEvent: (id, startMin) => {
      const current = get().data.weekEvents.find((event) => event.id === id)
      if (current?.commitmentId) {
        const moved = weekRules.moveWeekEventInList([current], id, startMin)[0]
        get().scheduleCommitment(current.commitmentId, moved)
        return
      }
      const data = {
        ...get().data,
        weekEvents: weekRules.moveWeekEventInList(get().data.weekEvents, id, startMin)
      }
      saveSoon(data)
      set({ data })
    },

    setWeekCounterOffset: (offset) => {
      const data = { ...get().data, weekCounterOffset: offset }
      saveSoon(data)
      set({ data })
    }
  }
}
