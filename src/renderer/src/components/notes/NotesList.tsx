import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAutoAnimate } from '@formkit/auto-animate/react'
import { AnimatePresence, motion } from 'motion/react'
import { Bell, Calendar, Check, Clock, ListChecks, Pencil, Pin, Repeat, Search, Trash2, X } from 'lucide-react'
import { contrastInkForHex, resolveCategories } from '../../../../shared/categories'
import { isNoteSnoozed, sortNotes, type NoteItem } from '../../../../shared/notes'
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport'
import { GLASS_MODAL_SPRING, MOTION_EASE, MOTION_MS } from '../../lib/motion'
import { useEffectiveMotionMode } from '../../lib/motionSettings'
import { TUTORIAL_NOTE_ID } from '../../lib/tutorialFixtures'
import { useAppStore } from '../../state/appStore'
import CategoryIcon from '../CategoryIcon'
import ConfirmDialog from '../ConfirmDialog'
import { BottomSheet10 } from '../dawn/BottomSheet10'
import { ElasticTabs, type ElasticTabItem } from '../dawn/ElasticTabs'
import { PinToTop } from '../dawn/PinToTop'
import { formatTimeMin } from '../dawn/plainWordsDateParser'
import { SnoozePicker } from '../dawn/SnoozePicker'
import { StarSpark } from '../dawn/StarSpark'
import { SwipeActions } from '../dawn/SwipeActions'
import GlassModal from '../glass/GlassModal'
import NotesBatchBar from './NotesBatchBar'

/** Shared with GoalsPage & PresetPanel: smooth add/delete/reorder list glide via @formkit/auto-animate. */
const LIST_MOTION = { duration: MOTION_MS, easing: MOTION_EASE } as const

export type NotesFilter = 'all' | 'active' | 'starred' | 'pinned' | 'done' | 'repeating'

