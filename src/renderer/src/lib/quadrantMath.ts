import type { EventGroup, Quadrant, QuadrantEvent } from '../../../shared/types'

export interface ViewState {
  zoom: number
  panX: number
  panY: number
}

export interface WorldBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export const UNIT = 20
export const MIN_ZOOM = 0.001
export const MAX_ZOOM = 2.5
export const DEFAULT_WORLD_BOUNDS: WorldBounds = { minX: -120, minY: -100, maxX: 120, maxY: 100 }
/** 轴距（屏幕像素），仅用于画布绘制与旧测试基准。 */
export const AXIS_GAP_PX = 10
/**
 * 轴距（世界单位）。事件坐标以世界单位落库，因此约束必须用世界单位表达；
 * 若沿用 `AXIS_GAP_PX` 直接算屏幕矩形，合法位置会随缩放漂移
 * （zoom 2.5 时合法 → zoom 0.5 时视觉轴距只剩 2px）。
 */
export const AXIS_GAP_UNITS = AXIS_GAP_PX / UNIT
export const EDGE_MARGIN_PX = 10
export const MAX_EVENT_WIDTH_UNITS = 20
export const MIN_EVENT_WIDTH_UNITS = 2.5
export const EVENT_HEIGHT_UNITS = 1.6

export const QUADRANT_ORDER = [2, 1, 3, 4] as const

export const QUADRANT_META: Record<
  Quadrant,
  { label: string; color: string; corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' }
> = {
  1: { label: '重要紧急', color: '#FF8C00', corner: 'top-right' },
  2: { label: '重要不紧急', color: '#FFA500', corner: 'top-left' },
  3: { label: '不重要不紧急', color: '#008B8B', corner: 'bottom-left' },
  4: { label: '不重要紧急', color: '#483D8B', corner: 'bottom-right' }
}

export function clampZoom(zoom: number, minimum = MIN_ZOOM): number {
  return Math.min(MAX_ZOOM, Math.max(minimum, zoom))
}

export function worldToScreenX(wx: number, view: ViewState): number {
  return view.panX + wx * UNIT * view.zoom
}

export function worldToScreenY(wy: number, view: ViewState): number {
  return view.panY - wy * UNIT * view.zoom
}

export function screenToWorldX(sx: number, view: ViewState): number {
  return (sx - view.panX) / (UNIT * view.zoom)
}

export function screenToWorldY(sy: number, view: ViewState): number {
  return (view.panY - sy) / (UNIT * view.zoom)
}

export function quadrantOfWorldPoint(wx: number, wy: number): Quadrant {
  if (wx >= 0 && wy >= 0) return 1
  if (wx < 0 && wy >= 0) return 2
  if (wx < 0 && wy < 0) return 3
  return 4
}

/** 鼠标离开视口时取消拖动；触屏/笔由指针捕获接管，不应因此中断。 */
export function shouldClearDragOnPointerLeave(pointerType: string): boolean {
  return pointerType !== 'touch' && pointerType !== 'pen'
}

export function clampOrigin(
  view: ViewState,
  width: number,
  height: number,
  bounds: WorldBounds = DEFAULT_WORLD_BOUNDS
): ViewState {
  const scale = UNIT * view.zoom
  const margin = EDGE_MARGIN_PX
  return {
    zoom: view.zoom,
    panX: Math.min(width - margin - bounds.minX * scale, Math.max(margin - bounds.maxX * scale, view.panX)),
    panY: Math.min(height - margin + bounds.maxY * scale, Math.max(margin + bounds.minY * scale, view.panY))
  }
}

/**
 * 画布最小缩放下限：确保至少有一条轴（宽或高）完整撑满视口，
 * 从而四条画布边界最多只能同时露出左右两条或上下两条，绝不同时露出三条及以上。
 */
export function minCanvasZoom(
  bounds: WorldBounds,
  width: number,
  height: number
): number {
  if (width <= 0 || height <= 0) return MIN_ZOOM
  const worldWidth = Math.max(1, bounds.maxX - bounds.minX) * UNIT
  const worldHeight = Math.max(1, bounds.maxY - bounds.minY) * UNIT
  const fit = Math.min(width / worldWidth, height / worldHeight)
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fit))
}

