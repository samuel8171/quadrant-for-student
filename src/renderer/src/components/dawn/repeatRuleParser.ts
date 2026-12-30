/**
 * Adapted from DawnUI (repeat-rule & lib/read2: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/repeat-rule.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

import { formatDateKey, formatTimeMin, parseDateKey, parseZhNumber } from './plainWordsDateParser'

export type RepeatFreq = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface ParsedRepeatRule {
  freq: RepeatFreq
  /** Positive integer interval >= 1 */
  interval: number
  /** ISO weekdays 1=Mon .. 7=Sun (for weekly rules) */
  weekdays?: number[]
  /** Day of month 1..31 (for monthly/yearly rules) */
  monthDay?: number
  /** Optional nth weekday of month (1..4 or -1 for last) */
  nthWeekday?: { nth: number; weekday: number }
  /** Optional month 1..12 (for yearly rules) */
  yearMonth?: number
  /** Optional inclusive end date key 'YYYY-MM-DD' */
  until?: string
  /** Optional parsed time of day in minutes (0..1439) */
  timeMin?: number
  /** Concise label suitable for pills/badges */
  label: string
  /** Clear plain-Chinese explanation string */
  explanation: string
}

const ZH_WD: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  日: 7,
  天: 7
}

const EN_WD: Record<string, number> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7
}

const WD_NAMES_ZH: Record<number, string> = {
  1: '周一',
  2: '周二',
  3: '周三',
  4: '周四',
  5: '周五',
  6: '周六',
  7: '周日'
}

const WD_SHORT_ZH: Record<number, string> = {
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
  7: '日'
}

function normalizeInput(text: string): string {
  return text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/：/g, ':')
    .replace(/＋/g, '+')
    .trim()
}

function isoWeekday(d: Date): number {
  const g = d.getDay()
  return g === 0 ? 7 : g
}

function mondayOf(d: Date): Date {
  const iso = isoWeekday(d)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (iso - 1))
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate()
}

function extractTimeMin(norm: string): number | undefined {
  // ZH: (上午|早上|中午|下午|晚上)?H[点时](半|M分?)? or H:MM
  const zh = /(凌晨|早上|清晨|上午|中午|下午|傍晚|晚上)?(\d{1,2}|[一二两三四五六七八九十]{1,3})(?:[点时](半|(\d{1,2}|[一二三四五六七八九十]{1,3})分?)?|:(\d{2}))/.exec(
    norm
  )
  if (zh) {
    const period = zh[1] ?? ''
    let h = parseZhNumber(zh[2])
    if (h !== null) {
      let min = 0
      if (zh[5] !== undefined) min = Number(zh[5])
      else if (zh[3] === '半') min = 30
      else if (zh[4]) min = parseZhNumber(zh[4]) ?? 0
      if ((period === '下午' || period === '傍晚' || period === '晚上') && h < 12) h += 12
      else if (period === '中午' && h >= 1 && h < 6) h += 12
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return h * 60 + min
    }
  }
  // EN: at 9am / 9:30 pm
  const en = /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(norm)
  if (en) {
    let h = Number(en[1])
    const min = en[2] ? Number(en[2]) : 0
    const ap = en[3].toLowerCase()
    if (h >= 1 && h <= 12 && min >= 0 && min <= 59) {
      if (ap === 'pm' && h < 12) h += 12
      if (ap === 'am' && h === 12) h = 0
      return h * 60 + min
    }
  }
  const en24 = /\b(?:at\s+)(\d{1,2}):(\d{2})\b/i.exec(norm)
  if (en24) {
    const h = Number(en24[1])
    const min = Number(en24[2])
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return h * 60 + min
  }
  return undefined
}