export function filterNotes(
  notes: readonly NoteItem[] | undefined,
  filter: NotesFilter,
  query: string
): NoteItem[] {
  if (!notes || notes.length === 0) return []
  const q = query.trim().toLowerCase()
  const filtered = notes.filter((note) => {
    if (filter === 'active' && note.done) return false
    if (filter === 'done' && !note.done) return false
    if (filter === 'starred' && !note.starred) return false
    if (filter === 'pinned' && !note.pinned) return false
    if (filter === 'repeating' && !note.repeatRule) return false
    if (q) {
      const hay = `${note.title}\n${note.body}\n${note.dueDate ?? ''}\n${note.repeatRule?.label ?? ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
  return sortNotes(filtered)
}

function formatSnoozeShort(iso: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export interface NotesListProps {
  onEditNote: (note: NoteItem) => void
}

const FILTER_OPTIONS: readonly { id: NotesFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'active', label: '进行中' },
  { id: 'pinned', label: '置顶' },
  { id: 'starred', label: '星标' },
  { id: 'repeating', label: '重复' },
  { id: 'done', label: '已完成' }
]

type PendingNoteDelete =
  | { kind: 'single'; note: NoteItem }
  | { kind: 'batch'; ids: string[] }

export default function NotesList({ onEditNote }: NotesListProps): JSX.Element {
  const rawNotes = useAppStore((s) => s.data.notes)
  const storedCategories = useAppStore((s) => s.data.categories)
  const toggleNoteDone = useAppStore((s) => s.toggleNoteDone)
  const toggleNotePin = useAppStore((s) => s.toggleNotePin)
  const toggleNoteStar = useAppStore((s) => s.toggleNoteStar)
  const deleteNote = useAppStore((s) => s.deleteNote)
  const deleteNotesBatch = useAppStore((s) => s.deleteNotesBatch)
  const batchUpdateNotes = useAppStore((s) => s.batchUpdateNotes)
  const snoozeNote = useAppStore((s) => s.snoozeNote)

  const [filter, setFilter] = useState<NotesFilter>('all')
  const [query, setQuery] = useState('')
  const [multiSelectMode, setMultiSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [snoozeTargetId, setSnoozeTargetId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<PendingNoteDelete | null>(null)
  const isMobile = useIsMobileViewport()
  const motionMode = useEffectiveMotionMode()

  const categoriesMap = useMemo(() => {
    const resolved = resolveCategories(storedCategories)
    return new Map(resolved.map((c) => [c.id, c]))
  }, [storedCategories])

  const counts = useMemo(() => {
    const list = rawNotes ?? []
    return {
      all: list.length,
      active: list.filter((n) => !n.done).length,
      pinned: list.filter((n) => n.pinned).length,
      starred: list.filter((n) => n.starred).length,
      repeating: list.filter((n) => Boolean(n.repeatRule)).length,
      done: list.filter((n) => n.done).length
    }
  }, [rawNotes])

  const filterTabItems = useMemo<ElasticTabItem<NotesFilter>[]>(
    () =>
      FILTER_OPTIONS.map((opt) => ({
        value: opt.id,
        label: (
          <span className="notes-filter-tab-label">
            <span>{opt.label}</span>
            {counts[opt.id] > 0 && <span className="notes-filter-count">{counts[opt.id]}</span>}
          </span>
        )
      })),
    [counts]
  )

  const visibleNotes = useMemo(() => filterNotes(rawNotes, filter, query), [rawNotes, filter, query])
  const visibleIds = useMemo(() => visibleNotes.map((n) => n.id), [visibleNotes])

  // Prune stale selection IDs when notes are deleted or filtered out
  useEffect(() => {
    if (selectedIds.size === 0) return
    const alive = new Set(visibleIds)
    let dirty = false
    for (const id of selectedIds) {
      if (!alive.has(id)) {
        dirty = true
        break
      }
    }
    if (dirty) {
      const next = new Set<string>()
      for (const id of selectedIds) {
        if (alive.has(id)) next.add(id)
      }
      setSelectedIds(next)
    }
  }, [visibleIds, selectedIds])

  // Smooth add / remove / pin-reorder list animation matching GoalsPage & PresetPanel
  const [listRef] = useAutoAnimate<HTMLDivElement>(LIST_MOTION)

  const selectedNotes = useMemo(
    () => visibleNotes.filter((n) => selectedIds.has(n.id)),
    [visibleNotes, selectedIds]
  )

  const allSelectedDone = selectedNotes.length > 0 && selectedNotes.every((n) => n.done)
  const allSelectedPinned = selectedNotes.length > 0 && selectedNotes.every((n) => n.pinned)
  const allSelectedStarred = selectedNotes.length > 0 && selectedNotes.every((n) => n.starred)

  const snoozeNoteTarget = useMemo(
    () => (snoozeTargetId ? (rawNotes ?? []).find((n) => n.id === snoozeTargetId) ?? null : null),
    [rawNotes, snoozeTargetId]
  )

  const toggleMultiSelect = (): void => {
    setMultiSelectMode((prev) => {
      if (prev) setSelectedIds(new Set())
      return !prev
    })
  }

  const toggleCardSelection = (id: string): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const clearSelection = (): void => {
    setSelectedIds(new Set())
    setMultiSelectMode(false)
  }

  const requestDeleteSingle = (note: NoteItem): void => {
    if (isMobile) {
      deleteNote(note.id)
    } else {
      setPendingDelete({ kind: 'single', note })
    }
  }

  const requestDeleteBatch = (): void => {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (isMobile) {
      deleteNotesBatch(ids)
      clearSelection()
    } else {
      setPendingDelete({ kind: 'batch', ids })
    }
  }

  const nowMs = Date.now()

  return (
    <section className="notes-list-section" aria-label="随记列表">
      <div className="notes-toolbar">
        <div className="notes-filter-scroll">
          <ElasticTabs
            items={filterTabItems}
            value={filter}
            onChange={setFilter}
            semantics="tab"
            size="sm"
            ariaLabel="筛选随记"
            className="notes-filter-tabs"
          />
        </div>

        <div className="notes-toolbar-right">
          {visibleNotes.length > 0 && (
            <button
              type="button"
              className={`notes-multiselect-btn${multiSelectMode ? ' is-active' : ''}`}
              aria-pressed={multiSelectMode}
              onClick={toggleMultiSelect}
            >
              <ListChecks size={14} aria-hidden="true" />
              <span>{multiSelectMode ? '完成多选' : '多选'}</span>
            </button>
          )}

          <div className="notes-search-wrap">
            <Search size={14} className="notes-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="notes-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索随记…"
              aria-label="搜索随记"
            />
            {query && (
              <button
                type="button"
                className="notes-search-clear"
                aria-label="清除搜索"
                onClick={() => setQuery('')}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {visibleNotes.length === 0 ? (
        <div className="notes-empty">
          <p className="notes-empty-title">
            {(rawNotes?.length ?? 0) === 0 ? '还没有随记' : '当前筛选下没有匹配的随记'}
          </p>
          <p className="notes-empty-sub">
            {(rawNotes?.length ?? 0) === 0
              ? '在上方输入灵感、待办或提醒，支持直接说“明天下午3点”或“每周一三五”。'
              : '试试切换筛选条件或清空搜索关键词。'}
          </p>
        </div>
      ) : (
        <>
          {multiSelectMode && (
            <div className="notes-gesture-hint is-selecting" role="status">
              多选模式已开启：点按任意随记卡片即可选中或取消（已选 {selectedIds.size} 条）
            </div>
          )}

          <div
            ref={listRef}
            className={`notes-cards-list${multiSelectMode ? ' is-multiselect' : ''}`}
            role="list"
            aria-label="随记备忘列表"
          >
            {visibleNotes.map((note) => {
              const cat = note.categoryId ? categoriesMap.get(note.categoryId) : undefined
              const snoozed = isNoteSnoozed(note, nowMs)
              const isSelected = multiSelectMode && selectedIds.has(note.id)

              return (
                <div
                  key={note.id}
                  className="notes-flip-item"
                  data-tutorial-id={note.id === TUTORIAL_NOTE_ID ? 'tutorial-note-card' : undefined}
                  role="listitem"
                >
                  <SwipeActions
                    disabled={multiSelectMode || !isMobile}
                    leftActions={
                      isMobile
                        ? [
                            {
                              id: 'pin',
                              label: note.pinned ? '取消置顶' : '置顶',
                              icon: <Pin size={15} />,
                              tone: 'accent',
                              onAction: () => toggleNotePin(note.id)
                            }
                          ]
                        : []
                    }
                    rightActions={
                      isMobile
                        ? [
                            {
                              id: 'snooze',
                              label: '推迟',
                              icon: <Bell size={15} />,
                              tone: 'warning',
                              onAction: () => setSnoozeTargetId(note.id)
                            },
                            {
                              id: 'edit',
                              label: '编辑',
                              icon: <Pencil size={15} />,
                              tone: 'accent',
                              onAction: () => onEditNote(note)
                            },
                            {
                              id: 'delete',
                              label: '删除',
                              icon: <Trash2 size={15} />,
                              tone: 'danger',
                              fullSwipe: true,
                              onAction: () => requestDeleteSingle(note)
                            }
                          ]
                        : []
                    }
                  >
                    <article
                      aria-selected={multiSelectMode ? isSelected : undefined}
                      className={`note-card${note.pinned ? ' is-pinned' : ''}${note.done ? ' is-done' : ''}${
                        multiSelectMode ? ' is-selectable' : ''
                      }${isSelected ? ' is-selected' : ''}`}
                      onClick={() => {
                        if (multiSelectMode) {
                          toggleCardSelection(note.id)
                        }
                      }}
                    >
                      <button
                        type="button"
                        className={`note-done-btn${note.done ? ' is-done' : ''}`}
                        data-no-swipe=""
                        aria-pressed={note.done}
                        aria-label={note.done ? '标为未完成' : '标为已完成'}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (multiSelectMode) {
                            toggleCardSelection(note.id)
                          } else {
                            toggleNoteDone(note.id)
                          }
                        }}
                      >
                        {note.done && <Check size={12} strokeWidth={2.5} aria-hidden="true" />}
                      </button>

                      <div
                        className="note-card-main"
                        onClick={(e) => {
                          if (multiSelectMode) return
                          e.stopPropagation()
                          onEditNote(note)
                        }}
                      >
                        <div className="note-card-title-row">
                          <span className="note-card-title">{note.title || '未命名随记'}</span>
                          {cat && (
                            <span
                              className="note-cat-pill"
                              style={{
                                backgroundColor: cat.color,
                                color: contrastInkForHex(cat.color)
                              }}
                            >
                              <CategoryIcon icon={cat.icon} size={11} />
                              <span>{cat.name}</span>
                            </span>
                          )}
                        </div>

                        {note.body && <p className="note-card-body">{note.body}</p>}

                        {(note.dueDate || note.repeatRule || snoozed) && (
                          <div className="note-card-meta">
                            {note.dueDate && (
                              <span className="note-meta-badge">
                                <Calendar size={11} aria-hidden="true" />
                                {note.dueDate}
                                {note.dueTimeMin !== undefined ? ` ${formatTimeMin(note.dueTimeMin)}` : ''}
                              </span>
                            )}
                            {note.repeatRule && (
                              <span className="note-meta-badge is-repeat">
                                <Repeat size={11} aria-hidden="true" />
                                {note.repeatRule.label ?? note.repeatRule.freq}
                              </span>
                            )}
                            {snoozed && note.snoozedUntil && (
                              <span className="note-meta-badge is-snoozed">
                                <Clock size={11} aria-hidden="true" />
                                已推迟至 {formatSnoozeShort(note.snoozedUntil)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {multiSelectMode ? (
                        isSelected && <span className="note-selected-pill">已选</span>
                      ) : isMobile ? (
                        <div className="note-card-actions note-card-actions--mobile" data-no-swipe="">
                          <StarSpark
                            starred={note.starred}
                            onToggle={() => toggleNoteStar(note.id)}
                            size={22}
                          />
                        </div>
                      ) : (
                        <div className="note-card-actions note-card-actions--desktop" data-no-swipe="">
                          <PinToTop
                            pinned={note.pinned}
                            onToggle={() => toggleNotePin(note.id)}
                            size={19}
                          />
                          <StarSpark
                            starred={note.starred}
                            onToggle={() => toggleNoteStar(note.id)}
                            size={20}
                          />
                          <button
                            type="button"
                            className="note-action-icon"
                            title="稍后提醒"
                            aria-label="稍后提醒"
                            onClick={(e) => {
                              e.stopPropagation()
                              setSnoozeTargetId(note.id)
                            }}
                          >
                            <Bell size={18} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="note-action-icon is-danger"
                            title="删除随记"
                            aria-label={`删除随记 ${note.title || '未命名随记'}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              requestDeleteSingle(note)
                            }}
                          >
                            <Trash2 size={18} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </article>
                  </SwipeActions>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* Fixed bottom multi-select bar: appears immediately when multiSelectMode is ON, hides when exited */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {multiSelectMode && (
              <div className="notes-batch-bar-fixed" role="presentation">
                <motion.div
                  key="notes-batch-bar"
                  className="notes-batch-bar-motion"
                  initial={
                    motionMode === 'os-reduced'
                      ? false
                      : motionMode === 'reduced'
                        ? { opacity: 0 }
                        : { opacity: 0, y: 18, scale: 0.96 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    motionMode === 'os-reduced'
                      ? { opacity: 0, transition: { duration: 0 } }
                      : motionMode === 'reduced'
                        ? { opacity: 0, transition: { duration: 0.14, ease: 'easeIn' } }
                        : { opacity: 0, y: 14, scale: 0.97, transition: { duration: 0.16, ease: 'easeIn' } }
                  }
                  transition={
                    motionMode === 'os-reduced'
                      ? { duration: 0 }
                      : motionMode === 'reduced'
                        ? { duration: 0.16, ease: 'easeOut' }
                        : GLASS_MODAL_SPRING
                  }
                >
                  <NotesBatchBar
                    count={selectedIds.size}
                    totalCount={visibleNotes.length}
                    allSelectedDone={allSelectedDone}
                    allSelectedPinned={allSelectedPinned}
                    allSelectedStarred={allSelectedStarred}
                    onSelectAll={() => setSelectedIds(new Set(visibleIds))}
                    onToggleDone={() => {
                      if (selectedIds.size === 0) return
                      batchUpdateNotes(Array.from(selectedIds), { done: !allSelectedDone })
                      clearSelection()
                    }}
                    onTogglePin={() => {
                      if (selectedIds.size === 0) return
                      batchUpdateNotes(Array.from(selectedIds), { pinned: !allSelectedPinned })
                      clearSelection()
                    }}
                    onToggleStar={() => {
                      if (selectedIds.size === 0) return
                      batchUpdateNotes(Array.from(selectedIds), { starred: !allSelectedStarred })
                      clearSelection()
                    }}
                    onDelete={requestDeleteBatch}
                    onClear={clearSelection}
                  />
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Desktop Delete ConfirmDialog (Mobile deletes directly with RewindUndo) */}
      <AnimatePresence>
        {!isMobile && pendingDelete && (
          <ConfirmDialog
            key={pendingDelete.kind === 'single' ? `del-note-${pendingDelete.note.id}` : 'del-notes-batch'}
            message={
              pendingDelete.kind === 'single'
                ? `确定删除随记「${pendingDelete.note.title || '未命名随记'}」？`
                : `确定删除已选的 ${pendingDelete.ids.length} 条随记？`
            }
            onConfirm={() => {
              if (pendingDelete.kind === 'single') {
                deleteNote(pendingDelete.note.id)
              } else {
                deleteNotesBatch(pendingDelete.ids)
                clearSelection()
              }
              setPendingDelete(null)
            }}
            onCancel={() => setPendingDelete(null)}
          />
        )}
      </AnimatePresence>

      {/* SnoozePicker host: BottomSheet10 on mobile, GlassModal zoom-from-trigger on desktop */}
      {isMobile && snoozeNoteTarget && (
        <BottomSheet10
          open={Boolean(snoozeNoteTarget)}
          onClose={() => setSnoozeTargetId(null)}
          initialDetent="half"
          title={`推迟：${snoozeNoteTarget.title || '随记'}`}
        >
          <SnoozePicker
            title={snoozeNoteTarget.title || '未命名随记'}
            onSnooze={(sel) => {
              snoozeNote(snoozeNoteTarget.id, sel.iso, sel.dateKey)
              window.setTimeout(() => setSnoozeTargetId(null), 450)
            }}
          />
        </BottomSheet10>
      )}
      <AnimatePresence>
        {!isMobile && snoozeNoteTarget && (
          <GlassModal
            key={`note-snooze-${snoozeNoteTarget.id}`}
            onMaskClick={() => setSnoozeTargetId(null)}
            className="notes-snooze-modal"
            contentWidth="min(440px, calc(100vw - 2 * var(--modal-edge-x, 24px)))"
            padding="20px"
          >
            <div className="notes-snooze-head">
              <h3>推迟「{snoozeNoteTarget.title || '未命名随记'}」</h3>
              <button
                type="button"
                className="notes-snooze-close"
                aria-label="关闭"
                onClick={() => setSnoozeTargetId(null)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <SnoozePicker
              title={snoozeNoteTarget.title || '未命名随记'}
              onSnooze={(sel) => {
                snoozeNote(snoozeNoteTarget.id, sel.iso, sel.dateKey)
                window.setTimeout(() => setSnoozeTargetId(null), 420)
              }}
            />
          </GlassModal>
        )}
      </AnimatePresence>
    </section>
  )
}