/**
 * 约束画布相机：
 * - 缩放不低于 `minCanvasZoom(bounds, width, height)`（至少一轴撑满视口）；
 * - 撑满视口的轴紧贴视口边沿（不拖出空白区）；
 * - 小于视口的轴保持在视口内居中（仅该轴两侧共露两条边）。
 */
export function clampCanvasView(
  view: ViewState,
  width: number,
  height: number,
  bounds: WorldBounds = DEFAULT_WORLD_BOUNDS
): ViewState {
  if (width <= 0 || height <= 0) return view
  const minZoom = minCanvasZoom(bounds, width, height)
  const zoom = clampZoom(view.zoom, minZoom)
  const scale = UNIT * zoom
  const spanX = (bounds.maxX - bounds.minX) * scale
  const spanY = (bounds.maxY - bounds.minY) * scale
  const panX =
    spanX >= width
      ? Math.min(-bounds.minX * scale, Math.max(width - bounds.maxX * scale, view.panX))
      : (width - (bounds.minX + bounds.maxX) * scale) / 2
  const panY =
    spanY >= height
      ? Math.min(bounds.maxY * scale, Math.max(height + bounds.minY * scale, view.panY))
      : (height + (bounds.minY + bounds.maxY) * scale) / 2
  return { zoom, panX, panY }
}

/** Fit the complete world bounds in the viewport while preserving room for card edges. */
export function fitBounds(
  bounds: WorldBounds,
  width: number,
  height: number,
  padding = 40
): ViewState {
  if (width <= 0 || height <= 0) return { zoom: MIN_ZOOM, panX: width / 2, panY: height / 2 }
  const inset = Math.min(padding, width / 4, height / 4)
  const worldWidth = Math.max(1, bounds.maxX - bounds.minX) * UNIT
  const worldHeight = Math.max(1, bounds.maxY - bounds.minY) * UNIT
  const zoom = Math.min(MAX_ZOOM, (width - inset * 2) / worldWidth, (height - inset * 2) / worldHeight)
  return {
    zoom,
    panX: (width - (bounds.minX + bounds.maxX) * UNIT * zoom) / 2,
    panY: (height + (bounds.minY + bounds.maxY) * UNIT * zoom) / 2
  }
}

export function boundsForEvents(
  events: readonly Pick<QuadrantEvent, 'x' | 'y' | 'width'>[],
  initial: WorldBounds = DEFAULT_WORLD_BOUNDS
): WorldBounds {
  const pad = 4
  const bounds = { ...initial }
  for (const { x, y, width } of events) {
    bounds.minX = Math.min(bounds.minX, x - pad)
    bounds.maxX = Math.max(bounds.maxX, x + width + pad)
    bounds.minY = Math.min(bounds.minY, y - EVENT_HEIGHT_UNITS - pad)
    bounds.maxY = Math.max(bounds.maxY, y + pad)
  }
  return bounds
}

export function zoomAt(
  viewportX: number,
  viewportY: number,
  nextZoom: number,
  view: ViewState,
  minimum = Math.min(MIN_ZOOM, view.zoom)
): ViewState {
  const zoom = clampZoom(nextZoom, minimum)
  const wx = screenToWorldX(viewportX, view)
  const wy = screenToWorldY(viewportY, view)
  return {
    zoom,
    panX: viewportX - wx * UNIT * zoom,
    panY: viewportY + wy * UNIT * zoom
  }
}

function visualLineUnits(line: string): number {
  let units = 0
  for (const ch of line) {
    const code = ch.codePointAt(0) ?? 0
    // CJK / full-width characters (~13px @ 13px font = 0.65u); ASCII / half-width (~7.4px = 0.37u).
    const isWide =
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      code >= 0x1f300
    units += isWide ? 0.65 : 0.37
  }
  return units
}

/**
 * 贴合文字内容并保持左右留白恒定的事件块宽度（世界单位，1u = 20px）。
 * 恒定水平留白 = 20px（左右各 10px）+ 2px 描边 = 1.1u；带左侧分类小方块时额外补 1.0u（18px 图标 + 6px 间距 - 4px 左内缩）。
 */
