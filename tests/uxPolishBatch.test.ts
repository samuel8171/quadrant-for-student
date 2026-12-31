import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '../src/shared/categories'
import type { WeekEvent } from '../src/shared/types'
import {
  computeCategoryTimeDistribution,
  formatCategoryDuration
} from '../src/renderer/src/components/mine/CategoryTimeDonutWidget'

const root = resolve(__dirname, '..')
const read = (rel: string): string => readFileSync(resolve(root, rel), 'utf8')

function makeWeekEvent(partial: Partial<WeekEvent> & { id: string; date: string; startMin: number; endMin: number }): WeekEvent {
  return {
    title: '测试事件',
    color: DEFAULT_CATEGORIES[0].color,
    quadrant: 1,
    remark: '',
    showInQuadrant: false,
    createdAt: '2026-04-13T00:00:00.000Z',
    ...partial
  }
}

describe('CategoryTimeDonutWidget aggregation & formatting', () => {
  it('aggregates scheduled WeekEvent durations by category (both explicit categoryId and legacy color)', () => {
    const events: WeekEvent[] = [
      makeWeekEvent({ id: 'e1', date: '2026-04-13', startMin: 540, endMin: 660, categoryId: 'study' }), // 120m study
      makeWeekEvent({ id: 'e2', date: '2026-04-14', startMin: 600, endMin: 660, color: DEFAULT_CATEGORIES[1].color }), // 60m sport via legacy color
      makeWeekEvent({ id: 'e3', date: '2026-04-15', startMin: 600, endMin: 660, categoryId: 'study' }), // +60m study = 180m
      makeWeekEvent({ id: 'e4', date: '2026-04-22', startMin: 600, endMin: 720, categoryId: 'work' }) // outside week
    ]

    const weekRes = computeCategoryTimeDistribution(events, DEFAULT_CATEGORIES, {
      start: '2026-04-13',
      end: '2026-04-19'
    })
    expect(weekRes.totalMinutes).toBe(240)
    expect(weekRes.slices.map((s) => s.id)).toEqual(['study', 'sport'])
    expect(weekRes.slices[0].minutes).toBe(180)
    expect(weekRes.slices[0].percent).toBeCloseTo(75, 4)
    expect(weekRes.slices[0].icon).toBe('book')
    expect(weekRes.slices[1].minutes).toBe(60)
    expect(weekRes.slices[1].percent).toBeCloseTo(25, 4)
    expect(weekRes.slices[1].icon).toBe('dumbbell')

    const allRes = computeCategoryTimeDistribution(events, DEFAULT_CATEGORIES)
    expect(allRes.totalMinutes).toBe(360)
    expect(allRes.slices.map((s) => s.id)).toEqual(['study', 'work', 'sport'])
  })

  it('groups unmatched events into uncategorized slice and handles empty input', () => {
    expect(computeCategoryTimeDistribution([], DEFAULT_CATEGORIES)).toEqual({ slices: [], totalMinutes: 0 })

    const res = computeCategoryTimeDistribution(
      [makeWeekEvent({ id: 'u1', date: '2026-04-13', startMin: 600, endMin: 645, color: '#123456' })],
      DEFAULT_CATEGORIES
    )
    expect(res.totalMinutes).toBe(45)
    expect(res.slices[0].name).toBe('未分类')
    expect(res.slices[0].percent).toBeCloseTo(100, 4)
  })

  it('formats durations concisely', () => {
    expect(formatCategoryDuration(45)).toBe('45m')
    expect(formatCategoryDuration(60)).toBe('1h')
    expect(formatCategoryDuration(90)).toBe('1.5h')
    expect(formatCategoryDuration(150)).toBe('2.5h')
  })
})

