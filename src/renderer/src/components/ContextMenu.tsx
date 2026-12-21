import { Check, CopyPlus, FolderPlus, ImagePlus, Info, Pencil, Trash2 } from 'lucide-react'
import AnimatedGlassMenu from './glass/AnimatedGlassMenu'

export interface ContextMenuState {
  x: number
  y: number
  eventId?: string
  groupId?: string
  worldX?: number
  worldY?: number
}

export type MenuAction =
  | 'complete'
  | 'duplicate'
  | 'photo'
  | 'delete'
  | 'detail'
  | 'add-group'
  | 'detail-group'
  | 'rename-group'
  | 'delete-group'

interface Props {
  menu: ContextMenuState | null
  /** 该事件还能不能再加照片（未达上限）。画布上的空白菜单不显示本项。 */
  canAddPhoto: boolean
  /**
   * 是否显示「标记完成」——**仅当金钱系统开启时**（spec §4.3：关闭时不得弹象限计费气泡）。
   * 关掉开关就要把原程序一字不差地还回去，这个入口因此必须整个消失，而不是禁用。
   */
  canComplete: boolean
  onAction: (action: MenuAction) => void
  onClose: () => void
}

const EVENT_ITEMS: { action: MenuAction; label: string; icon: typeof CopyPlus }[] = [
  { action: 'complete', label: '标记完成', icon: Check },
  { action: 'duplicate', label: '添加副本', icon: CopyPlus },
  { action: 'photo', label: '添加照片', icon: ImagePlus },
  { action: 'delete', label: '删除', icon: Trash2 },
  { action: 'detail', label: '详细信息', icon: Info }
]

const CANVAS_ITEMS: { action: MenuAction; label: string; icon: typeof CopyPlus }[] = [
  { action: 'add-group', label: '添加组', icon: FolderPlus }
]

const GROUP_ITEMS: { action: MenuAction; label: string; icon: typeof CopyPlus }[] = [
  { action: 'detail-group', label: '组详细信息', icon: Info },
  { action: 'rename-group', label: '修改组名称', icon: Pencil },
  { action: 'delete-group', label: '删除', icon: Trash2 }
]

export default function ContextMenu({
  menu,
  canAddPhoto,
  canComplete,
  onAction,
  onClose
}: Props): JSX.Element {
  const items = menu?.groupId
    ? GROUP_ITEMS
    : menu?.eventId
      ? EVENT_ITEMS.filter(
          (item) =>
            (item.action !== 'photo' || canAddPhoto) &&
            (item.action !== 'complete' || canComplete)
        )
      : CANVAS_ITEMS

  return <AnimatedGlassMenu placement={menu} onClose={onClose} items={items.map(({ action, label, icon }) => ({
    key: action, label, icon, danger: action === 'delete' || action === 'delete-group',
    onSelect: () => onAction(action)
  }))} />
}
