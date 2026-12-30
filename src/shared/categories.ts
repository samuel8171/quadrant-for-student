export const WEEK_COLORS = [
  '#8AB4F8',
  '#8CD9C1',
  '#F8B18C',
  '#B4A7E6',
  '#E8A0A0',
  '#DBC8A8',
  '#A9C49C',
  '#C2C8D0'
] as const

export const CATEGORY_ICON_IDS = [
  'book',
  'dumbbell',
  'gamepad',
  'briefcase',
  'home',
  'users',
  'palette',
  'moon',
  'code',
  'music',
  'utensils',
  'plane',
  'wallet',
  'heart',
  'star',
  'flag'
] as const

export type CategoryIconId = (typeof CATEGORY_ICON_IDS)[number]

export interface EventCategory {
  id: string
  name: string
  color: string
  icon: CategoryIconId
  builtin?: boolean
}

export const DEFAULT_CATEGORIES: readonly EventCategory[] = [
  { id: 'study', name: '学习', color: WEEK_COLORS[0], icon: 'book', builtin: true },
  { id: 'sport', name: '运动', color: WEEK_COLORS[1], icon: 'dumbbell', builtin: true },
  { id: 'leisure', name: '娱乐', color: WEEK_COLORS[2], icon: 'gamepad', builtin: true },
  { id: 'work', name: '工作', color: WEEK_COLORS[3], icon: 'briefcase', builtin: true },
  { id: 'life', name: '生活', color: WEEK_COLORS[4], icon: 'home', builtin: true },
  { id: 'social', name: '社交', color: WEEK_COLORS[5], icon: 'users', builtin: true },
  { id: 'create', name: '创作', color: WEEK_COLORS[6], icon: 'palette', builtin: true },
  { id: 'rest', name: '休息', color: WEEK_COLORS[7], icon: 'moon', builtin: true }
] as const

export const CATEGORY_ICON_LABELS: Record<CategoryIconId, string> = {
  book: '书本',
  dumbbell: '运动',
  gamepad: '娱乐',
  briefcase: '工作',
  home: '生活',
  users: '社交',
  palette: '创作',
  moon: '休息',
  code: '编程',
  music: '音乐',
  utensils: '饮食',
  plane: '出行',
  wallet: '财务',
  heart: '健康',
  star: '重要',
  flag: '目标'
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/
const ICON_SET = new Set<string>(CATEGORY_ICON_IDS)

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value)
}

export function normalizeHexColor(value: unknown, fallback: string = WEEK_COLORS[0]): string {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (HEX_COLOR_RE.test(trimmed)) return trimmed.toUpperCase()
  }
  return fallback
}

export function isCategoryIconId(value: unknown): value is CategoryIconId {
  return typeof value === 'string' && ICON_SET.has(value)
}

export function resolveCategories(stored?: readonly EventCategory[]): EventCategory[] {
  if (!stored || stored.length === 0) return DEFAULT_CATEGORIES.map((c) => ({ ...c }))
  return stored.map((c) => ({ ...c }))
}

export function findCategoryById(
  categories: readonly EventCategory[],
  id?: string
): EventCategory | undefined {
  if (!id) return undefined
  return categories.find((c) => c.id === id)
}

/**
 * 解析周计划事件/预设对应的分类：
 * 1. 优先按显式 `categoryId` 查找；
 * 2. 兼容历史无 `categoryId` 数据：按原 8 色 `color` 匹配对应分类。
 */
export function findCategoryForWeekItem(
  categories: readonly EventCategory[],
  item: { categoryId?: string; color?: string }
): EventCategory | undefined {
  if (item.categoryId) {
    return findCategoryById(categories, item.categoryId)
  }
  if (!item.color) return undefined
  const needle = item.color.trim().toUpperCase()
  return categories.find((c) => c.color.trim().toUpperCase() === needle)
}

/** 根据实心背景色亮度返回高对比前景色（满足 WCAG 图标/文字可读性）。 */
export function contrastInkForHex(hex: string): '#12161F' | '#FFFFFF' {
  const normalized = normalizeHexColor(hex)
  const r = parseInt(normalized.slice(1, 3), 16) / 255
  const g = parseInt(normalized.slice(3, 5), 16) / 255
  const b = parseInt(normalized.slice(5, 7), 16) / 255
  const toLin = (c: number): number => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
  const lum = 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b)
  return lum > 0.36 ? '#12161F' : '#FFFFFF'
}
