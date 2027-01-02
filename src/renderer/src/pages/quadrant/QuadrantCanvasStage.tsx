import { Fragment, memo, useState, type MutableRefObject, type RefObject } from 'react'
import { ChevronDown, Folder, Info } from 'lucide-react'
import type { EventGroup, Quadrant, QuadrantEvent } from '../../../../shared/types'
import type { ContextMenuState } from '../../components/ContextMenu'
import EventCard from '../../components/EventCard'
import { fullscreenOrigin, type FullscreenOrigin } from '../../components/glass/FullscreenMorph'
import {
  EVENT_HEIGHT_UNITS,
  EXPANDED_GROUP_ROW_STEP,
  UNIT,
  autoEventWidth,
  worldToScreenX,
  worldToScreenY,
  type BoardCard,
  type ViewState
} from '../../lib/quadrantMath'
import {
  TUTORIAL_EVENT_CET1_ID,
  TUTORIAL_EVENT_CET2_ID,
  TUTORIAL_EVENT_HW_ID
} from '../../lib/tutorialFixtures'
import {
  connectorPath,
  directionToAnchor,
  type AnchorPreviewState,
  type DragState,
  type EditingState,
  type GroupDropTarget,
  type PreviewState
} from './quadrantGeometry'

interface ExpandedHeader {
  key: string
  group: EventGroup
  quadrant: Quadrant
  x: number
  y: number
  width: number
  memberCount: number
  total: number
  local: number
  isRemote: boolean
}

const InlineEventInput = memo(function InlineEventInput({
  editing,
  lastPointerTypeRef,
  onCommitEditing,
  onCancelEditing
}: {
  editing: EditingState
  lastPointerTypeRef: MutableRefObject<string>
  onCommitEditing: (value: string) => void
  onCancelEditing: () => void
}): JSX.Element {
  const [text, setText] = useState(editing.text)
  return (
    <input
      className="event-input"
      enterKeyHint="done"
      autoFocus
      value={text}
      placeholder="输入事件，回车保存"
      style={{
        left: 0,
        top: 0,
        translate: `${editing.x * UNIT}px ${-editing.y * UNIT}px`,
        width: Math.max(140, autoEventWidth(text) * UNIT)
      }}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
        if (e.key !== 'Enter' && e.key !== 'Escape') return
        e.preventDefault()
        e.currentTarget.dataset.finish = e.key === 'Enter' ? 'save' : 'cancel'
        e.currentTarget.blur()
      }}
      onBlur={(e) => {
        const { finish } = e.currentTarget.dataset
        const touch =
          lastPointerTypeRef.current === 'touch' ||
          window.matchMedia('(pointer: coarse)').matches
        if (finish === 'save' || (touch && finish !== 'cancel')) {
          onCommitEditing(e.currentTarget.value)
        } else {
          onCancelEditing()
        }
      }}
    />
  )
})

interface QuadrantCanvasStageProps {
  eventLayerRef: RefObject<HTMLDivElement>
  view: ViewState
  groups: EventGroup[]
  boardCards: BoardCard[]
  expandedHeaders: ExpandedHeader[]
  vacantAnchors: EventGroup[]
  selectedGroup: EventGroup | undefined
  selectedCard: BoardCard | undefined
  anchorCard: QuadrantEvent | undefined
  selectedId: string | null
  armedId: string | null
  editing: EditingState | null
  dragPreview: PreviewState | null
  anchorDragPreview: AnchorPreviewState | null
  groupDropTarget: GroupDropTarget | null
  armedDropEvent: BoardCard | undefined
  armedDropGroup: EventGroup | undefined
  overviewMarkers: boolean
  photosOpen: Set<string>
  dragRef: MutableRefObject<DragState | null>
  lastPointerTypeRef: MutableRefObject<string>
  lastGroupLongPressRef: MutableRefObject<number>
  lastDragEndRef: MutableRefObject<number>
  overdue: (event: QuadrantEvent) => boolean
  groupMembers: (groupId: string) => QuadrantEvent[]
  onToggleCanvasGroup: (quadrant: Quadrant, groupId: string) => void
  onOpenGroup: (groupId: string, trigger?: HTMLElement | null) => void
  onSetMenu: (menu: ContextMenuState) => void
  onSetSelectedId: (id: string | null) => void
  onSetDetailId: (id: string) => void
  onSetViewer: (viewer: { eventId: string; index: number; origin: FullscreenOrigin }) => void
  onRemoveEventPhoto: (eventId: string, id: string) => void
  onEventContextMenu: (e: React.MouseEvent, event: QuadrantEvent) => void
  onSetEditing: (editing: EditingState | null) => void
  onCommitEditing: (value: string) => void
  onLocateEvent: (event: QuadrantEvent) => void
  onLocateAnchor: (group: EventGroup) => void
}

