export const MOBILE_BREAKPOINT = 767
export const MOBILE_NAV_MIN_HEIGHT = 64
export const TOUCH_TARGET_MIN = 44

/** Synchronous check for whether the current viewport is within the mobile breakpoint. */
export function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth <= MOBILE_BREAKPOINT
}

/**
 * Three-tier single-row button presentation:
 * - `full`: full desktop label + icon
 * - `short`: compact abbreviated label + icon (falls back to `full` when a button has no short label)
 * - `icon`: icon-only with accessible `aria-label` & `title` tooltip
 */
export type ButtonDisplayTier = 'full' | 'short' | 'icon'

export interface ResponsiveTierThresholds {
  /** Container width at or below which buttons switch from `full` to `short` (when available). */
  shortMaxPx: number
  /** Container width at or below which buttons switch to `icon`-only. */
  iconMaxPx: number
}

/**
 * Calibrated single-row container thresholds (inline-size of the bar itself, not window width,
 * so desktop sidebar resizing, tablet split-screen, and phone portrait all respond accurately
 * while keeping comfortable horizontal breathing room).
 */
export const TOOLBAR_TIER_PRESETS = {
  quadrant: { shortMaxPx: 720, iconMaxPx: 540 },
  planner: { shortMaxPx: 500, iconMaxPx: 340 },
  day: { shortMaxPx: 620, iconMaxPx: 520 },
  review: { shortMaxPx: 580, iconMaxPx: 390 },
  subtask: { shortMaxPx: 560, iconMaxPx: 410 },
  timetable: { shortMaxPx: 700, iconMaxPx: 490 },
  commitments: { shortMaxPx: 520, iconMaxPx: 380 }
} as const satisfies Record<string, ResponsiveTierThresholds>

/**
 * Resolves which label tier a button should show given its toolbar container width.
 * When `hasShortLabel` is false, the button remains `full` through the short zone and steps
 * directly to `icon` at `iconMaxPx`.
 */
export function resolveButtonTier(
  containerWidthPx: number,
  thresholds: ResponsiveTierThresholds,
  hasShortLabel = true
): ButtonDisplayTier {
  const width = Number.isFinite(containerWidthPx) ? containerWidthPx : Infinity
  if (width <= thresholds.iconMaxPx) return 'icon'
  if (width <= thresholds.shortMaxPx) return hasShortLabel ? 'short' : 'full'
  return 'full'
}
