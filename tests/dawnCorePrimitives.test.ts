import { describe, expect, it } from 'vitest'
import {
  DimSpring,
  VelocityTrack,
  W7Spring,
  projectVelocity,
  rubberBand
} from '../src/renderer/src/components/dawn/springPhysics'
import {
  buildMonthGrid,
  formatDateKeyUtc,
  normalizeDateRange,
  parseDateKeyUtc
} from '../src/renderer/src/components/dawn/ShootDays'
import { computeClockAngles } from '../src/renderer/src/components/dawn/ClockSweep'
import {
  MATRIX_GLYPHS,
  formatMatrixChars
} from '../src/renderer/src/components/dawn/MatrixDigits'
import { buildTideWavePath } from '../src/renderer/src/components/dawn/TideProgress'
import {
  formatMinToTime,
  parseTimeToMin,
  wheelCylinderRadius,
  wrapIndex
} from '../src/renderer/src/components/dawn/WheelPicker'
import {
  decideRewindRelease,
  rewindFilmFrame
} from '../src/renderer/src/components/dawn/RewindUndo'
import {
  buildBudgetTicks,
  classifyBudgetTone
} from '../src/renderer/src/components/dawn/BudgetGauge'
import {
  buildNightBands,
  buildSnoozeSuggestions,
  buildSnoozeZones,
  formatSnoozeReadout,
  isSnoozeNight,
  snapSnoozeHours,
  snoozeHoursToX,
  snoozeXToHours
} from '../src/renderer/src/components/dawn/SnoozePicker'
import {
  buildRoundedRectPath,
  interpolateSpotlightIris
} from '../src/renderer/src/components/dawn/SpotlightHint'
import {
  buildDawnSignalDots,
  projectDawnSignalDot
} from '../src/renderer/src/components/dawn/DawnSignal'
import { interpolateTabSpan } from '../src/renderer/src/components/dawn/ElasticTabs'

describe('DawnUI core springPhysics', () => {
  it('converges DimSpring & W7Spring to target and snaps immediately under reduced motion', () => {
    const ds = new DimSpring(0, 240, 24).set(100)
    for (let i = 0; i < 120; i++) ds.step(1 / 60)
    expect(ds.rest).toBe(true)
    expect(ds.x).toBe(100)

    const dsReduced = new DimSpring(0, 240, 24).set(42)
    expect(dsReduced.step(1 / 60, true)).toBe(42)
    expect(dsReduced.rest).toBe(true)

    const ws = new W7Spring(0, 0.3, 0.85).to(1)
    for (let i = 0; i < 120; i++) ws.step(1 / 60)
    expect(ws.rest).toBe(true)
    expect(ws.v).toBe(1)
  })

  it('tracks velocity over trailing 80ms window and applies asymptotic rubber-band resistance', () => {
    const tr = new VelocityTrack()
    tr.push(0, 0, 1.0)
    tr.push(0, 40, 1.04)
    expect(tr.vel().y).toBeCloseTo(1000, 1)
    expect(projectVelocity(1000)).toBeCloseTo(160, 5)

    expect(rubberBand(50, 0, 100)).toBe(50)
    expect(rubberBand(140, 0, 100)).toBeGreaterThan(100)
    expect(rubberBand(140, 0, 100)).toBeLessThan(120)
    expect(rubberBand(-40, 0, 100)).toBeLessThan(0)
    expect(rubberBand(-40, 0, 100)).toBeGreaterThan(-20)
  })
})

describe('ShootDays pure calendar & range math', () => {
  it('parses & formats valid UTC date keys and rejects invalid calendar dates', () => {
    const ts = parseDateKeyUtc('2026-12-30')
    expect(ts).not.toBeNull()
    expect(formatDateKeyUtc(ts!)).toBe('2026-12-30')
    expect(parseDateKeyUtc('2026-02-29')).toBeNull()
    expect(parseDateKeyUtc('2024-02-29')).not.toBeNull()
    expect(parseDateKeyUtc('not-a-date')).toBeNull()
  })

  it('builds Monday-first month grids with accurate leading blanks and day counts', () => {
    // 2026-12-01 is Tuesday -> 1 leading blank (Monday), 31 days -> 32 cells
    const dec2026 = buildMonthGrid(2026, 11)
    expect(dec2026[0].key).toBeNull()
    expect(dec2026[1].key).toBe('2026-12-01')
    expect(dec2026[dec2026.length - 1].key).toBe('2026-12-31')
    expect(dec2026.filter((c) => c.key !== null)).toHaveLength(31)

    // Leap year Feb 2024 has 29 days
    const feb2024 = buildMonthGrid(2024, 1)
    expect(feb2024.filter((c) => c.key !== null)).toHaveLength(29)
  })

  it('normalizes forward, reversed, and cross-month date ranges accurately', () => {
    const a = parseDateKeyUtc('2026-12-28')!
    const b = parseDateKeyUtc('2027-01-03')!
    const forward = normalizeDateRange(a, b)
    const reversed = normalizeDateRange(b, a)
    expect(forward).toEqual(reversed)
    expect(forward.days).toBe(7)
    expect(formatDateKeyUtc(forward.startTs)).toBe('2026-12-28')
    expect(formatDateKeyUtc(forward.endTs)).toBe('2027-01-03')
  })
})