function extractUntil(norm: string, refYear: number): string | undefined {
  // 直到2026-12-31 / until 2026-12-31 / 截至2026年12月31日 / 到12月31日
  const iso = /(?:直到|截至|至|到|until\s+)(\d{4})[-/](\d{1,2})[-/](\d{1,2})/i.exec(norm)
  if (iso) {
    const y = Number(iso[1])
    const mo = Number(iso[2])
    const day = Number(iso[3])
    const d = new Date(y, mo - 1, day)
    if (d.getFullYear() === y && d.getMonth() === mo - 1 && d.getDate() === day) {
      return formatDateKey(d)
    }
  }
  const zh = /(?:直到|截至|至|到)(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]/.exec(norm)
  if (zh) {
    const y = zh[1] ? Number(zh[1]) : refYear
    const mo = Number(zh[2])
    const day = Number(zh[3])
    const d = new Date(y, mo - 1, day)
    if (d.getFullYear() === y && d.getMonth() === mo - 1 && d.getDate() === day) {
      return formatDateKey(d)
    }
  }
  return undefined
}

function extractWeekdays(norm: string): number[] {
  const found = new Set<number>()

  // Chinese sequences like: 每周一三五, 周一、三、五, 星期二和四, 礼拜六日, 隔周二
  const zhSeqRe = /(?:周|星期|礼拜)([一二三四五六日天](?:[、,，和及与\s]*[一二三四五六日天])*)/g
  let m: RegExpExecArray | null
  while ((m = zhSeqRe.exec(norm)) !== null) {
    for (const ch of m[1]) {
      const wd = ZH_WD[ch]
      if (wd) found.add(wd)
    }
  }

  // English weekdays: mon, wed, fri / tuesday and thursday
  const enRe = /\b(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thur|thu|friday|fri|saturday|sat|sunday|sun)s?\b/gi
  while ((m = enRe.exec(norm)) !== null) {
    const wd = EN_WD[m[1].toLowerCase().slice(0, 3)]
    if (wd) found.add(wd)
  }

  return Array.from(found).sort((a, b) => a - b)
}

export function formatRepeatRuleText(
  rule: Pick<ParsedRepeatRule, 'freq' | 'interval' | 'weekdays' | 'monthDay' | 'nthWeekday' | 'yearMonth' | 'until' | 'timeMin'>
): { label: string; explanation: string } {
  const timeSuffix = rule.timeMin !== undefined ? ` ${formatTimeMin(rule.timeMin)}` : ''
  const untilSuffix = rule.until ? `，截至 ${rule.until}` : ''

  if (rule.freq === 'daily') {
    const label = rule.interval === 1 ? `每天${timeSuffix}` : `每 ${rule.interval} 天${timeSuffix}`
    const explanation =
      rule.interval === 1
        ? `每天重复一次${timeSuffix ? `（${formatTimeMin(rule.timeMin!)}）` : ''}${untilSuffix}`
        : `每隔 ${rule.interval} 天重复一次${timeSuffix ? `（${formatTimeMin(rule.timeMin!)}）` : ''}${untilSuffix}`
    return { label, explanation }
  }

  if (rule.freq === 'weekly') {
    const wds = rule.weekdays && rule.weekdays.length > 0 ? rule.weekdays : []
    const isWorkdays =
      rule.interval === 1 &&
      wds.length === 5 &&
      wds[0] === 1 &&
      wds[1] === 2 &&
      wds[2] === 3 &&
      wds[3] === 4 &&
      wds[4] === 5
    const isWeekends = rule.interval === 1 && wds.length === 2 && wds[0] === 6 && wds[1] === 7

    if (isWorkdays) {
      return {
        label: `每个工作日${timeSuffix}`,
        explanation: `每周一至周五（工作日）重复${timeSuffix ? `，${formatTimeMin(rule.timeMin!)}` : ''}${untilSuffix}`
      }
    }
    if (isWeekends) {
      return {
        label: `每周末${timeSuffix}`,
        explanation: `每周六、周日重复${timeSuffix ? `，${formatTimeMin(rule.timeMin!)}` : ''}${untilSuffix}`
      }
    }

    const prefix = rule.interval === 1 ? '每周' : rule.interval === 2 ? '每 2 周' : `每 ${rule.interval} 周`
    if (wds.length === 0) {
      return {
        label: `${prefix}${timeSuffix}`,
        explanation: `${prefix}重复一次${timeSuffix ? `，${formatTimeMin(rule.timeMin!)}` : ''}${untilSuffix}`
      }
    }
    const shortList = wds.map((d) => WD_SHORT_ZH[d]).join('、')
    const fullList = wds.map((d) => WD_NAMES_ZH[d]).join('、')
    return {
      label: `${prefix}${shortList}${timeSuffix}`,
      explanation: `${prefix}的${fullList}重复${timeSuffix ? `（${formatTimeMin(rule.timeMin!)}）` : ''}${untilSuffix}`
    }
  }

  if (rule.freq === 'monthly') {
    const prefix = rule.interval === 1 ? '每月' : `每 ${rule.interval} 个月`
    if (rule.nthWeekday) {
      const nthText =
        rule.nthWeekday.nth === -1
          ? '最后一个'
          : `第 ${rule.nthWeekday.nth} 个`
      const wdName = WD_NAMES_ZH[rule.nthWeekday.weekday]
      return {
        label: `${prefix}${nthText}${wdName}${timeSuffix}`,
        explanation: `${prefix}的${nthText}${wdName}重复${timeSuffix ? `（${formatTimeMin(rule.timeMin!)}）` : ''}${untilSuffix}`
      }
    }
    const dayStr = rule.monthDay ? `${rule.monthDay}日` : ''
    return {
      label: `${prefix}${dayStr}${timeSuffix}`,
      explanation: `${prefix}${dayStr ? ` ${dayStr}` : ''}重复一次${timeSuffix ? `（${formatTimeMin(rule.timeMin!)}）` : ''}${untilSuffix}`
    }
  }

  // yearly
  const prefix = rule.interval === 1 ? '每年' : `每 ${rule.interval} 年`
  const mdStr = rule.yearMonth && rule.monthDay ? `${rule.yearMonth}月${rule.monthDay}日` : ''
  return {
    label: `${prefix}${mdStr}${timeSuffix}`,
    explanation: `${prefix}${mdStr ? ` ${mdStr}` : ''}重复一次${timeSuffix ? `（${formatTimeMin(rule.timeMin!)}）` : ''}${untilSuffix}`
  }
}

