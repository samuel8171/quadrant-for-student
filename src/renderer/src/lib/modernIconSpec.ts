/**
 * Quantitative geometry & color specification measured directly from `New icon.png` (2048×2048).
 *
 * Inner 2×2 tile bounds in `New icon.png`: (415, 416)..(1636, 1635), span = 1222px,
 * tile = 566px, gap = 90px (gap/tile = 0.1590).
 * All stepped arc boundaries across all 4 tiles fit a single common concentric circle center
 * with nearly uniform radial spacing (~0.138 * span):
 *   R1 = 0.2074 (TR)
 *   R2 = 0.3425 (TR)
 *   R3 = 0.4750 (TR)
 *   R4 = 0.6150 (TL + TR + BR connected)
 *   R5 = 0.7549 (TL + BR connected)
 *   R6 = 0.8948 (TL + BL + BR connected)
 *   R7 = 1.0348 (TL + BL + BR connected)
 *   R8 = 1.1673 (BL)
 */

export type ModernTileId = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export const MODERN_TILE_RATIO = 566 / 1222
export const MODERN_GAP_RATIO = 90 / 1222
export const MODERN_RADIUS_RATIO = 0.22

export const MODERN_CENTER_NORM = {
  cx: 1.009,
  cy: -0.0278
} as const

export const MODERN_ARC_RADII_NORM = [
  0.2074,
  0.3425,
  0.475,
  0.615,
  0.7549,
  0.8948,
  1.0348,
  1.1673
] as const

export interface ModernTileBands {
  baseColor: string
  /** Concentric filled circles drawn in DESCENDING radius order inside the tile clipPath. */
  rings: ReadonlyArray<{ rNorm: number; color: string }>
}

export const MODERN_TILE_BANDS: Record<ModernTileId, ModernTileBands> = {
  'top-left': {
    baseColor: '#08339E',
    rings: [
      { rNorm: 1.0348, color: '#0B61E1' },
      { rNorm: 0.8948, color: '#128DFE' },
      { rNorm: 0.7549, color: '#3DB9FF' },
      { rNorm: 0.615, color: '#7BD9FD' }
    ]
  },
  'top-right': {
    baseColor: '#2A4E77',
    rings: [
      { rNorm: 0.615, color: '#35669B' },
      { rNorm: 0.475, color: '#4983BB' },
      { rNorm: 0.3425, color: '#72AAD8' },
      { rNorm: 0.2074, color: '#B3D8F2' }
    ]
  },
  'bottom-left': {
    baseColor: '#24344B',
    rings: [
      { rNorm: 1.1673, color: '#2A486E' },
      { rNorm: 1.0348, color: '#346499' },
      { rNorm: 0.8948, color: '#437FB9' }
    ]
  },
  'bottom-right': {
    baseColor: '#08339E',
    rings: [
      { rNorm: 1.0348, color: '#0B61E1' },
      { rNorm: 0.8948, color: '#128DFE' },
      { rNorm: 0.7549, color: '#3DB9FF' },
      { rNorm: 0.615, color: '#7BD9FD' }
    ]
  }
}