describe('ClockSweep, MatrixDigits, TideProgress & WheelPicker helpers', () => {
  it('computes accurate analog clock angles', () => {
    const d = new Date(2026, 11, 30, 3, 30, 15, 500)
    const smooth = computeClockAngles(d, true)
    const stepped = computeClockAngles(d, false)
    expect(stepped.secDeg).toBeCloseTo(90, 5)
    expect(smooth.secDeg).toBeCloseTo(93, 5)
    expect(stepped.minDeg).toBeCloseTo(181.5, 5)
    expect(stepped.hourDeg).toBeCloseTo(105.125, 3)
  })

  it('provides 5x7 bitmaps for all digits 0-9 and pads numeric strings', () => {
    for (let d = 0; d <= 9; d++) {
      expect(MATRIX_GLYPHS[String(d)]).toHaveLength(7)
    }
    expect(formatMatrixChars(7, 2)).toEqual(['0', '7'])
    expect(formatMatrixChars(123, 2)).toEqual(['1', '2', '3'])
    expect(formatMatrixChars('99+')).toEqual(['9', '9', '+'])
  })

  it('builds a closed seamless SVG wave path for TideProgress', () => {
    const path = buildTideWavePath(116, 140, 8, 5)
    expect(path.startsWith('M0 140 L0 8')).toBe(true)
    expect(path.endsWith('L232 140 Z')).toBe(true)
  })

  it('computes WheelPicker cylinder radius, modulo wrapping, and 24:00 time bounds', () => {
    expect(wheelCylinderRadius(34, 19)).toBeGreaterThan(100)
    expect(wrapIndex(-1, 12)).toBe(11)
    expect(wrapIndex(13, 12)).toBe(1)
    expect(parseTimeToMin('24:00')).toBe(1440)
    expect(parseTimeToMin('24:05')).toBeNull()
    expect(parseTimeToMin('07:30')).toBe(450)
    expect(formatMinToTime(1440)).toBe('24:00')
    expect(formatMinToTime(450)).toBe('07:30')
  })
})

describe('RewindUndo 50% restore/commit FSM & film kinematics', () => {
  it('restores strictly below 50% and commits at or above 50%', () => {
    expect(decideRewindRelease(0)).toBe('restore')
    expect(decideRewindRelease(0.499)).toBe('restore')
    expect(decideRewindRelease(0.5)).toBe('commit')
    expect(decideRewindRelease(0.85)).toBe('commit')
    expect(decideRewindRelease(1)).toBe('commit')
  })

  it('evaluates monotonic deletion film endpoints cleanly', () => {
    const start = rewindFilmFrame(0)
    const end = rewindFilmFrame(1)
    expect(start).toEqual({ tx: 0, rotDeg: 0, opacity: 1, heightRatio: 1 })
    expect(end.tx).toBe(70)
    expect(end.rotDeg).toBe(6)
    expect(end.opacity).toBe(0)
    expect(end.heightRatio).toBe(0)
  })
})

describe('BudgetGauge thresholds & tapered ticks', () => {
  it('classifies normal, warning (amber), and overrun (red) states', () => {
    expect(classifyBudgetTone(0)).toBe('normal')
    expect(classifyBudgetTone(89.9)).toBe('normal')
    expect(classifyBudgetTone(90)).toBe('warning')
    expect(classifyBudgetTone(100)).toBe('warning')
    expect(classifyBudgetTone(100.1)).toBe('overrun')
    expect(classifyBudgetTone(80, 80)).toBe('warning')
  })

  it('generates tapered radial tick segments within the 220-degree arc', () => {
    const ticks0 = buildBudgetTicks(0)
    const ticks75 = buildBudgetTicks(75)
    expect(ticks0.length).toBeGreaterThan(0)
    expect(ticks75.length).toBeGreaterThan(ticks0.length)
    // Last tick at tip has maximum intensity k ~ 1
    expect(ticks75[ticks75.length - 1].k).toBeGreaterThan(0.95)
  })
})