/**
 * Pure Chinese + English natural-language repeat rule parser.
 * Returns null if the input does not express a recognizable repeat rule.
 */
export function parseRepeatRule(text: string, refDate: Date = new Date()): ParsedRepeatRule | null {
  const norm = normalizeInput(text)
  if (!norm) return null
  const lower = norm.toLowerCase()

  const timeMin = extractTimeMin(norm)
  const until = extractUntil(norm, refDate.getFullYear())

  const build = (
    base: Omit<ParsedRepeatRule, 'label' | 'explanation' | 'timeMin' | 'until'>
  ): ParsedRepeatRule => {
    const withExtras = {
      ...base,
      ...(until ? { until } : {}),
      ...(timeMin !== undefined ? { timeMin } : {})
    }
    const { label, explanation } = formatRepeatRuleText(withExtras)
    return { ...withExtras, label, explanation }
  }

  // 1. Workdays / Weekends
  if (/(?:每(?:个|天)?\s*)?工作日|\b(?:every\s+)?weekdays?\b/.test(lower)) {
    return build({ freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] })
  }
  if (/(?:每(?:个)?\s*)?周末|\b(?:every\s+)?weekends?\b/.test(lower)) {
    return build({ freq: 'weekly', interval: 1, weekdays: [6, 7] })
  }

  // 2. Yearly: 每年 / 每N年 / yearly / annually / every N years
  {
    const mZh = /每(?:隔)?\s*(\d{1,2}|[一二两三四五六七八九十])?\s*年(?:(\d{1,2})月(\d{1,2})[日号])?/.exec(norm)
    const mEn = /\b(?:yearly|annually|every\s+(?:(\d{1,2})\s+)?years?)\b/i.exec(norm)
    if (mZh) {
      const interval = mZh[1] ? Math.max(1, parseZhNumber(mZh[1]) ?? 1) : 1
      const yearMonth = mZh[2] ? Number(mZh[2]) : undefined
      const monthDay = mZh[3] ? Number(mZh[3]) : undefined
      return build({
        freq: 'yearly',
        interval,
        ...(yearMonth && yearMonth >= 1 && yearMonth <= 12 ? { yearMonth } : {}),
        ...(monthDay && monthDay >= 1 && monthDay <= 31 ? { monthDay } : {})
      })
    }
    if (mEn) {
      const interval = mEn[1] ? Math.max(1, Number(mEn[1])) : 1
      return build({ freq: 'yearly', interval })
    }
  }

  // 3. Monthly nth weekday: 每月最后一个周五 / first monday of every month
  {
    const mZhNth = /每(?:隔\s*(\d{1,2}|[一二两三四五六])\s*个?|(\d{1,2}|[一二两三四五六])个?)?月(?:的)?第?(最后一|最后|[一二三四1-4])个?(?:周|星期|礼拜)([一二三四五六日天])/.exec(
      norm
    )
    if (mZhNth) {
      const intervalRaw = mZhNth[1] || mZhNth[2]
      const interval = intervalRaw ? Math.max(1, parseZhNumber(intervalRaw) ?? 1) : 1
      const ordStr = mZhNth[3]
      const nth = ordStr.startsWith('最后') ? -1 : parseZhNumber(ordStr) ?? 1
      const weekday = ZH_WD[mZhNth[4]]
      if (weekday) {
        return build({ freq: 'monthly', interval, nthWeekday: { nth, weekday } })
      }
    }

    const mEnNth = /\b(first|1st|second|2nd|third|3rd|fourth|4th|last)\s+(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thur|thu|friday|fri|saturday|sat|sunday|sun)\s+(?:of\s+)?(?:every|each)\s+(?:(\d{1,2})\s+)?months?\b/i.exec(
      norm
    )
    if (mEnNth) {
      const ordMap: Record<string, number> = {
        first: 1,
        '1st': 1,
        second: 2,
        '2nd': 2,
        third: 3,
        '3rd': 3,
        fourth: 4,
        '4th': 4,
        last: -1
      }
      const nth = ordMap[mEnNth[1].toLowerCase()]
      const weekday = EN_WD[mEnNth[2].toLowerCase().slice(0, 3)]
      const interval = mEnNth[3] ? Math.max(1, Number(mEnNth[3])) : 1
      if (nth && weekday) {
        return build({ freq: 'monthly', interval, nthWeekday: { nth, weekday } })
      }
    }
  }

  // 4. Monthly by day: 每月15号 / 每2个月1日 / 每月最后一天 / monthly / every month on the 15th
  {
    const mZh = /每(?:隔\s*(\d{1,2}|[一二两三四五六七八九十])|(\d{1,2}|[一二两三四五六七八九十]))?个?月(?:的)?(?:(最后一天)|(\d{1,2}|[一二三四五六七八九十廿]{1,3})[日号])?/.exec(
      norm
    )
    if (mZh) {
      const intervalRaw = mZh[1] || mZh[2]
      const interval = intervalRaw ? Math.max(1, parseZhNumber(intervalRaw) ?? 1) : 1
      let monthDay: number | undefined
      if (mZh[3]) {
        monthDay = 31
      } else if (mZh[4]) {
        const parsed = parseZhNumber(mZh[4])
        if (parsed !== null && parsed >= 1 && parsed <= 31) monthDay = parsed
      }
      return build({ freq: 'monthly', interval, ...(monthDay !== undefined ? { monthDay } : {}) })
    }

    const mEn = /\b(?:monthly|every\s+(?:(\d{1,2})\s+)?months?)(?:\s+on\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?)?\b/i.exec(
      norm
    )
    if (mEn) {
      const interval = mEn[1] ? Math.max(1, Number(mEn[1])) : 1
      const monthDay = mEn[2] ? Math.min(31, Math.max(1, Number(mEn[2]))) : undefined
      return build({ freq: 'monthly', interval, ...(monthDay !== undefined ? { monthDay } : {}) })
    }
  }

  // 5. Daily: 每天 / 每日 / 隔天 / 每N天 / daily / every day / every N days
  {
    if (/隔天|每隔一天|every\s+other\s+day/i.test(norm)) {
      return build({ freq: 'daily', interval: 2 })
    }
    const mZhN = /每(?:隔)?\s*(\d{1,3}|[一二两三四五六七八九十]{1,3})\s*[天日]/.exec(norm)
    if (mZhN) {
      const n = parseZhNumber(mZhN[1])
      if (n !== null && n >= 1) return build({ freq: 'daily', interval: n })
    }
    const mEnN = /\bevery\s+(\d{1,3})\s+days?\b/i.exec(norm)
    if (mEnN) {
      const n = Number(mEnN[1])
      if (n >= 1) return build({ freq: 'daily', interval: n })
    }
    if (/每[天日]|\b(?:daily|every\s*day)\b/i.test(norm)) {
      return build({ freq: 'daily', interval: 1 })
    }
  }

  // 6. Weekly: 每周 / 每2周 / 隔周 / 双周 / 每周一三五 / every 2 weeks / biweekly / every other tue
  {
    const weekdays = extractWeekdays(norm)
    let interval = 1
    let explicitWeekly = false

    if (/隔周|每隔一周|双周|\b(?:biweekly|fortnightly|every\s+other\s+week|every\s+other\s+(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)\b/i.test(norm)) {
      interval = 2
      explicitWeekly = true
    } else if (/\bevery\s+third\b/i.test(norm)) {
      interval = 3
      explicitWeekly = true
    } else {
      const mZhW = /每(?:隔)?\s*(\d{1,2}|[一二两三四五六七八九十])?\s*(?:个)?(?:周|星期|礼拜)/.exec(norm)
      const mEnW = /\b(?:weekly|every\s+(?:(\d{1,2})\s+)?weeks?)\b/i.exec(norm)
      if (mZhW) {
        explicitWeekly = true
        if (mZhW[1]) {
          interval = Math.max(1, parseZhNumber(mZhW[1]) ?? 1)
        }
      } else if (mEnW) {
        explicitWeekly = true
        if (mEnW[1]) {
          interval = Math.max(1, Number(mEnW[1]))
        }
      }
    }

    if (explicitWeekly || weekdays.length > 0) {
      return build({
        freq: 'weekly',
        interval,
        ...(weekdays.length > 0 ? { weekdays } : {})
      })
    }
  }

  return null
}

