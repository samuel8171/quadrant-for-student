import { describe, expect, it } from 'vitest'
import {
  applySwipeCheckRange,
  computePrismLensState,
  DimSpring,
  evaluateDismissGesture,
  evaluateSwipeOutcome,
  project,
  rubber,
  selectBottomSheetDetent,
  Track,
  W7Spring
} from '../src/renderer/src/components/dawn/gesturePhysics'
import {
  formatDateKey,
  formatTimeMin,
  parsePlainWordsDate,
  parseZhNumber
} from '../src/renderer/src/components/dawn/plainWordsDateParser'
import {
  expandRepeatDates,
  nextRepeatDates,
  parseRepeatRule
} from '../src/renderer/src/components/dawn/repeatRuleParser'

// Reference date: Wednesday 2026-04-15 (ISO weekday = 3)
const REF = new Date(2026, 3, 15, 10, 0, 0)

describe('plainWordsDateParser', () => {
  it('parses Chinese numerals cleanly', () => {
    expect(parseZhNumber('零')).toBe(0)
    expect(parseZhNumber('两')).toBe(2)
    expect(parseZhNumber('十')).toBe(10)
    expect(parseZhNumber('十一')).toBe(11)
    expect(parseZhNumber('二十三')).toBe(23)
    expect(parseZhNumber('三十一')).toBe(31)
    expect(parseZhNumber('廿五')).toBe(25)
    expect(parseZhNumber('42')).toBe(42)
  })

  it('parses 今天 / 今晚 / 明天下午3点 / 后天早上8:30 / 大后天', () => {
    const today = parsePlainWordsDate('今天交作业', REF)
    expect(today.dateKey).toBe('2026-04-15')
    expect(today.timeMin).toBeNull()
    expect(today.spans).toEqual([{ start: 0, end: 2, text: '今天', kind: 'date' }])

    const tonight = parsePlainWordsDate('今晚看电影', REF)
    expect(tonight.dateKey).toBe('2026-04-15')
    expect(tonight.timeMin).toBe(20 * 60)

    const tmrPm = parsePlainWordsDate('明天下午3点 开产品评审', REF)
    expect(tmrPm.dateKey).toBe('2026-04-16')
    expect(tmrPm.timeMin).toBe(15 * 60)
    expect(tmrPm.time).toEqual([15, 0])
    expect(tmrPm.spans.map((s) => s.text)).toEqual(['明天', '下午3点'])
    expect(tmrPm.label).toContain('15:00')

    const dayAfter = parsePlainWordsDate('后天早上8:30 出发去机场', REF)
    expect(dayAfter.dateKey).toBe('2026-04-17')
    expect(dayAfter.timeMin).toBe(8 * 60 + 30)
    expect(dayAfter.spans.map((s) => s.text)).toEqual(['后天', '早上8:30'])

    const plus3 = parsePlainWordsDate('大后天下午两点半开会', REF)
    expect(plus3.dateKey).toBe('2026-04-18')
    expect(plus3.timeMin).toBe(14 * 60 + 30)
  })

  it('parses Chinese weekdays (下周五, 这周五, 周一) and N天后 / N周后', () => {
    // REF = Wed 2026-04-15 -> this Fri = 2026-04-17, next Fri = 2026-04-24
    const nextFri = parsePlainWordsDate('下周五提交周报', REF)
    expect(nextFri.dateKey).toBe('2026-04-24')
    expect(nextFri.spans[0].text).toBe('下周五')

    const thisFri = parsePlainWordsDate('本周五晚上7点半聚餐', REF)
    expect(thisFri.dateKey).toBe('2026-04-17')
    expect(thisFri.timeMin).toBe(19 * 60 + 30)

    // Bare "周一" on Wed -> upcoming Monday 2026-04-20
    const bareMon = parsePlainWordsDate('周一例会', REF)
    expect(bareMon.dateKey).toBe('2026-04-20')

    const inDays = parsePlainWordsDate('3天后复查', REF)
    expect(inDays.dateKey).toBe('2026-04-18')

    const inWeeks = parsePlainWordsDate('两周后上线', REF)
    expect(inWeeks.dateKey).toBe('2026-04-29')
  })

  it('parses explicit Chinese & ISO dates and rolls past M月D日 into next year', () => {
    const future = parsePlainWordsDate('5月1日去旅行', REF)
    expect(future.dateKey).toBe('2026-05-01')

    const past = parsePlainWordsDate('3月10号续费会员', REF)
    expect(past.dateKey).toBe('2027-03-10')

    const zhMonth = parsePlainWordsDate('十二月二十五日圣诞节', REF)
    expect(zhMonth.dateKey).toBe('2026-12-25')

    const iso = parsePlainWordsDate('截止 2026-09-01 18:45', REF)
    expect(iso.dateKey).toBe('2026-09-01')
    expect(iso.timeMin).toBe(18 * 60 + 45)
  })

  it('parses English natural-language date & time phrases', () => {
    const tmr = parsePlainWordsDate('Review deck tomorrow at 3:30 pm', REF)
    expect(tmr.dateKey).toBe('2026-04-16')
    expect(tmr.timeMin).toBe(15 * 60 + 30)
    expect(tmr.spans.map((s) => s.text)).toEqual(['tomorrow', 'at 3:30 pm'])

    const nextMon = parsePlainWordsDate('Sync next monday 9am', REF)
    expect(nextMon.dateKey).toBe('2026-04-20')
    expect(nextMon.timeMin).toBe(9 * 60)

    const in5 = parsePlainWordsDate('Follow up in 5 days at 14:15', REF)
    expect(in5.dateKey).toBe('2026-04-20')
    expect(in5.timeMin).toBe(14 * 60 + 15)

    const monthDay = parsePlainWordsDate('Launch on May 20th noon', REF)
    expect(monthDay.dateKey).toBe('2026-05-20')
    expect(monthDay.timeMin).toBe(12 * 60)

    const dayAfter = parsePlainWordsDate('Demo day after tomorrow', REF)
    expect(dayAfter.dateKey).toBe('2026-04-17')
  })

  it('returns null fields and empty spans for non-date text', () => {
    const plain = parsePlainWordsDate('整理笔记与设计规范', REF)
    expect(plain.dateKey).toBeNull()
    expect(plain.timeMin).toBeNull()
    expect(plain.spans).toEqual([])
    expect(plain.label).toBe('')
  })

  it('formats date keys and minutes accurately', () => {
    expect(formatDateKey(REF)).toBe('2026-04-15')
    expect(formatTimeMin(0)).toBe('00:00')
    expect(formatTimeMin(8 * 60 + 5)).toBe('08:05')
    expect(formatTimeMin(23 * 60 + 59)).toBe('23:59')
  })
})