export default memo(function QuadrantCanvasStage({
  eventLayerRef,
  view,
  boardCards,
  expandedHeaders,
  vacantAnchors,
  selectedGroup,
  selectedCard,
  anchorCard,
  selectedId,
  armedId,
  editing,
  dragPreview,
  anchorDragPreview,
  groupDropTarget,
  armedDropEvent,
  armedDropGroup,
  overviewMarkers,
  photosOpen,
  dragRef,
  lastPointerTypeRef,
  lastGroupLongPressRef,
  lastDragEndRef,
  overdue,
  groupMembers,
  onToggleCanvasGroup,
  onOpenGroup,
  onSetMenu,
  onSetSelectedId,
  onSetDetailId,
  onSetViewer,
  onRemoveEventPhoto,
  onEventContextMenu,
  onSetEditing,
  onCommitEditing,
  onLocateEvent,
  onLocateAnchor
}: QuadrantCanvasStageProps): JSX.Element {
  return (
    <>
      <div
        ref={eventLayerRef}
        className="event-layer"
        style={{ transform: `translate3d(${view.panX}px, ${view.panY}px, 0) scale(${view.zoom})` }}
      >
        {selectedGroup && (
          <svg className="quadrant-group-connectors" aria-hidden="true">
            {boardCards
              .filter(
                ({ event }) =>
                  event.groupId === selectedGroup.id &&
                  event.quadrant !== selectedGroup.anchorQuadrant
              )
              .map(({ display }) => {
                const path = connectorPath(
                  display,
                  anchorCard ?? { x: selectedGroup.anchorX, y: selectedGroup.anchorY, width: 8 }
                )
                return path && <path key={display.id} d={path} />
              })}
          </svg>
        )}
        {expandedHeaders.map((header) => (
          <Fragment key={header.key}>
            <div
              aria-hidden="true"
              className={`quadrant-group-expanded-frame q${header.quadrant}`}
              style={{
                left: 0,
                top: 0,
                translate: `${header.x * UNIT - 6}px ${-header.y * UNIT - 6}px`,
                width: header.width * UNIT + 12,
                height: (header.memberCount + 1) * EXPANDED_GROUP_ROW_STEP * UNIT + 8
              }}
            />
            <div
              role="button"
              tabIndex={overviewMarkers ? -1 : 0}
              data-group-id={header.group.id}
              className={`quadrant-group-expanded-header q${header.quadrant}`}
              style={{
                left: 0,
                top: 0,
                translate: `${header.x * UNIT}px ${-header.y * UNIT}px`,
                width: header.width * UNIT
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onToggleCanvasGroup(header.quadrant, header.group.id)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onSetMenu({ x: e.clientX, y: e.clientY, groupId: header.group.id })
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                onToggleCanvasGroup(header.quadrant, header.group.id)
              }}
            >
              <ChevronDown size={14} aria-hidden="true" />
              <span className="quadrant-group-expanded-title">
                {header.isRemote ? `${directionToAnchor(header, header.group)} ` : ''}
                {header.group.name} · {header.local}/{header.total}
              </span>
              <button
                type="button"
                className="event-group-info-btn"
                tabIndex={overviewMarkers ? -1 : 0}
                aria-label={`组详细信息「${header.group.name}」`}
                title="组详细信息"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenGroup(header.group.id, e.currentTarget)
                }}
              >
                <Info size={13} aria-hidden="true" />
              </button>
            </div>
          </Fragment>
        ))}
        {boardCards.map(({ event, display, group, total, local, expandedMember }) => {
          if (editing?.id === event.id) return null
          const preview = dragPreview?.id === event.id ? dragPreview : null
          const shown = preview
            ? { ...display, x: preview.floatingX, y: preview.floatingY, quadrant: preview.quadrant }
            : display
          const isRemote = group && event.quadrant !== group.anchorQuadrant
          return (
            <Fragment key={event.id}>
              {preview && (
                <div
                  aria-hidden="true"
                  className={`quadrant-drop-ghost q${preview.quadrant}`}
                  style={{
                    left: 0,
                    top: 0,
                    translate: `${preview.x * UNIT}px ${-preview.y * UNIT}px`,
                    width: preview.widthPx ?? autoEventWidth(display.text, Boolean(display.categoryId)) * UNIT,
                    ...(preview.heightPx ? { height: preview.heightPx } : {})
                  }}
                />
              )}
              <EventCard
                event={shown}
                overdue={overdue(event)}
                selected={selectedId === event.id}
                armed={armedId === event.id}
                dragging={!!preview}
                photosOpen={photosOpen.has(event.id)}
                groupCount={total}
                stacked={local > 1 && !expandedMember}
                expandedMember={expandedMember}
                overview={overviewMarkers}
                tutorialId={
                  event.id === TUTORIAL_EVENT_HW_ID
                    ? 'tutorial-card-hw'
                    : event.id === TUTORIAL_EVENT_CET1_ID
                      ? 'tutorial-card-cet1'
                      : event.id === TUTORIAL_EVENT_CET2_ID
                        ? 'tutorial-card-cet2'
                        : undefined
                }
                groupLabel={
                  group &&
                  (isRemote
                    ? `${directionToAnchor(display, group)} ${group.name}`
                    : `${group.name} · ${local}/${total}`)
                }
                groupActionLabel={isRemote ? `组详细信息「${group.name}」` : undefined}
                groupDropTarget={
                  groupDropTarget?.kind === 'event' && groupDropTarget.id === event.id
                }
                onOpenGroup={(trigger) => {
                  if (!group) return
                  onOpenGroup(group.id, trigger)
                }}
                onToggleGroupExpand={
                  group ? () => onToggleCanvasGroup(event.quadrant, group.id) : undefined
                }
                onGroupContextMenu={(e, groupId) =>
                  onSetMenu({ x: e.clientX, y: e.clientY, groupId })
                }
                onActivate={(trigger) => {
                  if (group && !expandedMember) onToggleCanvasGroup(event.quadrant, group.id)
                  else onSetDetailId(event.id)
                  void trigger
                }}
                onSelect={() => onSetSelectedId(event.id)}
                onOpenPhoto={(index, trigger) =>
                  onSetViewer({
                    eventId: event.id,
                    index,
                    origin: fullscreenOrigin(trigger)
                  })
                }
                onDeletePhoto={(index) => {
                  const id = event.photos?.[index]
                  if (id) onRemoveEventPhoto(event.id, id)
                }}
                onContextMenu={onEventContextMenu}
              />
            </Fragment>
          )
        })}
        {vacantAnchors.map((group) => {
          const preview = anchorDragPreview?.groupId === group.id ? anchorDragPreview : null
          const isTarget = groupDropTarget?.kind === 'group' && groupDropTarget.id === group.id
          const isArmed = armedId === `group:${group.id}`
          return (
            <Fragment key={group.id}>
              {preview && (
                <div
                  aria-hidden="true"
                  className={`quadrant-drop-ghost q${preview.quadrant}`}
                  style={{ left: 0, top: 0, translate: `${preview.x * UNIT}px ${-preview.y * UNIT}px`, width: 8 * UNIT }}
                />
              )}
              <div
                role="button"
                data-group-id={group.id}
                data-group-anchor-id={group.id}
                className={`quadrant-group-anchor q${preview ? preview.quadrant : group.anchorQuadrant}${isArmed ? ' armed' : ''}${preview ? ' dragging' : ''}${isTarget ? ' group-drop-target' : ''}`}
                tabIndex={overviewMarkers ? -1 : 0}
                style={{
                  left: 0,
                  top: 0,
                  translate: `${(preview ? preview.floatingX : group.anchorX) * UNIT}px ${-(preview ? preview.floatingY : group.anchorY) * UNIT}px`
                }}
                onFocus={() => onSetSelectedId(groupMembers(group.id)[0]?.id ?? null)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  onSetMenu({ x: e.clientX, y: e.clientY, groupId: group.id })
                }}
                onClick={(e) => {
                  if (lastPointerTypeRef.current !== 'mouse') return
                  if (
                    lastGroupLongPressRef.current &&
                    performance.now() - lastGroupLongPressRef.current < 400
                  ) {
                    return
                  }
                  if (lastDragEndRef.current && performance.now() - lastDragEndRef.current < 250) {
                    return
                  }
                  onOpenGroup(group.id, e.currentTarget)
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' && e.key !== ' ') return
                  e.preventDefault()
                  onOpenGroup(group.id, e.currentTarget)
                }}
              >
                <Folder size={13} aria-hidden="true" />
                <span>{group.name}</span>
              </div>
            </Fragment>
          )
        })}
        {editing && (
          <InlineEventInput
            key={`${editing.mode}:${editing.id ?? 'new'}:${editing.x}:${editing.y}`}
            editing={editing}
            lastPointerTypeRef={lastPointerTypeRef}
            onCommitEditing={onCommitEditing}
            onCancelEditing={() => onSetEditing(null)}
          />
        )}
      </div>
      {(armedDropEvent || armedDropGroup) && (
        <output className="quadrant-drop-instruction">
          {armedDropGroup
            ? armedDropGroup.anchorQuadrant !== dragRef.current?.card.event.quadrant
              ? '松手后确认归属'
              : '松手加入卡组'
            : armedDropEvent!.event.quadrant !== dragRef.current?.card.event.quadrant
              ? '松手后确认归属'
              : armedDropEvent!.group
                ? '松手加入卡组'
                : '松手叠成卡组'}
        </output>
      )}
      {overviewMarkers && (
        <>
          {boardCards.map(({ display, event }) => (
            <button
              key={event.id}
              type="button"
              className={`quadrant-overview-marker q${event.quadrant}${event.id === selectedId ? ' selected' : ''}`}
              style={{
                left: 0,
                top: 0,
                translate: `${worldToScreenX(display.x + display.width / 2, view)}px ${worldToScreenY(display.y - EVENT_HEIGHT_UNITS / 2, view)}px`
              }}
              title={event.text}
              aria-label={`定位「${event.text}」`}
              onFocus={() => onSetSelectedId(event.id)}
              onClick={() => onLocateEvent(event)}
            />
          ))}
          {vacantAnchors.map((group) => (
            <button
              key={group.id}
              type="button"
              className={`quadrant-overview-marker group-anchor q${group.anchorQuadrant}`}
              style={{
                left: 0,
                top: 0,
                translate: `${worldToScreenX(group.anchorX + 4, view)}px ${worldToScreenY(group.anchorY - EVENT_HEIGHT_UNITS / 2, view)}px`
              }}
              aria-label={`定位主卡组「${group.name}」`}
              title={group.name}
              onClick={() => onLocateAnchor(group)}
            />
          ))}
          {selectedCard && (
            <output className="quadrant-overview-title">
              {selectedCard.group?.name ?? selectedCard.event.text}
            </output>
          )}
        </>
      )}
    </>
  )
})
