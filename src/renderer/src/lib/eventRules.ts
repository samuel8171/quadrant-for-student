import type { Quadrant, QuadrantEvent } from '../../../shared/types'
import {
  EVENT_HEIGHT_UNITS,
  autoEventWidth,
  clampEventToQuadrant,
  escalateEvent,
  quadrantOfEventCenter,
  type ViewState
} from './quadrantMath'
import { quadrantEventRect, rectsOverlap, type QuadRect } from './quadrantSync'

export function createEvent(
  text: string,
  quadrant: Quadrant,
  worldX: number,
  worldY: number,
  view: ViewState,
  categoryId?: string
): QuadrantEvent {
  const e: QuadrantEvent = {
    id: crypto.randomUUID(),
    text: text.trim(),
    remark: '',
    quadrant,
    ...(categoryId ? { categoryId } : {}),
    x: worldX,
    y: worldY,
    width: autoEventWidth(text, Boolean(categoryId)),
    createdAt: new Date().toISOString()
  }
  return clampEventToQuadrant(e, view)
}

/**
 * 把事件移动到新的左上角世界坐标。
 * 象限按卡片中心判定，避免贴轴时反复翻转；`view` 仅用于夹取（夹取本身已在世界单位下进行）。
 */
export function moveEvent(
  events: QuadrantEvent[],
  id: string,
  worldX: number,
  worldY: number,
  view: ViewState
): QuadrantEvent[] {
  return events.map((e) => {
    if (e.id !== id) return e
    const moved: QuadrantEvent = { ...e, x: worldX, y: worldY }
    return clampEventToQuadrant({ ...moved, quadrant: quadrantOfEventCenter(moved) }, view)
  })
}

/**
 * 拖动落点的纯计算版本：给定抓取偏移与指针世界坐标，算出夹取后的最终事件。
 * 拖动期间由页面用它渲染预览，抬起时才提交，避免逐帧写库。
 */
export function previewMove(
  e: QuadrantEvent,
  pointerWorldX: number,
  pointerWorldY: number,
  grabOffsetX: number,
  grabOffsetY: number,
  view: ViewState
): QuadrantEvent {
  const moved: QuadrantEvent = {
    ...e,
    x: pointerWorldX - grabOffsetX,
    y: pointerWorldY - grabOffsetY
  }
  return clampEventToQuadrant({ ...moved, quadrant: quadrantOfEventCenter(moved) }, view)
}

export function updateEventInList(
  events: QuadrantEvent[],
  id: string,
  patch: Partial<QuadrantEvent>,
  view: ViewState
): QuadrantEvent[] {
  return events.map((e) => {
    if (e.id !== id) return e
    const merged = { ...e, ...patch }
    if (
      merged.quadrant !== e.quadrant ||
      merged.x !== e.x ||
      merged.y !== e.y ||
      merged.width !== e.width
    ) {
      return clampEventToQuadrant(merged, view)
    }
    return merged
  })
}

export function deleteEventFromList(events: QuadrantEvent[], id: string): QuadrantEvent[] {
  return events.filter((e) => e.id !== id)
}

export function pasteEvent(
  events: QuadrantEvent[],
  source: QuadrantEvent,
  view: ViewState,
  targetX?: number,
  targetY?: number
): QuadrantEvent[] {
  const hasTarget = targetX !== undefined && targetY !== undefined
  const draft: QuadrantEvent = {
    ...source,
    id: crypto.randomUUID(),
    x: hasTarget ? (targetX as number) : source.x + 0.8,
    y: hasTarget ? (targetY as number) : source.y + 0.8,
    width: autoEventWidth(source.text, Boolean(source.categoryId))
  }
  const quadrant = hasTarget ? quadrantOfEventCenter(draft) : source.quadrant
  return [...events, clampEventToQuadrant({ ...draft, quadrant }, view)]
}

