import type { AppData, EventGroup, Quadrant, QuadrantEvent } from '../../../../shared/types'
import {
  boundsForEvents,
  clampEventToQuadrant,
  DEFAULT_WORLD_BOUNDS,
  EVENT_HEIGHT_UNITS,
  MIN_EVENT_WIDTH_UNITS
} from '../../lib/quadrantMath'

export function withQuadrantLayout(
  current: AppData,
  events: QuadrantEvent[],
  eventGroups = current.eventGroups
): AppData {
  const base = current.canvasBounds ?? DEFAULT_WORLD_BOUNDS
  const widths = new Map<string, number>()
  for (const event of events) {
    if (event.groupId) {
      widths.set(event.groupId, Math.max(widths.get(event.groupId) ?? MIN_EVENT_WIDTH_UNITS, event.width))
    }
  }
  const anchors = (eventGroups ?? []).map((group) => ({
    x: group.anchorX,
    y: group.anchorY,
    width: widths.get(group.id) ?? MIN_EVENT_WIDTH_UNITS
  }))
  const required = boundsForEvents([...events, ...anchors], base)
  const expanded =
    required.minX < base.minX ||
    required.minY < base.minY ||
    required.maxX > base.maxX ||
    required.maxY > base.maxY
  return { ...current, events, eventGroups, ...(expanded ? { canvasBounds: required } : {}) }
}

export function pruneEmptyEventGroups(
  events: QuadrantEvent[],
  groups: EventGroup[] | undefined,
  onlyGroupIds?: Iterable<string | undefined>
): EventGroup[] | undefined {
  if (!groups) return groups
  const scope = onlyGroupIds
    ? new Set(Array.from(onlyGroupIds).filter((id): id is string => Boolean(id)))
    : null
  if (scope && scope.size === 0) return groups
  const used = new Set(events.map((event) => event.groupId).filter((id): id is string => Boolean(id)))
  const next = groups.filter(
    (group) => used.has(group.id) || (scope !== null && !scope.has(group.id))
  )
  return next.length === groups.length ? groups : next
}

export function setEventQuadrant(event: QuadrantEvent, quadrant: Quadrant): QuadrantEvent {
  return clampEventToQuadrant({ ...event, quadrant }, { zoom: 1, panX: 0, panY: 0 })
}

export function positionInQuadrant(
  x: number,
  y: number,
  width: number,
  from: Quadrant,
  to: Quadrant
): { x: number; y: number } {
  const left = (quadrant: Quadrant): boolean => quadrant === 2 || quadrant === 3
  const top = (quadrant: Quadrant): boolean => quadrant === 1 || quadrant === 2
  return {
    x: left(from) === left(to) ? x : -x - width,
    y: top(from) === top(to) ? y : EVENT_HEIGHT_UNITS - y
  }
}

export function placeGroupAnchor(
  group: EventGroup,
  quadrant: Quadrant,
  point: { x: number; y: number }
): EventGroup {
  const anchor = setEventQuadrant(
    { id: group.id, text: '', remark: '', quadrant, ...point, width: MIN_EVENT_WIDTH_UNITS, createdAt: '' },
    quadrant
  )
  return { ...group, anchorQuadrant: quadrant, anchorX: anchor.x, anchorY: anchor.y }
}
