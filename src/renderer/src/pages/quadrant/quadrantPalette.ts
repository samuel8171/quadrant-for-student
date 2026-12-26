import type { CSSProperties } from 'react'
import type { EventGroup, Quadrant } from '../../../../shared/types'
import { QUADRANT_META } from '../../lib/quadrantMath'

export const CANVAS_COLORS = {
  '--quadrant-one': QUADRANT_META[1].color,
  '--quadrant-two': QUADRANT_META[2].color,
  '--quadrant-three': QUADRANT_META[3].color,
  '--quadrant-four': QUADRANT_META[4].color
} as CSSProperties

export const LIST_COLORS = {
  '--quadrant-one': '#F6A16B',
  '--quadrant-two': '#E7C875',
  '--quadrant-three': '#67CABE',
  '--quadrant-four': '#ADA0F5'
} as CSSProperties

/** 浅色主题四象限配色：保留原色相语义，压低刺眼饱和度并提高在浅底上的对比度 */
export const LIGHT_QUADRANT_HEX: Record<Quadrant, string> = {
  1: '#D45D18',
  2: '#B87D0A',
  3: '#0E7C7B',
  4: '#5B4EB8'
}

export const LIGHT_CANVAS_COLORS = {
  '--quadrant-one': LIGHT_QUADRANT_HEX[1],
  '--quadrant-two': LIGHT_QUADRANT_HEX[2],
  '--quadrant-three': LIGHT_QUADRANT_HEX[3],
  '--quadrant-four': LIGHT_QUADRANT_HEX[4]
} as CSSProperties

export const LIGHT_LIST_COLORS = {
  '--quadrant-one': '#C85614',
  '--quadrant-two': '#A66F08',
  '--quadrant-three': '#0B706F',
  '--quadrant-four': '#5244AD'
} as CSSProperties

export const INNER_CORNER_RADIUS = 12

export const CANVAS_RADII = {
  1: [0, 0, 0, INNER_CORNER_RADIUS],
  2: [0, 0, INNER_CORNER_RADIUS, 0],
  3: [0, INNER_CORNER_RADIUS, 0, 0],
  4: [INNER_CORNER_RADIUS, 0, 0, 0]
}

export const CAMERA_STORAGE_KEY = 'quadrant-local-camera-v1'
export const EMPTY_GROUPS: EventGroup[] = []
export const GROUP_DWELL_MS = 400
export const ANCHOR_DWELL_MS = 80
export const OVERVIEW_MARKER_ZOOM = 0.24
export const COMPASS_LABELS = { 1: '↗', 2: '↖', 3: '↙', 4: '↘' } as const