export function nextDuplicateTitle(
  sourceText: string,
  existingEvents: readonly Pick<QuadrantEvent, 'text'>[]
): string {
  const trimmed = sourceText.trim()
  const match = /^(.+)（(\d+)）$/.exec(trimmed)
  const base = match ? match[1] : trimmed
  const used = new Set(existingEvents.map((e) => e.text))
  let index = 1
  while (used.has(`${base}（${index}）`)) {
    index += 1
  }
  return `${base}（${index}）`
}

function paddedRect(rect: QuadRect, pad: number): QuadRect {
  return {
    left: rect.left - pad,
    top: rect.top + pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2
  }
}

export function findFreeSpotInQuadrant(
  source: Pick<QuadrantEvent, 'x' | 'y' | 'width' | 'quadrant'>,
  width: number,
  occupied: readonly QuadRect[],
  view: ViewState
): { x: number; y: number } {
  const PAD = 0.25
  const ROW_STEP = 2.2
  const COL_GAP = 0.6
  const isClear = (x: number, y: number): boolean => {
    const candidate = paddedRect({ left: x, top: y, width, height: EVENT_HEIGHT_UNITS }, PAD)
    return !occupied.some((rect) => rectsOverlap(candidate, rect))
  }
  const tryPoint = (rawX: number, rawY: number): { x: number; y: number } | null => {
    const clamped = clampEventToQuadrant(
      { id: '', text: '', remark: '', quadrant: source.quadrant, x: rawX, y: rawY, width, createdAt: '' },
      view
    )
    return isClear(clamped.x, clamped.y) ? { x: clamped.x, y: clamped.y } : null
  }

  const directOffsets: [number, number][] = [
    [source.x, source.y - ROW_STEP],
    [source.x + source.width + COL_GAP, source.y],
    [source.x, source.y + ROW_STEP],
    [source.x - width - COL_GAP, source.y]
  ]
  for (const [x, y] of directOffsets) {
    const hit = tryPoint(x, y)
    if (hit) return hit
  }

  const colStep = Math.max(width + COL_GAP, source.width + COL_GAP)
  for (let radius = 1; radius <= 12; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue
        const hit = tryPoint(source.x + dx * colStep, source.y + dy * ROW_STEP)
        if (hit) return hit
      }
    }
  }

  const stepY = source.quadrant === 1 || source.quadrant === 2 ? ROW_STEP : -ROW_STEP
  let fallbackY = source.y + stepY
  for (let i = 0; i < 64; i++) {
    const hit = tryPoint(source.x, fallbackY)
    if (hit) return hit
    fallbackY += stepY
  }
  const clamped = clampEventToQuadrant(
    { id: '', text: '', remark: '', quadrant: source.quadrant, x: source.x, y: fallbackY, width, createdAt: '' },
    view
  )
  return { x: clamped.x, y: clamped.y }
}

export function duplicateEventInList(
  events: QuadrantEvent[],
  sourceId: string,
  view: ViewState,
  extraOccupied: readonly QuadRect[] = []
): { events: QuadrantEvent[]; created: QuadrantEvent } | null {
  const source = events.find((e) => e.id === sourceId)
  if (!source) return null
  const text = nextDuplicateTitle(source.text, events)
  const width = autoEventWidth(text, Boolean(source.categoryId))
  const occupied: QuadRect[] = [
    ...events.filter((e) => e.quadrant === source.quadrant).map(quadrantEventRect),
    ...extraOccupied
  ]
  const pos = findFreeSpotInQuadrant(source, width, occupied, view)
  const { groupId: _omitGroup, ...rest } = source
  const created: QuadrantEvent = {
    ...rest,
    id: crypto.randomUUID(),
    text,
    width,
    x: pos.x,
    y: pos.y,
    quadrant: source.quadrant,
    photos: source.photos ? [...source.photos] : undefined,
    createdAt: new Date().toISOString()
  }
  return { events: [...events, created], created }
}

export function applyEscalations(events: QuadrantEvent[], now: Date): QuadrantEvent[] {
  let changed = false
  const next = events.map((e) => {
    const escalated = escalateEvent(e, now)
    if (escalated !== e) changed = true
    return escalated
  })
  return changed ? next : events
}