export function autoEventWidth(text: string, hasCategory = false): number {
  const lines = text.split(/\r?\n/)
  const textUnits = lines.reduce((max, line) => Math.max(max, visualLineUnits(line)), 0)
  const padUnits = 1.1 + (hasCategory ? 1.0 : 0)
  const estimated = Math.round((textUnits + padUnits) * 10) / 10
  return Math.min(MAX_EVENT_WIDTH_UNITS, Math.max(MIN_EVENT_WIDTH_UNITS, estimated))
}

export function eventScreenRect(
  e: QuadrantEvent,
  view: ViewState
): { left: number; top: number; width: number; height: number } {
  return {
    left: worldToScreenX(e.x, view),
    top: worldToScreenY(e.y, view),
    width: e.width * UNIT * view.zoom,
    height: EVENT_HEIGHT_UNITS * UNIT * view.zoom
  }
}

/**
 * 事件所属象限，按**卡片中心**判定而非左上角锚点。
 * 事件在世界坐标系里占据 x ∈ [x, x+width)、y ∈ [y-EVENT_HEIGHT_UNITS, y]
 * （屏幕向下 = 世界 y 减小），因此中心为 (x+width/2, y-EVENT_HEIGHT_UNITS/2)。
 * 用锚点判定会让贴轴卡片在拖动时反复翻转象限。
 */
export function quadrantOfEventCenter(
  e: Pick<QuadrantEvent, 'x' | 'y' | 'width'>
): Quadrant {
  return quadrantOfWorldPoint(e.x + e.width / 2, e.y - EVENT_HEIGHT_UNITS / 2)
}

/**
 * 把事件夹进它所属象限，并保持与坐标轴的最小间距。
 *
 * `view` 参数**有意不使用**：轴距现在是世界单位常量（`AXIS_GAP_UNITS`），
 * 与缩放无关。保留形参是为了不改动既有调用点与测试基准。
 * 旧实现按屏幕像素夹取，等价于世界间距 = AXIS_GAP_PX / (UNIT * zoom)，
 * 于是 zoom 2.5 时合法的位置缩到 0.5 后视觉轴距只剩约 2px。
 */
export function clampEventToQuadrant(e: QuadrantEvent, view: ViewState): QuadrantEvent {
  void view
  const gap = AXIS_GAP_UNITS
  let x = e.x
  let y = e.y
  if (e.quadrant === 1 || e.quadrant === 4) {
    x = Math.max(x, gap)
  } else {
    x = Math.min(x + e.width, -gap) - e.width
  }
  if (e.quadrant === 1 || e.quadrant === 2) {
    y = Math.max(y, gap + EVENT_HEIGHT_UNITS)
  } else {
    y = Math.min(y, -gap)
  }
  return { ...e, x, y }
}

export function escalateEvent(e: QuadrantEvent, now: Date): QuadrantEvent {
  if (!e.escalateAt || e.quadrant === 1 || e.quadrant === 4) return e
  if (new Date(e.escalateAt).getTime() > now.getTime()) return e
  const target: Quadrant = e.quadrant === 2 ? 1 : 4
  return { ...e, quadrant: target, x: -e.x - e.width, escalateAt: undefined }
}

export const BUBBLE_GAP_PX = 8
export const BUBBLE_MARGIN_PX = 8
export const ESTIMATED_BUBBLE_HEIGHT_PX = 160

