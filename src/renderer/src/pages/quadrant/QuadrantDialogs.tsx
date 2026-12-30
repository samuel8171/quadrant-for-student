import { useEffect, useState, type MutableRefObject } from 'react'
import { AnimatePresence } from 'motion/react'
import type { EventGroup, Quadrant, QuadrantEvent } from '../../../../shared/types'
import type { Commitment } from '../../../../shared/commitments'
import CategoryPicker from '../../components/CategoryPicker'
import ConfirmDialog from '../../components/ConfirmDialog'
import ContextMenu, { type ContextMenuState } from '../../components/ContextMenu'
import EventDetailDialog from '../../components/EventDetailDialog'
import ImageViewer from '../../components/ImageViewer'
import QuadrantGroupDialog, {
  QuadrantChoices,
  QuadrantDialog
} from '../../components/QuadrantGroupDialog'
import type { FullscreenOrigin } from '../../components/glass/FullscreenMorph'
import { QUADRANT_META, quadrantOfWorldPoint, type ViewState } from '../../lib/quadrantMath'
import { CommitmentBindingDialog, CommitmentCompletionDialog } from '../CommitmentsPage'
import {
  nextGroupName,
  worldCamera,
  type GroupDrop,
  type ViewportSize
} from './quadrantGeometry'

interface QuadrantDialogsProps {
  menu: ContextMenuState | null
  canAddPhoto: boolean
  canComplete: boolean
  moneyEnabled: boolean
  menuCommitment: Commitment | undefined
  groups: EventGroup[]
  events: QuadrantEvent[]
  view: ViewState
  viewRef: MutableRefObject<ViewState>
  sizeRef: MutableRefObject<ViewportSize>
  today: string
  detailEvent: QuadrantEvent | undefined
  photoBusy: boolean
  photoFailedId: string | null
  recoveryMode: boolean
  canBindDetail: boolean
  bindingId: string | null
  completing: Commitment | null
  createDraft: { quadrant: Quadrant; x: number; y: number; fromToolbar?: boolean } | null
  openedGroup: EventGroup | undefined
  openedMembers: QuadrantEvent[]
  crossGroup: GroupDrop | null
  pendingEvent: QuadrantEvent | undefined
  pendingTarget: QuadrantEvent | undefined
  pendingGroup: EventGroup | undefined
  renamingGroupId: string | null
  deleteGroupPendingId: string | null
  deletePendingId: string | null
  deleteCommitment: Commitment | undefined
  canCancelOnDelete: boolean
  viewer: { eventId: string; index: number; origin: FullscreenOrigin } | null
  viewerEvent: QuadrantEvent | undefined
  groupMembers: (groupId: string) => QuadrantEvent[]
  onSetMenu: (updater: (current: ContextMenuState | null) => ContextMenuState | null) => void
  onSetCompleting: (commitment: Commitment | null) => void
  onSetBillingId: (id: string | null) => void
  onDuplicateEvent: (id: string, view: ViewState) => string | null
  onSetSelectedId: (id: string | null) => void
  onStartAddPhoto: (id: string) => void
  onSetDeletePendingId: (id: string | null) => void
  onSetDetailId: (id: string | null) => void
  onCreateEmptyEventGroup: (fields: Omit<EventGroup, 'id'>) => string
  onOpenGroup: (groupId: string) => void
  onSetRenamingGroupId: (id: string | null) => void
  onSetDeleteGroupPendingId: (id: string | null) => void
  onUpdateEvent: (id: string, patch: Partial<QuadrantEvent>, view: ViewState) => void
  onRemoveEventPhoto: (eventId: string, id: string) => void
  onSetBindingId: (id: string | null) => void
  onCloseCreate: () => void
  onSaveCreate: (text: string, quadrant: Quadrant, categoryId?: string) => void
  onCloseGroupDialog: () => void
  onRenameEventGroup: (id: string, name: string) => void
  onMoveEventGroupById: (id: string, quadrant: Quadrant) => void
  onMoveEventToQuadrant: (id: string, quadrant: Quadrant) => void
  onSetGroupDialogId: (id: string | null) => void
  onLocateEvent: (event: QuadrantEvent) => void
  onAssignEventToGroup: (id: string, groupId: string | undefined) => void
  onAddToOpenedGroup: (id: string) => void
  onDeleteEventGroup: (id: string) => void
  onCloseCrossGroup: () => void
  onFinishCrossGroup: (moveToGroupQuadrant: boolean) => void
  onRemovePendingCard: (cancelBinding?: boolean) => void
  onSetViewer: (viewer: { eventId: string; index: number; origin: FullscreenOrigin } | null) => void
}