describe('UX polish batch static invariants', () => {
  it('1. removes mobile tap highlight box globally', () => {
    const tokensCss = read('src/renderer/src/styles/theme/tokens.css')
    expect(tokensCss).toContain('-webkit-tap-highlight-color: transparent')
    expect(tokensCss).toContain('@media (hover: none) and (pointer: coarse)')
  })

  it('2. preserves DawnUI PrismDock animations (immediate hold pop, --dawn-pop bounce, proximity scale) without hold/drag twitching', () => {
    const prismSrc = read('src/renderer/src/components/dawn/PrismDock.tsx')
    const gestureCss = read('src/renderer/src/components/dawn/dawn-gestures.css')
    expect(prismSrc).toContain('DRAG_DEADZONE_PX')
    expect(prismSrc).toContain('POINTER_NOISE_PX')
    expect(prismSrc).toContain('POP_SETTLE_SPRING')
    expect(prismSrc).toContain('is-under-lens')
    expect(prismSrc).toContain('createSpringLoop')
    expect(prismSrc).toContain('DimSpring')
    expect(gestureCss).toContain('scale: 1.14 1.18')
    expect(gestureCss).toContain('var(--dawn-pop)')
    expect(gestureCss).not.toContain('translate 0.065s linear')
  })

  it('3a. disables NotesList swipe on desktop while showing enlarged buttons, and shows StarSpark-only on mobile', () => {
    const listSrc = read('src/renderer/src/components/notes/NotesList.tsx')
    expect(listSrc).toContain('disabled={multiSelectMode || !isMobile}')
    expect(listSrc).toContain('note-card-actions--mobile')
    expect(listSrc).toContain('note-card-actions--desktop')
  })

  it('3b. renders rounded-square concentric ElasticTabs inside WeeklyPage and QuadrantPage headers', () => {
    const weeklySrc = read('src/renderer/src/pages/WeeklyPage.tsx')
    const quadSrc = read('src/renderer/src/pages/QuadrantPage.tsx')
    const tabsSrc = read('src/renderer/src/components/dawn/ElasticTabs.tsx')
    const dawnCss = read('src/renderer/src/components/dawn/dawn.css')
    expect(weeklySrc).toContain('shape="rounded"')
    expect(quadSrc).toContain('shape="rounded"')
    expect(tabsSrc).toContain('pillRadiusRef')
    expect(dawnCss).toContain('.dawn-et--rounded')
  })

  it('4. binds menu core button border-radius concentrically to --gs-radius without collapsing external .modal-btn', () => {
    const modalsCss = read('src/renderer/src/styles/theme/modals.css')
    const quadCss = read('src/renderer/src/styles/theme/quadrant.css')
    const settleCss = read('src/renderer/src/styles/theme/settle.css')
    const shellCss = read('src/renderer/src/styles/settings/shell.css')
    expect(modalsCss).toContain('border-radius: var(--radius-sm);')
    expect(modalsCss).toContain('--menu-btn-radius: max(calc(var(--gs-radius, 32px) * 0.45)')
    expect(quadCss).toContain('var(--menu-btn-radius')
    expect(settleCss).toContain('--menu-btn-radius')
    expect(shellCss).toContain('calc(var(--gs-radius')
  })

  it('5. routes mobile portrait modals to two-detent BottomSheet10 with pinned sticky opaque footers and gray hairline while keeping context menus floating and Mine Settings centered', () => {
    const sheetSrc = read('src/renderer/src/components/dawn/BottomSheet10.tsx')
    const modalSrc = read('src/renderer/src/components/glass/GlassModal.tsx')
    const menuSrc = read('src/renderer/src/components/glass/AnimatedGlassMenu.tsx')
    const settingsSrc = read('src/renderer/src/components/GlassSettingsDialog.tsx')
    const gestureCss = read('src/renderer/src/components/dawn/dawn-gestures.css')

    expect(sheetSrc).toContain('data-sheet-grab')
    expect(sheetSrc).toContain('measureMinHeight')
    expect(sheetSrc).toContain('is-measuring')
    expect(sheetSrc).not.toContain('DETENT_NAMES')
    expect(modalSrc).toContain('useIsMobilePortrait')
    expect(modalSrc).toContain('disableMobileSheet')
    expect(menuSrc).not.toContain('BottomSheet10')
    expect(settingsSrc).toContain('disableMobileSheet')
    expect(gestureCss).toContain('.dawn-sheet-panel .quadrant-dialog-close')
    expect(gestureCss).toContain('.dawn-sheet-panel .settle-close')
    expect(gestureCss).toContain('.dawn-sheet-content .quadrant-dialog > form')
    expect(gestureCss).toContain('--dawn-sheet-divider')
    expect(gestureCss).toContain('--dawn-sheet-footer-bg')
    expect(gestureCss).toContain('margin-top: auto')
  })

  it('8. keeps mobile NowPage and GoalsPage PageStack vertically scrollable', () => {
    const gestureCss = read('src/renderer/src/components/dawn/dawn-gestures.css')
    const nowCss = read('src/renderer/src/components/now/now.css')
    const goalsCss = read('src/renderer/src/styles/theme/goals.css')
    expect(gestureCss).toContain('.dawn-page-stack-body')
    expect(gestureCss).toContain('touch-action: pan-y')
    expect(nowCss).toContain('var(--mobile-nav-height, 66px)')
    expect(goalsCss).toContain('.goals-page--embedded.subtask-page')
  })

  it('6. removes calendar preview from NotesComposer and adds smooth non-stuttering spring collapse while anchoring settings button', () => {
    const composerSrc = read('src/renderer/src/components/notes/NotesComposer.tsx')
    const notesCss = read('src/renderer/src/components/notes/notes.css')
    expect(composerSrc).not.toContain('showSyncedCalendar')
    expect(composerSrc).not.toContain('日历预览')
    expect(composerSrc).toContain('COMPOSER_OPEN_SPRING')
    expect(composerSrc).toContain('notes-quick-add-wrap')
    expect(notesCss).toContain('gap: 0;')
  })

  it('7. replaces MinePage forecast widget with DawnUI SpendingDonut (percentage-only center, ElasticTabs scope, glass scrollbar) and keeps heatmap free of vertical scrollbars', () => {
    const mineSrc = read('src/renderer/src/pages/MinePage.tsx')
    const donutSrc = read('src/renderer/src/components/dawn/SpendingDonut.tsx')
    const widgetSrc = read('src/renderer/src/components/mine/CategoryTimeDonutWidget.tsx')
    const scrollbarsSrc = read('src/renderer/src/lib/glassScrollbars.ts')
    const cmSrc = read('src/renderer/src/components/dawn/ContributionMap.tsx')
    const dawnCss = read('src/renderer/src/components/dawn/dawn.css')
    const zoomSrc = read('src/renderer/src/components/dawn/ZoomInto.tsx')

    expect(mineSrc).not.toContain('PenaltyWidget')
    expect(mineSrc).toContain('CategoryTimeDonutWidget')
    expect(donutSrc).toContain('Required Notice: Copyright 2026 清晨方白晓')
    expect(donutSrc).not.toContain('dawn-donut-center-icon')
    expect(widgetSrc).toContain('ElasticTabs')
    expect(scrollbarsSrc).toContain('.dawn-donut-legend')
    expect(cmSrc).toContain('dawn-cm-stage')
    expect(dawnCss).toContain('overflow-y: hidden;')
    expect(zoomSrc).toContain('computeTargetCardRect')
  })
})