export function computeBubbleCenter(
  cardLeft: number,
  cardTop: number,
  cardBottom: number,
  viewportHeight: number,
  measuredHeight: number
): { top: string; left: string; placement: 'above' | 'below' } {
  const height = measuredHeight > 0 ? measuredHeight : ESTIMATED_BUBBLE_HEIGHT_PX
  const fitsAbove = cardTop - BUBBLE_GAP_PX - height >= BUBBLE_MARGIN_PX
  const fitsBelow = viewportHeight <= 0 || cardBottom + BUBBLE_GAP_PX + height <= viewportHeight - BUBBLE_MARGIN_PX
  const placement: 'above' | 'below' = fitsAbove
    ? 'above'
    : fitsBelow
      ? 'below'
      : cardTop >= viewportHeight - cardBottom
        ? 'above'
        : 'below'
  const targetY = placement === 'above'
    ? `calc(${cardTop}px - ${BUBBLE_GAP_PX}px - var(--gs-panel-h, 0px) / 2)`
    : `calc(${cardBottom}px + ${BUBBLE_GAP_PX}px + var(--gs-panel-h, 0px) / 2)`
  const targetX = `calc(${cardLeft}px + var(--gs-panel-w, 0px) / 2)`
  return {
    top: `max(calc(var(--gs-panel-h, 0px) / 2 + ${BUBBLE_MARGIN_PX}px), min(${targetY}, calc(100% - var(--gs-panel-h, 0px) / 2 - ${BUBBLE_MARGIN_PX}px)))`,
    left: `max(calc(var(--gs-panel-w, 0px) / 2 + ${BUBBLE_MARGIN_PX}px), min(${targetX}, calc(100% - var(--gs-panel-w, 0px) / 2 - ${BUBBLE_MARGIN_PX}px)))`,
    placement
  }
}

export const EXPANDED_GROUP_ROW_STEP = 1.95

export interface BoardCard {
  event: QuadrantEvent
  display: QuadrantEvent
  group?: EventGroup
  total: number
  local: number
  expandedMember?: boolean
}

export interface ExpandedGroupHeader {
  key: string
  group: EventGroup
  quadrant: Quadrant
  x: number
  y: number
  width: number
  local: number
  total: number
  isRemote: boolean
  memberCount: number
}

export function layoutCanvasGroups(
  events: readonly QuadrantEvent[],
  groups: readonly EventGroup[],
  revealedId: string | null,
  expandedKeys: ReadonlySet<string>
): { cards: BoardCard[]; expandedHeaders: ExpandedGroupHeader[] } {
  const groupsById = new Map(groups.map((group) => [group.id, group]))
  const members = new Map<string, QuadrantEvent[]>()
  const cards: BoardCard[] = []
  const expandedHeaders: ExpandedGroupHeader[] = []

  for (const event of events) {
    if (!event.groupId || !groupsById.has(event.groupId)) {
      cards.push({ event, display: event, total: 1, local: 1 })
      continue
    }
    const existing = members.get(event.groupId) ?? []
    existing.push(event)
    members.set(event.groupId, existing)
  }

  const identityView: ViewState = { zoom: 1, panX: 0, panY: 0 }
  for (const [id, all] of members) {
    const group = groupsById.get(id)!
    for (const quadrant of QUADRANT_ORDER) {
      const local = all.filter((event) => event.quadrant === quadrant)
      if (local.length === 0) continue
      const main = quadrant === group.anchorQuadrant
      const distance = (event: QuadrantEvent): number => Math.hypot(event.x - group.anchorX, event.y - group.anchorY)
      const representative = main
        ? local.reduce((closest, candidate) => distance(candidate) < distance(closest) ? candidate : closest)
        : local[0]
      const baseX = main ? group.anchorX : representative.x
      const baseY = main ? group.anchorY : representative.y
      const key = `${quadrant}:${group.id}`
      if (!expandedKeys.has(key)) {
        const event = local.find((member) => member.id === revealedId) ?? representative
        const display = clampEventToQuadrant({ ...event, x: baseX, y: baseY }, identityView)
        cards.push({ event, display, group, total: all.length, local: local.length })
        continue
      }
      const headerWidth = Math.max(8, ...local.map((member) => member.width))
      const clampedHeader = clampEventToQuadrant(
        { id: group.id, text: group.name, remark: '', quadrant, x: baseX, y: baseY, width: headerWidth, createdAt: '' },
        identityView
      )
      expandedHeaders.push({
        key,
        group,
        quadrant,
        x: clampedHeader.x,
        y: clampedHeader.y,
        width: headerWidth,
        local: local.length,
        total: all.length,
        isRemote: !main,
        memberCount: local.length
      })
      local.forEach((member, index) => {
        const display = clampEventToQuadrant(
          { ...member, x: clampedHeader.x, y: clampedHeader.y - (index + 1) * EXPANDED_GROUP_ROW_STEP },
          identityView
        )
        cards.push({ event: member, display, group, total: all.length, local: local.length, expandedMember: true })
      })
    }
  }

  return { cards, expandedHeaders }
}
