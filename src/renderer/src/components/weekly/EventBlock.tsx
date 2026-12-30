import type { CSSProperties } from 'react'
import type { WeekEvent } from '../../../../shared/types'
import { findCategoryForWeekItem, resolveCategories } from '../../../../shared/categories'
import { withAlpha } from '../../lib/color'
import { QUADRANT_META } from '../../lib/quadrantMath'
import { blockColumnStyle, minutesToLabel } from '../../lib/weekRules'
import { useAppStore } from '../../state/appStore'
import CategoryIcon from '../CategoryIcon'
import MoneyIcon from '../money/MoneyIcon'

interface Props {
  event: WeekEvent
  top: number
  height: number
  interactive: boolean
  overview?: boolean
  col?: number
  cols?: number
  /**
   * 该事件的**预估**时币花费（spec R2 §7 第 2 项）。
   *
   * 由宿主现算后传入，而不是在本组件里读 store / 调 `costOfEntry`：
   * - 本组件同时被日视图与周视图复用，**周视图不显示估值**（用户说的是「周计划的子页面」，
   *   即日视图）。宿主不传 ⇒ 这里不渲染 —— 不需要在本组件里判断概览态，也就不会
   *   因为将来某个概览入口忘了传 `overview` 而漏出估值；
   * - 计算口径与调用点留在日视图一处，和 `costOfEntry` 的其它调用点一样集中可审。
   *
   * `null` / `undefined` = 不显示（周视图走的就是这条）。
   *
   * ⚠️ 即便传了值，当块体**矮到装不下估值行**时也会被本组件丢弃（见 `COST_MIN_BLOCK_H`）：
   * 块体是绝对定位 + `overflow: hidden`，一行字塞不进就只会被裁成一道残缺的条 ——
   * 「被裁掉的信息等于没有」（同 theme.css 里 `day-event-head` 的注释）。
   */
  costTC?: number | null
  /** 拖动期间离开原位的像素偏移，落点由幽灵预览表示。 */
  dragOffset?: number
  /** 长按已就绪（视觉抬起），抬起手指即打开菜单。 */
  armed?: boolean
  onContextMenu?: (e: React.MouseEvent, event: WeekEvent) => void
  onEdit?: (event: WeekEvent) => void
}

/**
 * 估值行（`≈N` + 手写图标）**装得下**所需的最小块高（px）。
 *
 * 实测（`tmp/money-block-probe.mjs`，1440×900 与 390×844 同值）：compact 档的估值行
 * 高 **12px**（12px 图标与 9px 文字的行盒同高，后者才是决定项），块体上下各有 1px 描边
 * ⇒ 块高 ≥ 12 + 2 = **14px** 时 padding box 才容得下它、不被 `overflow: hidden` 裁切。
 *
 * 判别器：这个阈值只跟 compact 档估值行的字号 / 行高（`.day-event.compact .day-event-cost`）
 * 与块体描边走，**改那两处样式时要一并复核**（阈值 = 行高 + 上下描边）。
 *
 * 为什么不是「compact 档一律不显示」：`compact` 的边界是 18px（时长 < 22.5 分钟），比
 * 「装不下」的边界宽 —— 20 分钟（16px）实测溢出 0px、完全装得下，一律禁掉是白白丢掉
 * 一个能正常读的估值。所以按**能否装下**判，而不是按档位判。
 */
const COST_MIN_BLOCK_H = 14

