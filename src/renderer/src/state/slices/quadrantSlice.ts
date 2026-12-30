import { cancelCommitment, findOpenCommitmentForCard } from '../../../../shared/commitments'
import type { AppData, EventGroup, Quadrant, QuadrantEvent } from '../../../../shared/types'
import * as eventRules from '../../lib/eventRules'
import { MIN_EVENT_WIDTH_UNITS, EVENT_HEIGHT_UNITS } from '../../lib/quadrantMath'
import * as weekRules from '../../lib/weekRules'
import { preservePastSchedule, writeCommitment } from './commitmentHelpers'
import {
  placeGroupAnchor,
  positionInQuadrant,
  pruneEmptyEventGroups,
  setEventQuadrant,
  withQuadrantLayout
} from './quadrantHelpers'
import type { AppState, AppStoreGet, AppStoreSet, StoreRuntimeDeps } from './types'

let clipboard: QuadrantEvent | null = null

export function hasClipboardEvent(): boolean {
  return clipboard !== null
}

export function createQuadrantSlice(
  set: AppStoreSet,
  get: AppStoreGet,
  { saveSoon }: StoreRuntimeDeps
): Pick<
  AppState,
  | 'addEvent'
  | 'updateEvent'
  | 'deleteEvent'
  | 'moveEvent'
  | 'moveEventToQuadrant'
  | 'createEmptyEventGroup'
  | 'createEventGroupWithEvents'
  | 'renameEventGroup'
  | 'deleteEventGroup'
  | 'assignEventToGroup'
  | 'moveEventGroup'
  | 'moveEventGroupById'
  | 'moveEventGroupAnchor'
  | 'duplicateEvent'
  | 'copyEvent'
  | 'cutEvent'
  | 'pasteEvent'
  | 'applyEscalations'
