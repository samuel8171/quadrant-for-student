import type { ReviewDraft } from '../../../shared/types'

export const REVIEW_GREEN_RED = [
  '#8CD9C1',
  '#92CDE0',
  '#8AB4F8',
  '#97AEE8',
  '#B4A7E5',
  '#D8A294',
  '#F8B18C',
  '#E8A0A0',
  '#D97E7E',
  '#C85C5C'
] as const

export const REVIEW_RED_GREEN: string[] = [...REVIEW_GREEN_RED].reverse()

/** 浅色主题滑块色带：保留同色相渐变（薄荷绿→晴蓝→紫→暖橙→绯红），加深明度确保在浅底清晰可读 */
export const REVIEW_GREEN_RED_LIGHT = [
  '#23946F',
  '#258AA6',
  '#2874CC',
  '#4A69BD',
  '#745EC2',
  '#B06A57',
  '#D47644',
  '#CC5C5C',
  '#C2464B',
  '#AD3338'
] as const

export const REVIEW_RED_GREEN_LIGHT: string[] = [...REVIEW_GREEN_RED_LIGHT].reverse()

export function reviewDirty(a: ReviewDraft, b: ReviewDraft): boolean {
  return (
    a.completion !== b.completion ||
    a.quality !== b.quality ||
    a.stress !== b.stress ||
    a.text !== b.text
  )
}
