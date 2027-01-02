import { memo, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { ChevronRight, Info, X } from 'lucide-react'
import type { QuadrantEvent } from '../../../shared/types'
import { MAX_EVENT_PHOTOS } from '../../../shared/types'
import { contrastInkForHex, findCategoryById, resolveCategories } from '../../../shared/categories'
import { UNIT } from '../lib/quadrantMath'
import { usePhotoUrls } from '../hooks/usePhotoUrls'
import { useAppStore } from '../state/appStore'
import CategoryIcon from './CategoryIcon'

/** "确认删除"态的存活时长。 */
const DELETE_CONFIRM_MS = 3000
/** 触屏长按多久露出删除按钮。比画布长按（380ms）略长，减少与拖动/查看的误触。 */
const DELETE_REVEAL_MS = 500

interface Props {
  event: QuadrantEvent
  overdue: boolean
  selected: boolean
  /** 长按已就绪（视觉抬起），抬起手指即打开菜单。 */
  armed: boolean
  /** 正在拖动（预览位置已由父级传入 event）。 */
  dragging: boolean
  /** 缩略图条是否展开（由父级持有，短按切换）。 */
  photosOpen: boolean
  groupCount?: number
  groupDropTarget?: boolean
  groupLabel?: string
  groupActionLabel?: string
  stacked?: boolean
  expandedMember?: boolean
  overview?: boolean
  tutorialId?: string
  onOpenGroup?: (trigger: HTMLButtonElement) => void
  onToggleGroupExpand?: () => void
  onGroupContextMenu?: (e: React.MouseEvent, groupId: string) => void
  onActivate?: (trigger: HTMLDivElement) => void
  onSelect: () => void
  /** 短按缩略图 → 打开大图查看器，参数为该图在本事件照片里的下标。 */
  onOpenPhoto: (index: number, trigger: HTMLButtonElement) => void
  /** 删除单张照片（下标）。 */
  onDeletePhoto: (index: number) => void
  onContextMenu: (e: React.MouseEvent, event: QuadrantEvent) => void
}

function formatDeadline(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * 事件卡片。
 *
 * 这里**不处理画布手势**——轻触/拖动/长按/双击统一由父级的手势内核判定，
 * 卡片只负责渲染与"选中"这一简单交互。唯一的例外是缩略图：它自己是一个
 * 明确的点击目标，点它不等于"点卡片"，因此单独拦截（`stopPropagation`）。
 *
 * 缩略图条只在 `photosOpen` 时渲染：事件块本身只有 1.6 单位高，展开的条会
 * 溢出卡片下沿（`overflow: visible`），这也是"未展开时零成本"的原因。
 */
export default memo(function EventCard({
  event,
  overdue,
  selected,
  armed,
  dragging,
  photosOpen,
  groupCount = 0,
  groupDropTarget = false,
  groupLabel,
  groupActionLabel,
  stacked = false,
  expandedMember = false,
  overview = false,
  tutorialId,
  onOpenGroup,
  onToggleGroupExpand,
  onGroupContextMenu,
  onActivate,
  onSelect,
  onOpenPhoto,
  onDeletePhoto,
  onContextMenu
}: Props): JSX.Element {
  const storedCategories = useAppStore((s) => s.data.categories)
  const category = findCategoryById(resolveCategories(storedCategories), event.categoryId)
  const tipId = useId()
  const catWrapRef = useRef<HTMLSpanElement>(null)
  const [tipHover, setTipHover] = useState(false)
  const [tipFocus, setTipFocus] = useState(false)
  const [tipPinned, setTipPinned] = useState(false)
  const [tipDismissed, setTipDismissed] = useState(false)
  const tipOpen = Boolean(category) && !tipDismissed && (tipHover || tipFocus || tipPinned)

  useEffect(() => {
    if (!tipOpen) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      setTipPinned(false)
      setTipDismissed(true)
    }
    const onPointerDown = (e: PointerEvent): void => {
      if (catWrapRef.current?.contains(e.target as Node)) return
      setTipPinned(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [tipOpen])

  useEffect(() => {
    if (!tipHover && !tipFocus && !tipPinned) setTipDismissed(false)
  }, [tipHover, tipFocus, tipPinned])

  useEffect(() => {
    if (dragging) {
      setTipHover(false)
      setTipPinned(false)
    }
  }, [dragging])

  /**
   * 正在等待"二次确认删除"的照片下标。
   *
   * 删除是不可逆操作（照片是用户自己拍的，删了找不回来），所以做成两步：
   * 第一下把按钮切到"确认删除"的红色态，3 秒内再点一下才真删。
   * 误触一下不会丢照片。
   */
  const [pendingDelete, setPendingDelete] = useState<number | null>(null)
  /**
   * 触屏下"删除按钮是否已露出"。
   *
   * 触屏没有 hover，删除按钮平时 `pointer-events: none` 完全点不到，
   * 否则会和"点缩略图看大图"争抢同一个位置。露出方式是在缩略图条上长按，
   * 与整个画布"长按开菜单"的心智一致。
   */
  const [deleteRevealed, setDeleteRevealed] = useState(false)
  /** 触屏长按露出的定时器（按下开始计时，抬起/取消即撤销）。 */
  const revealTimer = useRef<number | null>(null)
  const photos = event.photos ?? []
  const urls = usePhotoUrls(photosOpen ? photos : [])

  // 确认态有时限：把手指放下不管，3 秒后自动回到普通态，避免"红色的叉"
  // 一直挂着、下一次不小心点到就删了。
  useEffect(() => {
    if (pendingDelete === null) return
    const timer = window.setTimeout(() => setPendingDelete(null), DELETE_CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [pendingDelete])

  // 缩略图条收起时把两类临时态都复位，免得下次展开时残留红色确认态。
  useEffect(() => {
    if (!photosOpen) {
      setPendingDelete(null)
      setDeleteRevealed(false)
    }
  }, [photosOpen])

  // 卸载时撤销未触发的长按定时器。
  useEffect(
    () => () => {
      if (revealTimer.current !== null) window.clearTimeout(revealTimer.current)
    },
    []
  )

  return (
    <div
      data-event-id={event.id}
      data-group-id={event.groupId}
      data-category-id={category?.id}
      data-tutorial-id={tutorialId}
      tabIndex={overview ? -1 : 0}
      className={`event-card q${event.quadrant}${category ? ' has-category' : ''}${armed ? ' armed' : ''}${
        dragging ? ' dragging' : ''
      }${overdue ? ' overdue' : ''}${selected ? ' selected' : ''}${
        photosOpen ? ' photos-open' : ''
      }${stacked ? ' stacked' : ''}${expandedMember ? ' is-expanded-member' : ''}${groupDropTarget ? ' group-drop-target' : ''}`}
      style={{ left: 0, top: 0, translate: `${event.x * UNIT}px ${-event.y * UNIT}px` }}
      onPointerDown={onSelect}
      onFocus={onSelect}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.target !== e.currentTarget) return
        e.preventDefault()
        onActivate?.(e.currentTarget)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onContextMenu(e, event)
      }}
    >
      {category && (
        <span
          ref={catWrapRef}
          className="event-cat-wrap"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseEnter={() => {
            setTipDismissed(false)
            setTipHover(true)
          }}
          onMouseLeave={() => setTipHover(false)}
        >
          <button
            type="button"
            className="event-cat-badge"
            tabIndex={overview ? -1 : 0}
            aria-label={`分类：${category.name}`}
            aria-describedby={tipOpen ? tipId : undefined}
            style={{
              backgroundColor: category.color,
              color: contrastInkForHex(category.color)
            }}
            onFocus={() => {
              setTipDismissed(false)
              setTipFocus(true)
            }}
            onBlur={() => setTipFocus(false)}
            onClick={(e) => {
              e.stopPropagation()
              setTipDismissed(false)
              setTipPinned((open) => !open)
            }}
          >
            <CategoryIcon icon={category.icon} size={12} />
          </button>
          {tipOpen && (
            <span
              id={tipId}
              role="tooltip"
              className="event-cat-tooltip"
              style={{ '--cat-color': category.color } as CSSProperties}
            >
              {category.name}
            </span>
          )}
        </span>
      )}
      <span className="event-body">
        <span className="event-text">{event.text}</span>
        {event.deadline && (
          <span className="event-deadline">截止：{formatDeadline(event.deadline)}</span>
        )}
      </span>
      {event.groupId && !expandedMember && (
        <div
          className="event-group-badge-wrap"
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            if (!onGroupContextMenu || !event.groupId) return
            e.preventDefault()
            e.stopPropagation()
            onGroupContextMenu(e, event.groupId)
          }}
        >
          <button
            type="button"
            className="event-group-badge"
            tabIndex={overview ? -1 : 0}
            onClick={(e) => {
              e.stopPropagation()
              if (onToggleGroupExpand) onToggleGroupExpand()
              else onOpenGroup?.(e.currentTarget)
            }}
            aria-label={`展开卡组「${groupLabel ?? ''}」`}
            aria-expanded={false}
            title={groupLabel}
          >
            <ChevronRight size={12} aria-hidden="true" />
            <span>{groupLabel}</span>
          </button>
          <button
            type="button"
            className="event-group-info-btn"
            tabIndex={overview ? -1 : 0}
            onClick={(e) => {
              e.stopPropagation()
              onOpenGroup?.(e.currentTarget)
            }}
            aria-label={groupActionLabel ?? `打开组详细信息，共 ${groupCount} 张卡`}
            title="组详细信息"
          >
            <Info size={12} aria-hidden="true" />
          </button>
        </div>
      )}
      {photos.length > 0 && (
        <span className="event-photo-badge" aria-hidden>
          {photos.length}
        </span>
      )}
      {photosOpen && (
        <div
          className={`event-photos${deleteRevealed ? ' delete-revealed' : ''}`}
          // 缩略图条是独立点击目标：不让父级把它当成"点卡片"（会触发选中/拖动判定）。
          onPointerDown={(e) => {
            e.stopPropagation()
            // 触屏长按整条 → 露出删除按钮；鼠标交给 CSS :hover。
            if (e.pointerType === 'mouse') return
            revealTimer.current = window.setTimeout(() => setDeleteRevealed(true), DELETE_REVEAL_MS)
          }}
          onPointerUp={() => {
            if (revealTimer.current !== null) {
              window.clearTimeout(revealTimer.current)
              revealTimer.current = null
            }
          }}
          onPointerCancel={() => {
            if (revealTimer.current !== null) {
              window.clearTimeout(revealTimer.current)
              revealTimer.current = null
            }
          }}
        >
          {urls.map((url, index) => (
            <span
              key={photos[index]}
              className="event-photo-slot"
              // 多张时给后一张叠前一张的视觉：靠负 margin + z-index 递减，
              // 实现"堆叠缩略图"而不需要额外的容器。
              // 叠进量走 CSS 变量（--photo-overlap），因为手机端缩略图更大、
              // 需要不同的叠进量，写死在这里就没法随断点变化。
              style={{
                zIndex: MAX_EVENT_PHOTOS - index,
                marginLeft: index === 0 ? 0 : 'var(--photo-overlap)'
              }}
            >
              <button
                type="button"
                className="event-photo"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenPhoto(index, e.currentTarget)
                }}
                title={`查看第 ${index + 1} 张`}
              >
                {url ? (
                  <img src={url} alt="" draggable={false} />
                ) : (
                  <span className="event-photo-empty" />
                )}
              </button>
              {/*
                删除按钮。定位在缩略图右上角，**平时不可点**（`pointer-events: none`），
                只在鼠标悬停该槽位、或触屏下该槽位被"激活"时才可点。

                删除是不可逆操作（照片是用户自己拍的，删了找不回来），所以做成
                两步：第一下把按钮变红进入"确认删除"态，3 秒内再点一下才真删。
                误触一下不会丢照片。
              */}
              <button
                type="button"
                className={`event-photo-delete${pendingDelete === index ? ' armed' : ''}`}
                aria-label={
                  pendingDelete === index ? `确认删除第 ${index + 1} 张照片` : `删除第 ${index + 1} 张照片`
                }
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  if (pendingDelete !== index) {
                    setPendingDelete(index)
                    return
                  }
                  setPendingDelete(null)
                  onDeletePhoto(index)
                }}
              >
                <X size={12} strokeWidth={3} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
})