describe('repeatRuleParser', () => {
  it('parses Chinese repeat rules: 每天 / 每周一三五 / 每2周 / 每月15号 / 每年 / 工作日', () => {
    const daily = parseRepeatRule('每天', REF)
    expect(daily).not.toBeNull()
    expect(daily!.freq).toBe('daily')
    expect(daily!.interval).toBe(1)
    expect(daily!.explanation).toContain('每天')

    const mwf = parseRepeatRule('每周一三五', REF)
    expect(mwf).not.toBeNull()
    expect(mwf!.freq).toBe('weekly')
    expect(mwf!.interval).toBe(1)
    expect(mwf!.weekdays).toEqual([1, 3, 5])
    expect(mwf!.explanation).toContain('周一')
    expect(mwf!.explanation).toContain('周五')

    const biweek = parseRepeatRule('每2周', REF)
    expect(biweek).not.toBeNull()
    expect(biweek!.freq).toBe('weekly')
    expect(biweek!.interval).toBe(2)

    const altTue = parseRepeatRule('隔周二上午9点', REF)
    expect(altTue).not.toBeNull()
    expect(altTue!.freq).toBe('weekly')
    expect(altTue!.interval).toBe(2)
    expect(altTue!.weekdays).toEqual([2])
    expect(altTue!.timeMin).toBe(9 * 60)

    const monthly = parseRepeatRule('每月15号', REF)
    expect(monthly).not.toBeNull()
    expect(monthly!.freq).toBe('monthly')
    expect(monthly!.interval).toBe(1)
    expect(monthly!.monthDay).toBe(15)

    const yearly = parseRepeatRule('每年5月1日', REF)
    expect(yearly).not.toBeNull()
    expect(yearly!.freq).toBe('yearly')
    expect(yearly!.interval).toBe(1)
    expect(yearly!.yearMonth).toBe(5)
    expect(yearly!.monthDay).toBe(1)

    const workdays = parseRepeatRule('工作日', REF)
    expect(workdays).not.toBeNull()
    expect(workdays!.freq).toBe('weekly')
    expect(workdays!.weekdays).toEqual([1, 2, 3, 4, 5])
    expect(workdays!.explanation).toContain('工作日')
  })

  it('parses English repeat rules, nth weekday, and until clauses', () => {
    const enDaily = parseRepeatRule('every 3 days', REF)
    expect(enDaily?.freq).toBe('daily')
    expect(enDaily?.interval).toBe(3)

    const enWeekly = parseRepeatRule('every other tuesday at 9am', REF)
    expect(enWeekly?.freq).toBe('weekly')
    expect(enWeekly?.interval).toBe(2)
    expect(enWeekly?.weekdays).toEqual([2])
    expect(enWeekly?.timeMin).toBe(9 * 60)

    const lastFri = parseRepeatRule('每月最后一个周五', REF)
    expect(lastFri?.freq).toBe('monthly')
    expect(lastFri?.nthWeekday).toEqual({ nth: -1, weekday: 5 })

    const withUntil = parseRepeatRule('每周一三五 直到2026-04-22', REF)
    expect(withUntil?.until).toBe('2026-04-22')
    expect(withUntil?.explanation).toContain('2026-04-22')

    expect(parseRepeatRule('买牛奶', REF)).toBeNull()
  })

  it('expands repeat dates accurately across daily, weekly, monthly, yearly, and until bounds', () => {
    // Daily every 2 days
    const daily2 = expandRepeatDates({ freq: 'daily', interval: 2 }, '2026-04-01', '2026-04-01', '2026-04-07')
    expect(daily2).toEqual(['2026-04-01', '2026-04-03', '2026-04-05', '2026-04-07'])

    // Weekly Mon/Wed/Fri with interval=1
    const mwf = expandRepeatDates(
      { freq: 'weekly', interval: 1, weekdays: [1, 3, 5] },
      '2026-04-13', // Mon
      '2026-04-13',
      '2026-04-20'
    )
    expect(mwf).toEqual(['2026-04-13', '2026-04-15', '2026-04-17', '2026-04-20'])

    // Biweekly Tuesday (interval = 2)
    const biTue = expandRepeatDates(
      { freq: 'weekly', interval: 2, weekdays: [2] },
      '2026-04-14', // Tue
      '2026-04-13',
      '2026-05-05'
    )
    expect(biTue).toEqual(['2026-04-14', '2026-04-28'])

    // Monthly 31st clamps to Feb 28 in non-leap year 2026
    const monthEnd = expandRepeatDates(
      { freq: 'monthly', interval: 1, monthDay: 31 },
      '2026-01-31',
      '2026-01-01',
      '2026-04-30'
    )
    expect(monthEnd).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])

    // Monthly last Friday
    const lastFridays = expandRepeatDates(
      { freq: 'monthly', interval: 1, nthWeekday: { nth: -1, weekday: 5 } },
      '2026-04-01',
      '2026-04-01',
      '2026-06-30'
    )
    expect(lastFridays).toEqual(['2026-04-24', '2026-05-29', '2026-06-26'])

    // Respects until cutoff
    const cut = expandRepeatDates(
      { freq: 'daily', interval: 1, until: '2026-04-03' },
      '2026-04-01',
      '2026-04-01',
      '2026-04-10'
    )
    expect(cut).toEqual(['2026-04-01', '2026-04-02', '2026-04-03'])

    // Yearly
    const yearly = expandRepeatDates(
      { freq: 'yearly', interval: 1, yearMonth: 5, monthDay: 1 },
      '2026-05-01',
      '2026-01-01',
      '2028-12-31'
    )
    expect(yearly).toEqual(['2026-05-01', '2027-05-01', '2028-05-01'])

    // nextRepeatDates helper
    const next3 = nextRepeatDates({ freq: 'weekly', interval: 1, weekdays: [1, 3, 5] }, '2026-04-15', 3)
    expect(next3).toEqual(['2026-04-15', '2026-04-17', '2026-04-20'])
  })
})