/**
 * Expands a repeat rule into sorted `'YYYY-MM-DD'` date keys within `[rangeStart, rangeEnd]`,
 * starting on or after `startDate` and stopping on or before `rule.until`.
 */
export function expandRepeatDates(
  rule: Pick<ParsedRepeatRule, 'freq' | 'interval' | 'weekdays' | 'monthDay' | 'nthWeekday' | 'yearMonth' | 'until'>,
  startDate: string,
  rangeStart: string,
  rangeEnd: string
): string[] {
  const start = parseDateKey(startDate)
  const rStart = parseDateKey(rangeStart)
  const rEnd = parseDateKey(rangeEnd)
  if (!start || !rStart || !rEnd) return []

  const untilDate = rule.until ? parseDateKey(rule.until) : null
  const effectiveEnd = untilDate && untilDate.getTime() < rEnd.getTime() ? untilDate : rEnd
  const effectiveStart = start.getTime() > rStart.getTime() ? start : rStart
  if (effectiveStart.getTime() > effectiveEnd.getTime()) return []

  const interval = Math.max(1, Math.floor(rule.interval || 1))
  const results: string[] = []

  // Guard against absurdly huge ranges (cap at 4000 days ~ 11 years)
  const startDayNum = Math.floor(Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()) / 86400000)
  const effStartNum = Math.floor(Date.UTC(effectiveStart.getFullYear(), effectiveStart.getMonth(), effectiveStart.getDate()) / 86400000)
  const effEndNum = Math.floor(Date.UTC(effectiveEnd.getFullYear(), effectiveEnd.getMonth(), effectiveEnd.getDate()) / 86400000)
  const maxSpan = Math.min(effEndNum, effStartNum + 4000)

  if (rule.freq === 'daily') {
    const offset = effStartNum - startDayNum
    const rem = ((offset % interval) + interval) % interval
    const first = rem === 0 ? effStartNum : effStartNum + (interval - rem)
    for (let dn = first; dn <= maxSpan; dn += interval) {
      const d = new Date(dn * 86400000)
      results.push(formatDateKey(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())))
    }
    return results
  }

  if (rule.freq === 'weekly') {
    const targetWeekdays =
      rule.weekdays && rule.weekdays.length > 0 ? new Set(rule.weekdays) : new Set([isoWeekday(start)])
    const startMon = mondayOf(start)
    const startMonNum = Math.floor(Date.UTC(startMon.getFullYear(), startMon.getMonth(), startMon.getDate()) / 86400000)

    for (let dn = effStartNum; dn <= maxSpan; dn++) {
      const utc = new Date(dn * 86400000)
      const local = new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate())
      const wd = isoWeekday(local)
      if (!targetWeekdays.has(wd)) continue
      const curMon = mondayOf(local)
      const curMonNum = Math.floor(Date.UTC(curMon.getFullYear(), curMon.getMonth(), curMon.getDate()) / 86400000)
      const weekDiff = Math.round((curMonNum - startMonNum) / 7)
      if (weekDiff >= 0 && weekDiff % interval === 0) {
        results.push(formatDateKey(local))
      }
    }
    return results
  }

  if (rule.freq === 'monthly') {
    const startMonthIndex = start.getFullYear() * 12 + start.getMonth()
    const effStartMonthIndex = effectiveStart.getFullYear() * 12 + effectiveStart.getMonth()
    const effEndMonthIndex = effectiveEnd.getFullYear() * 12 + effectiveEnd.getMonth()
    const targetDay = rule.monthDay ?? start.getDate()

    for (let mi = effStartMonthIndex; mi <= effEndMonthIndex; mi++) {
      const diff = mi - startMonthIndex
      if (diff < 0 || diff % interval !== 0) continue
      const y = Math.floor(mi / 12)
      const m1 = (mi % 12) + 1
      const dim = daysInMonth(y, m1)
      let candidate: Date | null = null

      if (rule.nthWeekday) {
        const { nth, weekday } = rule.nthWeekday
        if (nth === -1) {
          for (let day = dim; day >= dim - 6; day--) {
            const d = new Date(y, m1 - 1, day)
            if (isoWeekday(d) === weekday) {
              candidate = d
              break
            }
          }
        } else {
          let count = 0
          for (let day = 1; day <= dim; day++) {
            const d = new Date(y, m1 - 1, day)
            if (isoWeekday(d) === weekday) {
              count++
              if (count === nth) {
                candidate = d
                break
              }
            }
          }
        }
      } else {
        const clampedDay = Math.min(targetDay, dim)
        candidate = new Date(y, m1 - 1, clampedDay)
      }

      if (
        candidate &&
        candidate.getTime() >= effectiveStart.getTime() &&
        candidate.getTime() <= effectiveEnd.getTime()
      ) {
        results.push(formatDateKey(candidate))
      }
    }
    return results
  }

  // yearly
  const targetMonth = rule.yearMonth ?? start.getMonth() + 1
  const targetDay = rule.monthDay ?? start.getDate()
  for (let y = effectiveStart.getFullYear(); y <= effectiveEnd.getFullYear(); y++) {
    const diff = y - start.getFullYear()
    if (diff < 0 || diff % interval !== 0) continue
    const dim = daysInMonth(y, targetMonth)
    const candidate = new Date(y, targetMonth - 1, Math.min(targetDay, dim))
    if (candidate.getTime() >= effectiveStart.getTime() && candidate.getTime() <= effectiveEnd.getTime()) {
      results.push(formatDateKey(candidate))
    }
  }
  return results
}

/**
 * Convenience helper returning the next `count` occurrence date keys on/after `fromDate`.
 */
export function nextRepeatDates(
  rule: Pick<ParsedRepeatRule, 'freq' | 'interval' | 'weekdays' | 'monthDay' | 'nthWeekday' | 'yearMonth' | 'until'>,
  fromDate: string,
  count: number
): string[] {
  const base = parseDateKey(fromDate)
  if (!base || count <= 0) return []
  const spanDays = rule.freq === 'yearly' ? Math.max(366 * (count + 1) * rule.interval, 800) : 400
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate() + spanDays)
  return expandRepeatDates(rule, fromDate, fromDate, formatDateKey(end)).slice(0, count)
}
