import { CheckCircle2, Pin, Star, Trash2, X } from 'lucide-react'

export interface NotesBatchBarProps {
  count: number
  totalCount: number
  allSelectedDone: boolean
  allSelectedPinned: boolean
  allSelectedStarred: boolean
  onSelectAll: () => void
  onToggleDone: () => void
  onTogglePin: () => void
  onToggleStar: () => void
  onDelete: () => void
  onClear: () => void
}

export default function NotesBatchBar({
  count,
  totalCount,
  allSelectedDone,
  allSelectedPinned,
  allSelectedStarred,
  onSelectAll,
  onToggleDone,
  onTogglePin,
  onToggleStar,
  onDelete,
  onClear
}: NotesBatchBarProps): JSX.Element {
  const empty = count === 0
  return (
    <div className="notes-batch-bar" role="toolbar" aria-label="批量操作随记">
      <div className="notes-batch-info">
        <span className="notes-batch-count">已选 {count} 条</span>
        {totalCount > 0 && count < totalCount && (
          <button type="button" className="notes-batch-link" onClick={onSelectAll}>
            全选 ({totalCount})
          </button>
        )}
      </div>

      <div className="notes-batch-actions">
        <button
          type="button"
          className="notes-batch-btn"
          disabled={empty}
          title={allSelectedDone ? '标为未完成' : '标为已完成'}
          aria-label={allSelectedDone ? '批量标为未完成' : '批量标为已完成'}
          onClick={onToggleDone}
        >
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>{allSelectedDone ? '恢复未完成' : '完成'}</span>
        </button>

        <button
          type="button"
          className="notes-batch-btn"
          disabled={empty}
          title={allSelectedPinned ? '取消置顶' : '批量置顶'}
          aria-label={allSelectedPinned ? '批量取消置顶' : '批量置顶'}
          onClick={onTogglePin}
        >
          <Pin size={15} aria-hidden="true" />
          <span>{allSelectedPinned ? '取消置顶' : '置顶'}</span>
        </button>

        <button
          type="button"
          className="notes-batch-btn"
          disabled={empty}
          title={allSelectedStarred ? '取消星标' : '批量星标'}
          aria-label={allSelectedStarred ? '批量取消星标' : '批量星标'}
          onClick={onToggleStar}
        >
          <Star size={15} aria-hidden="true" />
          <span>{allSelectedStarred ? '取消星标' : '星标'}</span>
        </button>

        <button
          type="button"
          className="notes-batch-btn is-danger"
          disabled={empty}
          title="批量删除"
          aria-label="批量删除所选随记"
          onClick={onDelete}
        >
          <Trash2 size={15} aria-hidden="true" />
          <span>删除</span>
        </button>

        <button
          type="button"
          className="notes-batch-close"
          title="退出多选"
          aria-label="退出多选"
          onClick={onClear}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