describe('gesturePhysics math & springs', () => {
  it('applies rubber-band resistance outside [lo, hi] and identity inside', () => {
    expect(rubber(50, 20, 100)).toBe(50)
    expect(rubber(20, 20, 100)).toBe(20)
    expect(rubber(100, 20, 100)).toBe(100)

    const below = rubber(0, 20, 100, 0.35)
    expect(below).toBeLessThan(20)
    expect(below).toBeGreaterThan(0) // strongly resisted

    const above = rubber(160, 20, 100, 0.35)
    expect(above).toBeGreaterThan(100)
    expect(above).toBeLessThan(160)
    expect(rubber(240, 20, 100, 0.35)).toBeGreaterThan(above) // monotonic
  })

  it('computes 160ms deceleration projection', () => {
    expect(project(1000)).toBeCloseTo(160, 5)
    expect(project(-500)).toBeCloseTo(-80, 5)
    expect(project(0)).toBe(0)
  })

  it('settles DimSpring and W7Spring to target and snaps under reduced motion', () => {
    const dim = new DimSpring(0, [260, 24])
    dim.set(100)
    let active = true
    for (let i = 0; i < 120 && active; i++) {
      active = dim.step(1 / 60, false)
    }
    expect(active).toBe(false)
    expect(dim.x).toBe(100)
    expect(dim.v).toBe(0)

    const dimReduced = new DimSpring(0, [150, 15])
    dimReduced.set(200)
    expect(dimReduced.step(1 / 60, true)).toBe(false)
    expect(dimReduced.x).toBe(200)

    const w7 = new W7Spring(0, 0.25, 0.9)
    w7.to(1)
    let w7Active = true
    for (let i = 0; i < 120 && w7Active; i++) {
      w7Active = w7.step(1 / 60, false)
    }
    expect(w7Active).toBe(false)
    expect(w7.x).toBe(1)
  })

  it('estimates velocity from Track over 80ms lookback window', () => {
    const tr = new Track()
    tr.reset(0, 0, 1.0)
    tr.add(20, 0, 1.02)
    tr.add(60, 0, 1.06)
    const v = tr.vel()
    // 60px over 0.06s = 1000 px/s
    expect(v.x).toBeCloseTo(1000, 1)
    expect(v.y).toBe(0)
  })

  it('selects BottomSheet10 detents using velocity projection', () => {
    const detents = [180, 400, 680] as const
    // Resting near half -> half
    expect(selectBottomSheetDetent(390, 0, detents)).toEqual({ index: 1, height: 400 })
    // Upward flick (negative vy) from peek jumps toward half/full
    expect(selectBottomSheetDetent(220, -1400, detents)).toEqual({ index: 1, height: 400 })
    expect(selectBottomSheetDetent(420, -1500, detents)).toEqual({ index: 2, height: 680 })
    // Downward flick (positive vy) from full drops to half
    expect(selectBottomSheetDetent(640, 1400, detents)).toEqual({ index: 1, height: 400 })
  })

  it('evaluates SwipeActions open, full-pull delete, and right-swipe outcomes', () => {
    const base = {
      openLeftWidth: 140,
      fullLeftThreshold: 220,
      canFullLeft: true,
      openRightWidth: 80,
      hasRightActions: true
    }

    // Small drag closes
    expect(evaluateSwipeOutcome({ ...base, offsetX: -30, velocityX: 0 })).toBe('closed')
    // Past half openLeftWidth opens left actions
    expect(evaluateSwipeOutcome({ ...base, offsetX: -90, velocityX: 0 })).toBe('open-left')
    // Fast left flick opens even with shorter drag
    expect(evaluateSwipeOutcome({ ...base, offsetX: -20, velocityX: -500 })).toBe('open-left')
    // Past full-pull threshold triggers full-left destructive action
    expect(evaluateSwipeOutcome({ ...base, offsetX: -230, velocityX: -100 })).toBe('full-left')
    // Disabled fullSwipe falls back to open-left
    expect(evaluateSwipeOutcome({ ...base, canFullLeft: false, offsetX: -240, velocityX: -100 })).toBe('open-left')
    // Right swipe past half opens leading actions
    expect(evaluateSwipeOutcome({ ...base, offsetX: 50, velocityX: 0 })).toBe('open-right')
    // Right swipe without leftActions stays closed
    expect(evaluateSwipeOutcome({ ...base, hasRightActions: false, offsetX: 70, velocityX: 400 })).toBe('closed')
  })

  it('evaluates pull-to-dismiss thresholds', () => {
    expect(evaluateDismissGesture(120, 0, 100, 320)).toBe(true)
    expect(evaluateDismissGesture(40, 420, 100, 320)).toBe(true)
    expect(evaluateDismissGesture(40, 100, 100, 320)).toBe(false)
    expect(evaluateDismissGesture(5, 500, 100, 320)).toBe(false)
  })

  it('computes PrismDock optical magnification and counter-translation', () => {
    // 5 slots of 60px width, padLeft = 6, pointer centered on slot 2 (index 2 -> center at 6 + 2.5*60 = 156)
    const st = computePrismLensState(156, 6, 60, 5)
    expect(st.continuousIndex).toBeCloseTo(2, 5)
    expect(st.snapIndex).toBe(2)
    expect(st.lensTranslateX).toBeCloseTo(120, 5)
    expect(st.counterTranslateX).toBeCloseTo(-120, 5)
    expect(st.scales[2]).toBeCloseTo(1.2, 5)
    expect(st.scales[1]).toBeCloseTo(1.0, 5)
    expect(st.scales[3]).toBeCloseTo(1.0, 5)

    // Midpoint between slot 1 and slot 2 -> both get 1.1x scale
    const mid = computePrismLensState(126, 6, 60, 5)
    expect(mid.continuousIndex).toBeCloseTo(1.5, 5)
    expect(mid.scales[1]).toBeCloseTo(1.1, 5)
    expect(mid.scales[2]).toBeCloseTo(1.1, 5)
  })

  it('paints SwipeCheck range and cleanly restores original states on backtrack', () => {
    const orig = [true, false, false, true, false]
    // Start on index 1 (false -> target true), sweep down to index 3
    const down = applySwipeCheckRange(orig, 1, 3, true)
    expect(down).toEqual([true, true, true, true, false])
    // Sweep back up to index 2 -> index 3 restores to its orig (true), index 4 stays false
    const back = applySwipeCheckRange(orig, 1, 2, true)
    expect(back).toEqual([true, true, true, true, false])
    // Start on index 0 (true -> target false), sweep down to index 3, then back to 1
    const deselectDown = applySwipeCheckRange(orig, 0, 3, false)
    expect(deselectDown).toEqual([false, false, false, false, false])
    const deselectBack = applySwipeCheckRange(orig, 0, 1, false)
    expect(deselectBack).toEqual([false, false, false, true, false])
  })
})