> {
  return {
    addEvent: (text, quadrant, worldX, worldY, view, categoryId) => {
      const event = eventRules.createEvent(text, quadrant, worldX, worldY, view, categoryId)
      const current = get().data
      const data = withQuadrantLayout(current, [...current.events, event])
      saveSoon(data)
      set({ data })
    },

    updateEvent: (id, patch, view) => {
      const current = get().data
      const events = eventRules.updateEventInList(current.events, id, patch, view)
      const data = withQuadrantLayout(current, events)
      saveSoon(data)
      set({ data })
    },

    deleteEvent: (id, cancelBinding) => {
      const current = get().data
      const removedGroupId = current.events.find((event) => event.id === id)?.groupId
      const events = eventRules.deleteEventFromList(current.events, id)
      let data: AppData = {
        ...current,
        events,
        eventGroups: pruneEmptyEventGroups(events, current.eventGroups, [removedGroupId]),
        weekEvents: weekRules.unlinkQuadrantEvent(current.weekEvents, id)
      }
      if (cancelBinding) {
        const now = new Date()
        const binding = findOpenCommitmentForCard(current.commitments ?? [], id)
        const canceled = binding && cancelCommitment(binding, now.toISOString())
        if (!canceled) return
        data = writeCommitment(data, canceled, preservePastSchedule(data.weekEvents, canceled, now))
      }
      saveSoon(data)
      set({ data })
    },

    moveEvent: (id, worldX, worldY, view) => {
      const current = get().data
      const events = eventRules.moveEvent(current.events, id, worldX, worldY, view)
      const data = withQuadrantLayout(current, events)
      saveSoon(data)
      set({ data })
    },

    moveEventToQuadrant: (id, quadrant) => {
      const current = get().data
      const target = current.events.find((event) => event.id === id)
      if (!target || target.quadrant === quadrant) return
      const point = positionInQuadrant(target.x, target.y, target.width, target.quadrant, quadrant)
      const events = current.events.map((event) =>
        event === target ? setEventQuadrant({ ...event, ...point }, quadrant) : event
      )
      const data = withQuadrantLayout(current, events)
      saveSoon(data)
      set({ data })
    },

    createEmptyEventGroup: (fields) => {
      const current = get().data
      const raw: EventGroup = {
        ...fields,
        id: crypto.randomUUID(),
        name: fields.name.trim() || '新分组'
      }
      const group = placeGroupAnchor(raw, fields.anchorQuadrant, {
        x: fields.anchorX,
        y: fields.anchorY
      })
      const groups = [...(current.eventGroups ?? []), group]
      const data = withQuadrantLayout(current, current.events, groups)
      saveSoon(data)
      set({ data })
      return group.id
    },

    createEventGroupWithEvents: (fields, eventIds, moveEventId, quadrant) => {
      const group: EventGroup = { ...fields, id: crypto.randomUUID(), name: fields.name.trim() }
      const current = get().data
      const ids = new Set(eventIds)
      const previousGroupIds = current.events
        .filter((event) => ids.has(event.id))
        .map((event) => event.groupId)
      const events = current.events.map((event) => {
        if (!ids.has(event.id)) return event
        const member = { ...event, groupId: group.id }
        if (event.id !== moveEventId || quadrant === undefined) return member
        return setEventQuadrant({ ...member, x: group.anchorX, y: group.anchorY }, quadrant)
      })
      const groups = pruneEmptyEventGroups(
        events,
        [...(current.eventGroups ?? []), group],
        previousGroupIds
      )
      const data = withQuadrantLayout(current, events, groups)
      saveSoon(data)
      set({ data })
      return group.id
    },

    renameEventGroup: (id, name) => {
      const groupName = name.trim()
      const data = {
        ...get().data,
        eventGroups: (get().data.eventGroups ?? []).map((group) =>
          group.id === id ? { ...group, name: groupName } : group
        )
      }
      saveSoon(data)
      set({ data })
    },

    deleteEventGroup: (id) => {
      const current = get().data
      const groups = current.eventGroups?.filter((group) => group.id !== id)
      const events = current.events.map((event) => {
        if (event.groupId !== id) return event
        const { groupId: _removed, ...rest } = event
        return rest
      })
      const data = {
        ...current,
        events,
        eventGroups: groups
      }
      saveSoon(data)
      set({ data })
    },

    assignEventToGroup: (eventId, groupId, quadrant, targetPoint) => {
      const current = get().data
      const target = current.events.find((event) => event.id === eventId)
      const group = current.eventGroups?.find((item) => item.id === groupId)
      if (!target || (groupId !== undefined && !group)) return
      const { groupId: previousGroupId, ...independent } = target
      let updated: QuadrantEvent = group ? { ...independent, groupId: group.id } : independent
      if (quadrant !== undefined) {
        const destination = targetPoint ?? (group ? { x: group.anchorX, y: group.anchorY } : target)
        updated = setEventQuadrant({ ...updated, x: destination.x, y: destination.y }, quadrant)
      }
      const events = current.events.map((event) => (event === target ? updated : event))
      const data = withQuadrantLayout(
        current,
        events,
        pruneEmptyEventGroups(events, current.eventGroups, [previousGroupId])
      )
      saveSoon(data)
      set({ data })
    },

    moveEventGroup: (eventId, quadrant, deltaX, deltaY, anchorPoint) => {
      const current = get().data
      const event = current.events.find((item) => item.id === eventId)
      if (!event) return
      const groupId = event.groupId
      const point = (
        x: number,
        y: number,
        width: number,
        from: Quadrant
      ): { x: number; y: number } =>
        deltaX !== undefined || deltaY !== undefined
          ? { x: x + (deltaX ?? 0), y: y + (deltaY ?? 0) }
          : positionInQuadrant(x, y, width, from, quadrant)
      const events = current.events.map((item) =>
        item === event || (groupId && item.groupId === groupId)
          ? setEventQuadrant({ ...item, ...point(item.x, item.y, item.width, item.quadrant) }, quadrant)
          : item
      )
      const groups = current.eventGroups?.map((group) =>
        group.id === groupId
          ? placeGroupAnchor(
              group,
              quadrant,
              anchorPoint ??
                point(group.anchorX, group.anchorY, MIN_EVENT_WIDTH_UNITS, group.anchorQuadrant)
            )
          : group
      )
      const data = withQuadrantLayout(current, events, groups)
      saveSoon(data)
      set({ data })
    },

    moveEventGroupById: (groupId, quadrant, anchorPoint) => {
      const current = get().data
      const targetGroup = current.eventGroups?.find((group) => group.id === groupId)
      if (!targetGroup) return
      const member = current.events.find((item) => item.groupId === groupId)
      if (member) {
        const nextAnchor =
          anchorPoint ??
          positionInQuadrant(
            targetGroup.anchorX,
            targetGroup.anchorY,
            MIN_EVENT_WIDTH_UNITS,
            targetGroup.anchorQuadrant,
            quadrant
          )
        get().moveEventGroup(member.id, quadrant, undefined, undefined, nextAnchor)
        return
      }
      const nextAnchor =
        anchorPoint ??
        positionInQuadrant(
          targetGroup.anchorX,
          targetGroup.anchorY,
          MIN_EVENT_WIDTH_UNITS,
          targetGroup.anchorQuadrant,
          quadrant
        )
      const groups = current.eventGroups?.map((group) =>
        group.id === groupId ? placeGroupAnchor(group, quadrant, nextAnchor) : group
      )
      const data = withQuadrantLayout(current, current.events, groups)
      saveSoon(data)
      set({ data })
    },

    moveEventGroupAnchor: (groupId, x, y) => {
      const current = get().data
      const target = current.eventGroups?.find((group) => group.id === groupId)
      if (!target) return
      const groups = current.eventGroups?.map((group) =>
        group === target ? placeGroupAnchor(group, group.anchorQuadrant, { x, y }) : group
      )
      const data = withQuadrantLayout(current, current.events, groups)
      saveSoon(data)
      set({ data })
    },

    duplicateEvent: (id, view) => {
      const current = get().data
      const source = current.events.find((e) => e.id === id)
      if (!source) return null
      const extraOccupied = (current.eventGroups ?? [])
        .filter((group) => group.anchorQuadrant === source.quadrant)
        .map((group) => ({
          left: group.anchorX,
          top: group.anchorY,
          width: 8,
          height: EVENT_HEIGHT_UNITS
        }))
      const result = eventRules.duplicateEventInList(current.events, id, view, extraOccupied)
      if (!result) return null
      const data = withQuadrantLayout(current, result.events)
      saveSoon(data)
      set({ data })
      return result.created.id
    },

    copyEvent: (id) => {
      clipboard = get().data.events.find((e) => e.id === id) ?? null
    },

    cutEvent: (id) => {
      const current = get().data
      clipboard = current.events.find((e) => e.id === id) ?? null
      if (clipboard) {
        const events = eventRules.deleteEventFromList(current.events, id)
        const data = {
          ...current,
          events,
          eventGroups: pruneEmptyEventGroups(events, current.eventGroups, [clipboard.groupId]),
          weekEvents: weekRules.unlinkQuadrantEvent(current.weekEvents, id)
        }
        saveSoon(data)
        set({ data })
      }
    },

    pasteEvent: (view, targetX, targetY) => {
      if (!clipboard) return
      const current = get().data
      const { groupId, ...ungrouped } = clipboard
      const source = current.eventGroups?.some((group) => group.id === groupId)
        ? clipboard
        : ungrouped
      const events = eventRules.pasteEvent(current.events, source, view, targetX, targetY)
      const data = withQuadrantLayout(current, events)
      saveSoon(data)
      set({ data })
    },

    applyEscalations: () => {
      if (get().tutorialSandbox) return
      const current = get().data
      const events = eventRules.applyEscalations(current.events, new Date())
      if (events === current.events) return
      const data = withQuadrantLayout(current, events)
      saveSoon(data)
      set({ data })
    }
  }
}