export default function QuadrantDialogs({
  menu,
  canAddPhoto,
  canComplete,
  menuCommitment,
  groups,
  events,
  view,
  viewRef,
  sizeRef,
  today,
  detailEvent,
  photoBusy,
  photoFailedId,
  recoveryMode,
  canBindDetail,
  bindingId,
  completing,
  createDraft,
  openedGroup,
  openedMembers,
  crossGroup,
  pendingEvent,
  pendingTarget,
  pendingGroup,
  renamingGroupId,
  deleteGroupPendingId,
  deletePendingId,
  deleteCommitment,
  canCancelOnDelete,
  viewer,
  viewerEvent,
  groupMembers,
  onSetMenu,
  onSetCompleting,
  onSetBillingId,
  onDuplicateEvent,
  onSetSelectedId,
  onStartAddPhoto,
  onSetDeletePendingId,
  onSetDetailId,
  onCreateEmptyEventGroup,
  onOpenGroup,
  onSetRenamingGroupId,
  onSetDeleteGroupPendingId,
  onUpdateEvent,
  onRemoveEventPhoto,
  onSetBindingId,
  onCloseCreate,
  onSaveCreate,
  onCloseGroupDialog,
  onRenameEventGroup,
  onMoveEventGroupById,
  onMoveEventToQuadrant,
  onSetGroupDialogId,
  onLocateEvent,
  onAssignEventToGroup,
  onAddToOpenedGroup,
  onDeleteEventGroup,
  onCloseCrossGroup,
  onFinishCrossGroup,
  onRemovePendingCard,
  onSetViewer
}: QuadrantDialogsProps): JSX.Element {
  const [createCategoryId, setCreateCategoryId] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (!createDraft) setCreateCategoryId(undefined)
  }, [createDraft])

  return (
    <>
      <ContextMenu
        menu={menu}
        canAddPhoto={canAddPhoto}
        canComplete={canComplete}
        onAction={(action) => {
          if (!menu) return
          if (action === 'complete' && menu.eventId) {
            if (menuCommitment) onSetCompleting(menuCommitment)
            else onSetBillingId(menu.eventId)
          }
          if (action === 'duplicate' && menu.eventId) {
            const newId = onDuplicateEvent(menu.eventId, viewRef.current)
            if (newId) onSetSelectedId(newId)
          }
          if (action === 'photo' && menu.eventId) onStartAddPhoto(menu.eventId)
          if (action === 'delete' && menu.eventId) {
            onSetDeletePendingId(menu.eventId)
          }
          if (action === 'detail' && menu.eventId) onSetDetailId(menu.eventId)
          if (action === 'add-group') {
            const fallback = worldCamera(viewRef.current, sizeRef.current)
            const wx = menu.worldX ?? fallback.x
            const wy = menu.worldY ?? fallback.y
            onCreateEmptyEventGroup({
              name: nextGroupName(groups),
              anchorQuadrant: quadrantOfWorldPoint(wx, wy),
              anchorX: wx,
              anchorY: wy
            })
          }
          if (action === 'detail-group' && menu.groupId) {
            onOpenGroup(menu.groupId)
          }
          if (action === 'rename-group' && menu.groupId) {
            onSetRenamingGroupId(menu.groupId)
          }
          if (action === 'delete-group' && menu.groupId) {
            onSetDeleteGroupPendingId(menu.groupId)
          }
        }}
        onClose={() => onSetMenu((current) => (current === menu ? null : current))}
      />
      <AnimatePresence>
        {detailEvent && (
          <EventDetailDialog
            key={detailEvent.id}
            event={detailEvent}
            onSave={(patch) => onUpdateEvent(detailEvent.id, patch, view)}
            onClose={() => onSetDetailId(null)}
            onAddPhotos={() => onStartAddPhoto(detailEvent.id)}
            onDeletePhoto={(id) => onRemoveEventPhoto(detailEvent.id, id)}
            photoBusy={photoBusy}
            photoFailed={photoFailedId === detailEvent.id}
            onPlan={!recoveryMode && canBindDetail ? () => onSetBindingId(detailEvent.id) : undefined}
          />
        )}
        {bindingId && (
          <CommitmentBindingDialog
            key="commitment-binding"
            initialCardId={bindingId}
            selectedDate={today}
            onSaved={() => onSetDetailId(null)}
            onClose={() => onSetBindingId(null)}
          />
        )}
        {completing && (
          <CommitmentCompletionDialog
            key="commitment-completion"
            commitment={completing}
            source="quadrant"
            onClose={() => onSetCompleting(null)}
          />
        )}
        {createDraft && (
          <QuadrantDialog key="create-event" title="添加事件" width={380} onClose={onCloseCreate}>
            <form
              className="quadrant-create-form"
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                const text = String(form.get('title') ?? '').trim()
                if (!text) return
                onSaveCreate(text, Number(form.get('quadrant')) as Quadrant, createCategoryId)
                onCloseCreate()
              }}
            >
              <label className="modal-field">
                名称
                <input name="title" enterKeyHint="done" required />
              </label>
              <label className="modal-field">
                所属象限
                <select name="quadrant" defaultValue={createDraft.quadrant}>
                  <QuadrantChoices />
                </select>
              </label>
              <div className="modal-field">
                分类
                <CategoryPicker
                  value={createCategoryId}
                  allowNone
                  onChange={(cat) => setCreateCategoryId(cat?.id)}
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="modal-btn" onClick={onCloseCreate}>
                  取消
                </button>
                <button type="submit" className="modal-btn primary">
                  添加
                </button>
              </div>
            </form>
          </QuadrantDialog>
        )}
        {openedGroup && !crossGroup && !detailEvent && (
          <QuadrantGroupDialog
            key={openedGroup.id}
            group={openedGroup}
            members={openedMembers}
            candidates={events.filter((event) => event.groupId !== openedGroup.id)}
            onClose={onCloseGroupDialog}
            onRename={(name) => onRenameEventGroup(openedGroup.id, name)}
            onMoveGroup={(quadrant) => onMoveEventGroupById(openedGroup.id, quadrant)}
            onMoveMember={(event, quadrant) => onMoveEventToQuadrant(event.id, quadrant)}
            onLocate={(event) => {
              onSetGroupDialogId(null)
              onLocateEvent(event)
            }}
            onEdit={(event) => onSetDetailId(event.id)}
            onRemove={(id) => {
              onAssignEventToGroup(id, undefined)
            }}
            onAdd={onAddToOpenedGroup}
            onDeleteGroup={() => {
              onSetGroupDialogId(null)
              onSetDeleteGroupPendingId(openedGroup.id)
            }}
          />
        )}
        {renamingGroupId &&
          (() => {
            const targetGroup = groups.find((group) => group.id === renamingGroupId)
            if (!targetGroup) return null
            return (
              <QuadrantDialog
                key={`rename-group-${targetGroup.id}`}
                title="修改组名称"
                width={360}
                onClose={() => onSetRenamingGroupId(null)}
              >
                <form
                  className="quadrant-create-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const form = new FormData(e.currentTarget)
                    const nextName = String(form.get('name') ?? '').trim()
                    if (nextName) onRenameEventGroup(targetGroup.id, nextName)
                    onSetRenamingGroupId(null)
                  }}
                >
                  <label className="modal-field">
                    组名称
                    <input
                      name="name"
                      defaultValue={targetGroup.name}
                      autoFocus
                      enterKeyHint="done"
                      required
                    />
                  </label>
                  <div className="modal-actions">
                    <button
                      type="button"
                      className="modal-btn"
                      onClick={() => onSetRenamingGroupId(null)}
                    >
                      取消
                    </button>
                    <button type="submit" className="modal-btn primary">
                      保存
                    </button>
                  </div>
                </form>
              </QuadrantDialog>
            )
          })()}
        {deleteGroupPendingId &&
          (() => {
            const targetGroup = groups.find((group) => group.id === deleteGroupPendingId)
            if (!targetGroup) return null
            const memberCount = groupMembers(targetGroup.id).length
            return (
              <ConfirmDialog
                key={`delete-group-${targetGroup.id}`}
                message={`确定删除卡组「${targetGroup.name}」？`}
                detail={
                  memberCount > 0 ? `组内 ${memberCount} 个事件会保留在画布上。` : undefined
                }
                onConfirm={() => onDeleteEventGroup(targetGroup.id)}
                onCancel={() => onSetDeleteGroupPendingId(null)}
              />
            )
          })()}
        {crossGroup && pendingEvent && (pendingGroup || pendingTarget) && (
          <QuadrantDialog
            key="join-group"
            title="加入卡组？"
            width={480}
            onClose={onCloseCrossGroup}
          >
            <p className="quadrant-cross-description">
              加入「{pendingGroup?.name ?? pendingTarget?.text}」时，要把「{pendingEvent.text}」
              从「{QUADRANT_META[crossGroup.sourceQuadrant].label}」移到「
              {QUADRANT_META[crossGroup.targetQuadrant].label}」吗？
            </p>
            <div className="quadrant-cross-actions">
              <button
                className="modal-btn"
                type="button"
                onClick={() => onFinishCrossGroup(false)}
              >
                保留原象限并加入
              </button>
              <button
                className="modal-btn primary"
                type="button"
                onClick={() => onFinishCrossGroup(true)}
              >
                移到目标象限并加入
              </button>
              <button className="modal-btn" type="button" onClick={onCloseCrossGroup}>
                取消
              </button>
            </div>
          </QuadrantDialog>
        )}
        {deletePendingId && canCancelOnDelete && deleteCommitment && (
          <QuadrantDialog
            key="delete-commitment-card"
            title="删除已绑定事项的原卡"
            width={380}
            onClose={() => onSetDeletePendingId(null)}
          >
            <p>「{deleteCommitment.title}」仍在期限内。请选择保留还是取消绑定。</p>
            <div className="quadrant-cross-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={() => {
                  onRemovePendingCard()
                  onSetDeletePendingId(null)
                }}
              >
                只删除原卡
              </button>
              <button
                type="button"
                className="modal-btn primary"
                onClick={() => {
                  onRemovePendingCard(true)
                  onSetDeletePendingId(null)
                }}
              >
                删除原卡并取消绑定
              </button>
            </div>
          </QuadrantDialog>
        )}
        {deletePendingId && !canCancelOnDelete && (
          <ConfirmDialog
            key="delete-event"
            message={`确定删除事件「${events.find((event) => event.id === deletePendingId)?.text ?? '已选事件'}」？`}
            detail={deleteCommitment ? '这条绑定将保留在待排事项中。' : undefined}
            onConfirm={() => onRemovePendingCard()}
            onCancel={() => onSetDeletePendingId(null)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {viewer && viewerEvent && (viewerEvent.photos?.length ?? 0) > 0 && (
          <ImageViewer
            key={viewer.eventId}
            photoIds={viewerEvent.photos ?? []}
            initialIndex={viewer.index}
            origin={viewer.origin}
            caption={viewerEvent.text}
            onClose={() => {
              onSetViewer(null)
              viewer.origin.trigger.focus({ preventScroll: true })
            }}
          />
        )}
      </AnimatePresence>
    </>
  )
}