export default function EventBlock({
  event,
  top,
  height,
  interactive,
  overview,
  col = 0,
  cols = 1,
  costTC,
  dragOffset,
  armed,
  onContextMenu,
  onEdit
}: Props): JSX.Element {
  const storedCategories = useAppStore((s) => s.data.categories)
  const category = findCategoryForWeekItem(resolveCategories(storedCategories), event)
  const effectiveColor = category?.color ?? event.color
  const quadrant = QUADRANT_META[event.quadrant]
  const timeRange = `${minutesToLabel(event.startMin)}-${minutesToLabel(event.endMin)}`
  const remark = event.remark.trim()

  // 概览态按实际像素分层：始终显示标题（绝不留空白色条），仅在高度充裕时启双行与时段。
  const overviewTight = Boolean(overview && height < 22)
  const overviewMultiline = Boolean(overview && height >= 38)
  const showOverviewTime = Boolean(overview && height >= 56)

  // 日视图按块高分四档：极矮(<24) / 紧凑单行(24..45) / 标准双行(46..81) / 充裕多行(>=82)
  const compact = !overview && height < 24
  const inlineMeta = !overview && height >= 24 && height < 46
  const spacious = !overview && height >= 82
  const showMeta = !overview && height >= 46
  const showRemark = !overview && height >= 102 && remark.length > 0
  // 装不下就不画：矮块里画出来只会被 overflow: hidden 裁成残条（见 COST_MIN_BLOCK_H）。
  const showCost = costTC !== null && costTC !== undefined && height >= COST_MIN_BLOCK_H
  const showInlineTime = inlineMeta && cols < 3
  const showWatermark = !overview && Boolean(category) && height >= 26
  const watermarkSize = Math.round(Math.min(68, Math.max(24, height * 0.8)))
  const columnPos = blockColumnStyle(col, cols, 2, overview ? 2 : 12, 2)

  return (
    <div
      data-event-id={event.id}
      data-item-color={effectiveColor}
      data-category-id={category?.id}
      className={`day-event${compact ? ' compact' : ''}${inlineMeta ? ' inline-meta' : ''}${
        spacious ? ' spacious' : ''
      }${overviewTight ? ' overview-tight' : ''}${overviewMultiline ? ' overview-multiline' : ''}${
        cols > 1 ? ' is-split-col' : ''
      }${dragOffset !== undefined ? ' dragging' : ''}${
        armed ? ' armed' : ''
      }${interactive ? '' : ' read-only'}${overview ? ' overview' : ''}`}
      style={{
        top,
        height,
        ...columnPos,
        transform: dragOffset === undefined ? undefined : `translateY(${dragOffset}px)`,
        backgroundColor: withAlpha(effectiveColor, overview ? 0.3 : 0.18),
        borderColor: withAlpha(effectiveColor, 0.55),
        boxShadow: `inset 3px 0 0 0 ${effectiveColor}`,
        '--item-color': effectiveColor
      } as CSSProperties}
      title={interactive ? undefined : `${event.title} ${timeRange}${remark ? ` · ${remark}` : ''}`}
      onDoubleClick={(e) => {
        if (!interactive) return
        e.stopPropagation()
        onEdit?.(event)
      }}
      onContextMenu={
        interactive && onContextMenu ? (e) => onContextMenu(e, event) : undefined
      }
    >
      {showWatermark && category && (
        <span className="day-event-watermark" aria-hidden="true">
          <CategoryIcon icon={category.icon} size={watermarkSize} />
        </span>
      )}
      <div className="day-event-head">
        <div className="day-event-title">{event.title}</div>
        {showInlineTime && (
          <span className="day-event-inline-time">{timeRange}</span>
        )}
        {showCost && (
          <span
            className="day-event-cost"
            title={`预计消耗 ${costTC} 时币，已叠加至上方额度预览；日结时按实际时长与深夜时段结算。`}
          >
            <MoneyIcon kind="tc" size={compact ? 10 : 11} />
            {`-${costTC}`}
          </span>
        )}
      </div>
      {showOverviewTime && (
        <div className="day-event-overview-time">{timeRange}</div>
      )}
      {showMeta && (
        <div className="day-event-meta">
          <span className="day-event-time">{timeRange}</span>
          <span className="quad-dot" style={{ background: quadrant.color }} />
          <span className="day-event-quadrant">{quadrant.label}</span>
        </div>
      )}
      {showRemark && (
        <div className="day-event-remark">{remark}</div>
      )}
    </div>
  )
}