describe('SnoozePicker non-linear 4-zone ruler, snapping & night shading', () => {
  const refNow = new Date(2026, 11, 29, 14, 20, 0) // Tue Dec 29 2026 14:20

  it('maps hours <-> ruler X bijectively with concave Today expansion', () => {
    const zones = buildSnoozeZones(refNow)
    expect(zones).toHaveLength(4)
    expect(zones[0].toX).toBe(0.36)
    expect(zones[3].toH).toBe(168)

    for (const h of [0, 0.5, 1, 4, 12, 30, 72, 140, 168]) {
      const x = snoozeHoursToX(h, zones)
      const back = snoozeXToHours(x, zones)
      expect(back).toBeCloseTo(h, 2)
    }

    // Concave curve gives the first 1h more ruler room than the last 1h of Today
    const firstHourSpan = snoozeHoursToX(1, zones) - snoozeHoursToX(0, zones)
    const laterHourSpan = snoozeHoursToX(zones[0].toH, zones) - snoozeHoursToX(zones[0].toH - 1, zones)
    expect(firstHourSpan).toBeGreaterThan(laterHourSpan)
  })

  it('snaps by zone granularity (15m today, 30m tomorrow, 60m later) and flags night hours 22:00-07:00', () => {
    const zones = buildSnoozeZones(refNow)
    // 14:20 + 0.35h (21m -> 14:41) snaps to 14:45 (25m = 25/60h)
    const snappedToday = snapSnoozeHours(21 / 60, refNow, zones)
    expect(Math.round(snappedToday * 60)).toBe(25)

    // 14:20 + 8h = 22:20 -> night; 14:20 + 2h = 16:20 -> daytime
    expect(isSnoozeNight(2, refNow)).toBe(false)
    expect(isSnoozeNight(8, refNow)).toBe(true)
    expect(isSnoozeNight(14, refNow)).toBe(true) // 04:20
    expect(isSnoozeNight(18, refNow)).toBe(false) // 08:20

    expect(buildNightBands(refNow, zones).length).toBeGreaterThanOrEqual(6)
    expect(buildSnoozeSuggestions(refNow).length).toBeGreaterThanOrEqual(3)
    expect(formatSnoozeReadout(0.5, refNow)).toBe('30 分钟后')
  })
})

describe('SpotlightHint iris shrink-travel-expand geometry', () => {
  it('contracts to 45% at midpoint u=0.5 and matches endpoints at u=0 / u=1', () => {
    const from = { x: 10, y: 20, w: 100, h: 40, r: 10 }
    const to = { x: 210, y: 120, w: 100, h: 40, r: 10 }

    expect(interpolateSpotlightIris(from, to, 0)).toEqual(from)
    expect(interpolateSpotlightIris(from, to, 1)).toEqual(to)

    const mid = interpolateSpotlightIris(from, to, 0.5)
    expect(mid.w).toBeCloseTo(45, 3)
    expect(mid.h).toBeCloseTo(18, 3)
    expect(mid.x + mid.w / 2).toBeCloseTo(160, 3)
    expect(mid.y + mid.h / 2).toBeCloseTo(90, 3)

    const path = buildRoundedRectPath(10, 20, 80, 30, 999)
    expect(path).toContain('A15.00 15.00') // clamped to min(w/2, h/2) = 15
  })
})

describe('DawnSignal Fibonacci sphere & ElasticTabs continuous span interpolation', () => {
  it('builds unit-sphere Fibonacci dots and expands radius/alpha monotonically as reveal blooms 0 -> 1', () => {
    const dots = buildDawnSignalDots(120)
    expect(dots).toHaveLength(120)
    for (const d of dots) {
      const len = Math.hypot(d.a, d.b, d.c)
      expect(len).toBeCloseTo(1, 3)
      expect(d.j).toBeGreaterThanOrEqual(-0.5)
      expect(d.j).toBeLessThanOrEqual(0.5)
    }

    const hidden = projectDawnSignalDot(dots[40], {
      cx: 260,
      cy: 260,
      baseRadius: 190,
      turn: 0.4,
      tilt: 0.26,
      timeMs: 1200,
      reveal: 0
    })
    const bloomed = projectDawnSignalDot(dots[40], {
      cx: 260,
      cy: 260,
      baseRadius: 190,
      turn: 0.4,
      tilt: 0.26,
      timeMs: 1200,
      reveal: 1
    })
    expect(hidden.alpha).toBe(0)
    expect(bloomed.alpha).toBeGreaterThan(0.1)
    expect(Math.hypot(bloomed.x - 260, bloomed.y - 260)).toBeGreaterThan(
      Math.hypot(hidden.x - 260, hidden.y - 260)
    )
  })

  it('interpolates variable-width tabs smoothly and supports elastic overshoot past ends', () => {
    const rects = [
      { left: 0, width: 60 },
      { left: 60, width: 80 },
      { left: 140, width: 50 }
    ]
    expect(interpolateTabSpan(rects, 0)).toEqual({ left: 0, right: 60 })
    expect(interpolateTabSpan(rects, 1)).toEqual({ left: 60, right: 140 })
    expect(interpolateTabSpan(rects, 2)).toEqual({ left: 140, right: 190 })
    expect(interpolateTabSpan(rects, 0.5)).toEqual({ left: 30, right: 100 })

    const overLeft = interpolateTabSpan(rects, -0.3)
    expect(overLeft.left).toBeLessThan(0)
    const overRight = interpolateTabSpan(rects, 2.3)
    expect(overRight.right).toBeGreaterThan(190)
  })
})
