import type { EventGroup, Quadrant, QuadrantEvent } from '../../../../shared/types'
import {
  EVENT_HEIGHT_UNITS,
  MAX_ZOOM,
  UNIT,
  screenToWorldX,
  screenToWorldY,
  type BoardCard,
  type ViewState
} from '../../lib/quadrantMath'
import { CAMERA_STORAGE_KEY } from './quadrantPalette'

export interface EditingState {
  mode: 'create' | 'edit'
  id?: string
  text: string
  quadrant: Quadrant
  x: number
  y: number
}

export interface DragState {
  card: BoardCard
  /** 指针世界坐标 - 卡片左上角世界坐标：拖动时卡片不再跳位。 */
  grabOffsetX: number
  grabOffsetY: number
  /** 拖动起点实测卡片未缩放宽高（世界像素），用于让虚线落点框与卡片逐像素一致。 */
  widthPx?: number
  heightPx?: number
}

export interface PreviewState {
  id: string
  x: number
  y: number
  quadrant: Quadrant
  floatingX: number
  floatingY: number
  widthPx?: number
  heightPx?: number
}

export interface ViewportSize {
  width: number
  height: number
}

export interface Camera {
  x: number
  y: number
  zoom: number
}

export interface GroupDrop {
  eventId: string
  targetId?: string
  targetGroupId?: string
  sourceQuadrant: Quadrant
  targetQuadrant: Quadrant
}

export type GroupDropTarget = { kind: 'event'; id: string } | { kind: 'group'; id: string }

export interface AnchorDragState {
  group: EventGroup
  grabOffsetX: number
  grabOffsetY: number
}

export interface AnchorPreviewState {
  groupId: string
  x: number
  y: number
  quadrant: Quadrant
  floatingX: number
  floatingY: number
}

export function nextGroupName(groups: readonly EventGroup[]): string {
  const used = new Set(groups.map((group) => group.name))
  let index = 1
  while (used.has(`分组 ${index}`)) index += 1
  return `分组 ${index}`
}

export function directionToAnchor(card: Pick<QuadrantEvent, 'x' | 'y'>, group: EventGroup): string {
  const dx = group.anchorX - card.x
  const dy = group.anchorY - card.y
  if (Math.abs(dx) > Math.abs(dy) * 2) return dx > 0 ? '→' : '←'
  if (Math.abs(dy) > Math.abs(dx) * 2) return dy > 0 ? '↑' : '↓'
  if (dy > 0) return dx > 0 ? '↗' : '↖'
  return dx > 0 ? '↘' : '↙'
}

export function connectorPath(
  from: Pick<QuadrantEvent, 'x' | 'y' | 'width'>,
  to: Pick<QuadrantEvent, 'x' | 'y' | 'width'>
): string | null {
  const start = { x: from.x + from.width / 2, y: from.y - EVENT_HEIGHT_UNITS / 2 }
  const end = { x: to.x + to.width / 2, y: to.y - EVENT_HEIGHT_UNITS / 2 }
  const dx = end.x - start.x
  const dy = end.y - start.y
  const edge = (width: number): number =>
    Math.min(
      (width / 2 + 0.15) / Math.abs(dx),
      (EVENT_HEIGHT_UNITS / 2 + 0.15) / Math.abs(dy)
    )
  const outset = edge(from.width)
  const inset = edge(to.width)
  if (outset + inset >= 1) return null
  return `M ${(start.x + dx * outset) * UNIT} ${-(start.y + dy * outset) * UNIT} L ${(end.x - dx * inset) * UNIT} ${-(end.y - dy * inset) * UNIT}`
}

export function worldCamera(view: ViewState, { width, height }: ViewportSize): Camera {
  return { x: screenToWorldX(width / 2, view), y: screenToWorldY(height / 2, view), zoom: view.zoom }
}

export function centeredOn({ x, y, zoom }: Camera, { width, height }: ViewportSize): ViewState {
  return { zoom, panX: width / 2 - x * UNIT * zoom, panY: height / 2 + y * UNIT * zoom }
}

export function readCamera(): Camera {
  try {
    const raw = window.localStorage.getItem(CAMERA_STORAGE_KEY)
    const saved: Partial<Camera> | null = raw ? JSON.parse(raw) : null
    if (
      saved &&
      typeof saved.x === 'number' &&
      typeof saved.y === 'number' &&
      typeof saved.zoom === 'number' &&
      Number.isFinite(saved.x) &&
      Number.isFinite(saved.y) &&
      saved.zoom > 0 &&
      saved.zoom <= MAX_ZOOM
    ) {
      return { x: saved.x, y: saved.y, zoom: saved.zoom }
    }
  } catch {
    /* Browser storage can be unavailable. */
  }
  return { x: 0, y: 0, zoom: 1 }
}

export function saveCamera(camera: Camera | null): void {
  if (!camera) return
  try {
    window.localStorage.setItem(CAMERA_STORAGE_KEY, JSON.stringify(camera))
  } catch {
    /* Storage unavailable. */
  }
}
