/**
 * Adapted from DawnUI (plain-words-date & lib/read: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/plain-words-date.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */

export interface PlainWordsSpan {
  start: number
  end: number
  text: string
  kind: 'date' | 'time' | 'datetime'
}

export interface PlainWordsDateResult {
  /** Non-overlapping recognized text spans sorted by start index */
  spans: PlainWordsSpan[]
  /** Resolved local calendar date key 'YYYY-MM-DD' or null */
  dateKey: string | null
  /** Resolved local Date (midnight if no time, or with hour/min applied) */
  date: Date | null
  /** Minutes since midnight (0..1439) or null */
  timeMin: number | null
  /** [hour, minute] tuple or null */
  time: [number, number] | null
  /** Human-readable Chinese summary e.g. '3月15日 周日 · 15:00' */
  label: string
}

const ZH_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  俩: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9
}

const ZH_WEEKDAY_MAP: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  日: 7,
  天: 7
}

const EN_WEEKDAY_MAP: Record<string, number> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7
}

const EN_MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12
}

const WEEKDAY_ZH_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

/**
 * Parses Arabic or Chinese numbers (0..99), supporting 十, 十一..十九, 二十..九十九, 廿.
 */
export function parseZhNumber(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null
  if (/^\d+$/.test(s)) return Number(s)
  if (s === '十') return 10
  if (s === '廿') return 20
  if (s.startsWith('廿')) {
    const rest = s.slice(1)
    if (!rest) return 20
    const d = ZH_DIGITS[rest]
    return d !== undefined ? 20 + d : null
  }
  const tenIdx = s.indexOf('十')
  if (tenIdx !== -1) {
    const head = s.slice(0, tenIdx)
    const tail = s.slice(tenIdx + 1)
    const tens = head ? ZH_DIGITS[head] : 1
    const ones = tail ? ZH_DIGITS[tail] : 0
    if (tens === undefined || ones === undefined) return null
    return tens * 10 + ones
  }
  if (s.length === 1 && ZH_DIGITS[s] !== undefined) return ZH_DIGITS[s]
  // Two-digit direct spelling like '三五' or '零五'
  if (s.length === 2 && ZH_DIGITS[s[0]] !== undefined && ZH_DIGITS[s[1]] !== undefined) {
    return ZH_DIGITS[s[0]] * 10 + ZH_DIGITS[s[1]]
  }
  return null
}

export function formatDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseDateKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const day = Number(m[3])
  const d = new Date(y, mo - 1, day)
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return null
  return d
}

export function formatTimeMin(timeMin: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.floor(timeMin)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days)
}

function isoWeekday(d: Date): number {
  const g = d.getDay()
  return g === 0 ? 7 : g
}

function validCalendarDate(y: number, m: number, day: number): Date | null {
  if (m < 1 || m > 12 || day < 1 || day > 31) return null
  const d = new Date(y, m - 1, day)
  if (d.getFullYear() !== y || d.getMonth() !== m - 1 || d.getDate() !== day) return null
  return d
}

function normalizeFullwidth(s: string): string {
  return s
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/：/g, ':')
}

function addSpanIfFree(spans: PlainWordsSpan[], start: number, end: number, text: string, kind: PlainWordsSpan['kind']): boolean {
  if (end <= start) return false
  for (const existing of spans) {
    if (start < existing.end && end > existing.start) return false
  }
  spans.push({ start, end, text: text.slice(start, end), kind })
  return true
}

function formatHumanLabel(date: Date | null, time: [number, number] | null, baseDay: Date): string {
  const parts: string[] = []
  if (date) {
    const diffDays = Math.round((startOfLocalDay(date).getTime() - baseDay.getTime()) / 86400000)
    const md = `${date.getMonth() + 1}月${date.getDate()}日`
    const wd = WEEKDAY_ZH_LABELS[date.getDay()]
    const yearPrefix = date.getFullYear() !== baseDay.getFullYear() ? `${date.getFullYear()}年` : ''
    if (diffDays === 0) {
      parts.push(`今天 · ${md} ${wd}`)
    } else if (diffDays === 1) {
      parts.push(`明天 · ${md} ${wd}`)
    } else if (diffDays === 2) {
      parts.push(`后天 · ${md} ${wd}`)
    } else {
      parts.push(`${yearPrefix}${md} ${wd}`)
    }
  }
  if (time) {
    parts.push(`${String(time[0]).padStart(2, '0')}:${String(time[1]).padStart(2, '0')}`)
  }
  return parts.join(' · ')
}

/**
 * Pure Chinese + English natural-language date/time parser.
 * Accepts an optional reference `now` date for deterministic unit testing.
 */
export function parsePlainWordsDate(text: string, now: Date = new Date()): PlainWordsDateResult {
  const baseDay = startOfLocalDay(now)
  const norm = normalizeFullwidth(text)
  const spans: PlainWordsSpan[] = []

  const state: {
    date: Date | null
    time: [number, number] | null
    inferredPeriod: 'am' | 'pm' | 'noon' | 'night' | null
  } = {
    date: null,
    time: null,
    inferredPeriod: null
  }

  const setDate = (d: Date | null, start: number, end: number, kind: PlainWordsSpan['kind'] = 'date'): void => {
    if (!d) return
    if (addSpanIfFree(spans, start, end, text, kind)) {
      if (!state.date) state.date = d
    }
  }

  const setTime = (h: number, m: number, start: number, end: number): void => {
    if (h < 0 || h > 23 || m < 0 || m > 59) return
    if (addSpanIfFree(spans, start, end, text, 'time')) {
      if (!state.time) state.time = [h, m]
    }
  }

  /* ==================== 1. Explicit Dates (ISO / YYYY年M月D日 / M月D日) ==================== */

  // ISO YYYY-MM-DD or YYYY/MM/DD
  {
    const re = /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/g
    let m: RegExpExecArray | null
    while ((m = re.exec(norm)) !== null) {
      const d = validCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))
      if (d) setDate(d, m.index, m.index + m[0].length)
    }
  }

  // Chinese explicit date: (2026年)?(12|十二)月(15|十五)[日号]
  {
    const re = /(?:(\d{4})年)?(\d{1,2}|[一二三四五六七八九十]{1,2})月(\d{1,2}|[一二三四五六七八九十廿]{1,3})[日号]/g
    let m: RegExpExecArray | null
    while ((m = re.exec(norm)) !== null) {
      const explicitYear = m[1] ? Number(m[1]) : null
      const mo = parseZhNumber(m[2])
      const day = parseZhNumber(m[3])
      if (mo === null || day === null) continue
      let year = explicitYear ?? baseDay.getFullYear()
      let d = validCalendarDate(year, mo, day)
      if (!d) continue
      if (explicitYear === null && d.getTime() < baseDay.getTime()) {
        const nextD = validCalendarDate(year + 1, mo, day)
        if (nextD) d = nextD
      }
      setDate(d, m.index, m.index + m[0].length)
    }
  }

  // English Month DD(st|nd|rd|th)? (, YYYY)? or DD Month (YYYY)?
  {
    const reA = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/gi
    let m: RegExpExecArray | null
    while ((m = reA.exec(norm)) !== null) {
      const mo = EN_MONTH_MAP[m[1].toLowerCase().slice(0, 3)]
      const day = Number(m[2])
      const explicitYear = m[3] ? Number(m[3]) : null
      let year = explicitYear ?? baseDay.getFullYear()
      let d = validCalendarDate(year, mo, day)
      if (!d) continue
      if (explicitYear === null && d.getTime() < baseDay.getTime()) {
        const nextD = validCalendarDate(year + 1, mo, day)
        if (nextD) d = nextD
      }
      setDate(d, m.index, m.index + m[0].length)
    }

    const reB = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s*(\d{4}))?\b/gi
    while ((m = reB.exec(norm)) !== null) {
      const day = Number(m[1])
      const mo = EN_MONTH_MAP[m[2].toLowerCase().slice(0, 3)]
      const explicitYear = m[3] ? Number(m[3]) : null
      let year = explicitYear ?? baseDay.getFullYear()
      let d = validCalendarDate(year, mo, day)
      if (!d) continue
      if (explicitYear === null && d.getTime() < baseDay.getTime()) {
        const nextD = validCalendarDate(year + 1, mo, day)
        if (nextD) d = nextD
      }
      setDate(d, m.index, m.index + m[0].length)
    }
  }

  /* ==================== 2. Relative Dates & Weekdays (ZH & EN) ==================== */

  // Chinese relative compound & simple keywords
  {
    const re = /(大后天|后天|明天|明早|明晚|今天|今日|今晚|今早)/g
    let m: RegExpExecArray | null
    while ((m = re.exec(norm)) !== null) {
      const w = m[1]
      let offset = 0
      let defaultTime: [number, number] | null = null
      let kind: PlainWordsSpan['kind'] = 'date'
      if (w === '大后天') offset = 3
      else if (w === '后天') offset = 2
      else if (w === '明天') offset = 1
      else if (w === '明早') {
        offset = 1
        defaultTime = [9, 0]
        state.inferredPeriod = 'am'
        kind = 'datetime'
      } else if (w === '明晚') {
        offset = 1
        defaultTime = [20, 0]
        state.inferredPeriod = 'night'
        kind = 'datetime'
      } else if (w === '今晚') {
        offset = 0
        defaultTime = [20, 0]
        state.inferredPeriod = 'night'
        kind = 'datetime'
      } else if (w === '今早') {
        offset = 0
        defaultTime = [9, 0]
        state.inferredPeriod = 'am'
        kind = 'datetime'
      }
      setDate(addDays(baseDay, offset), m.index, m.index + m[0].length, kind)
      if (defaultTime && !state.time) {
        state.time = defaultTime
      }
    }
  }

  // Chinese "N天后" / "N周后"
  {
    const re = /(\d{1,3}|[一二两三四五六七八九十]{1,3})\s*(天|日|周|星期)后/g
    let m: RegExpExecArray | null
    while ((m = re.exec(norm)) !== null) {
      const n = parseZhNumber(m[1])
      if (n === null || n <= 0) continue
      const mult = m[2] === '周' || m[2] === '星期' ? 7 : 1
      setDate(addDays(baseDay, n * mult), m.index, m.index + m[0].length)
    }
  }

  // Chinese weekday: (下下|下|这|本)?(周|星期|礼拜)([一二三四五六日天])
  {
    const re = /(下下|下|这|本)?(?:周|星期|礼拜)([一二三四五六日天])/g
    let m: RegExpExecArray | null
    while ((m = re.exec(norm)) !== null) {
      const prefix = m[1] ?? ''
      const targetIso = ZH_WEEKDAY_MAP[m[2]]
      if (!targetIso) continue
      const todayIso = isoWeekday(baseDay)
      let delta = targetIso - todayIso
      if (prefix === '下下') {
        delta += 14
      } else if (prefix === '下') {
        delta += 7
      } else if (prefix === '' && delta <= 0) {
        delta += 7
      }
      setDate(addDays(baseDay, delta), m.index, m.index + m[0].length)
    }
  }

  // English relative dates
  {
    const reDayAfter = /\bday after tomorrow\b/gi
    let m: RegExpExecArray | null
    while ((m = reDayAfter.exec(norm)) !== null) {
      setDate(addDays(baseDay, 2), m.index, m.index + m[0].length)
    }

    const reRel = /\b(today|tonight|tomorrow|tmrw|tmr)\b/gi
    while ((m = reRel.exec(norm)) !== null) {
      const w = m[1].toLowerCase()
      if (w === 'today') {
        setDate(addDays(baseDay, 0), m.index, m.index + m[0].length)
      } else if (w === 'tonight') {
        setDate(addDays(baseDay, 0), m.index, m.index + m[0].length, 'datetime')
        state.inferredPeriod = 'night'
        if (!state.time) state.time = [20, 0]
      } else {
        setDate(addDays(baseDay, 1), m.index, m.index + m[0].length)
      }
    }

    const reIn = /\bin\s+(\d{1,3})\s*(days?|weeks?)\b/gi
    while ((m = reIn.exec(norm)) !== null) {
      const n = Number(m[1])
      if (n <= 0) continue
      const mult = m[2].toLowerCase().startsWith('week') ? 7 : 1
      setDate(addDays(baseDay, n * mult), m.index, m.index + m[0].length)
    }

    const reWd = /\b(?:(next|this)\s+)?(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thur|thu|friday|fri|saturday|sat)\b/gi
    while ((m = reWd.exec(norm)) !== null) {
      const prefix = (m[1] ?? '').toLowerCase()
      const targetIso = EN_WEEKDAY_MAP[m[2].toLowerCase().slice(0, 3)]
      if (!targetIso) continue
      const todayIso = isoWeekday(baseDay)
      let delta = targetIso - todayIso
      if (prefix === 'next') {
        delta += 7
      } else if (prefix === '' && delta <= 0) {
        delta += 7
      }
      setDate(addDays(baseDay, delta), m.index, m.index + m[0].length)
    }
  }

  /* ==================== 3. Time Expressions (ZH & EN) ==================== */

  // English 12-hour time FIRST so "at 3:30 pm" is not consumed as 24h "3:30"
  {
    const re = /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/gi
    let m: RegExpExecArray | null
    while ((m = re.exec(norm)) !== null) {
      let h = Number(m[1])
      const min = m[2] ? Number(m[2]) : 0
      const ap = m[3].toLowerCase()
      if (h < 1 || h > 12 || min < 0 || min > 59) continue
      if (ap === 'pm' && h < 12) h += 12
      if (ap === 'am' && h === 12) h = 0
      if (addSpanIfFree(spans, m.index, m.index + m[0].length, text, 'time')) {
        state.time = [h, min]
      }
    }
  }

  // Chinese time: (凌晨|早上|清晨|上午|中午|下午|傍晚|晚上)?(H)(点|时|:)(半|一刻|三刻|M分?)?
  {
    const re = /(凌晨|早上|清晨|上午|中午|下午|傍晚|晚上)?(\d{1,2}|[一二两三四五六七八九十]{1,3})(?:([点时])(半|一刻|三刻|(\d{1,2}|[一二三四五六七八九十]{1,3})分?)?|:(\d{2}))/g
    let m: RegExpExecArray | null
    while ((m = re.exec(norm)) !== null) {
      const period = m[1] ?? ''
      let h = parseZhNumber(m[2])
      if (h === null || h < 0 || h > 24) continue
      let min = 0
      if (m[6] !== undefined) {
        min = Number(m[6])
      } else if (m[4]) {
        if (m[4] === '半') min = 30
        else if (m[4] === '一刻') min = 15
        else if (m[4] === '三刻') min = 45
        else if (m[5]) {
          const parsedM = parseZhNumber(m[5])
          if (parsedM === null) continue
          min = parsedM
        }
      }

      if ((period === '下午' || period === '傍晚' || period === '晚上') && h < 12) {
        h += 12
      } else if (period === '中午' && h >= 1 && h < 6) {
        h += 12
      } else if (!period && state.inferredPeriod === 'night' && h >= 1 && h < 12) {
        h += 12
      } else if (period === '凌晨' && h === 12) {
        h = 0
      }

      if (h === 24 && min === 0) {
        h = 23
        min = 59
      }
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
        // Explicit time overrides default time from 今晚/明早
        if (addSpanIfFree(spans, m.index, m.index + m[0].length, text, 'time')) {
          state.time = [h, min]
        }
      }
    }
  }

  // Standalone 24h HH:MM (e.g. "at 14:30" or "08:30")
  {
    const re = /\b(?:at\s+)?(\d{1,2}):(\d{2})\b/gi
    let m: RegExpExecArray | null
    while ((m = re.exec(norm)) !== null) {
      const h = Number(m[1])
      const min = Number(m[2])
      if (h < 0 || h > 23 || min < 0 || min > 59) continue
      if (addSpanIfFree(spans, m.index, m.index + m[0].length, text, 'time')) {
        state.time = [h, min]
      }
    }
  }

  // Fallback Chinese & English time-of-day keywords (only if no explicit time was matched)
  {
    const reZhKw = /(午夜|半夜|凌晨|早上|清晨|上午|中午|下午|傍晚|晚上)/g
    let m: RegExpExecArray | null
    while ((m = reZhKw.exec(norm)) !== null) {
      const kw = m[1]
      const map: Record<string, [number, number]> = {
        午夜: [0, 0],
        半夜: [0, 0],
        凌晨: [6, 0],
        早上: [9, 0],
        清晨: [8, 0],
        上午: [10, 0],
        中午: [12, 0],
        下午: [15, 0],
        傍晚: [18, 0],
        晚上: [20, 0]
      }
      const t = map[kw]
      if (t) setTime(t[0], t[1], m.index, m.index + m[0].length)
    }

    const reEnKw = /\b(noon|midday|midnight|morning|afternoon|evening)\b/gi
    while ((m = reEnKw.exec(norm)) !== null) {
      const kw = m[1].toLowerCase()
      const map: Record<string, [number, number]> = {
        noon: [12, 0],
        midday: [12, 0],
        midnight: [0, 0],
        morning: [9, 0],
        afternoon: [15, 0],
        evening: [19, 0]
      }
      const t = map[kw]
      if (t) setTime(t[0], t[1], m.index, m.index + m[0].length)
    }
  }

  // Sort spans by start index
  spans.sort((a, b) => a.start - b.start)

  // If a time was mentioned without an explicit date, resolve to today
  let finalDate: Date | null = state.date
  if (!finalDate && state.time) {
    finalDate = addDays(baseDay, 0)
  }

  let dateObj: Date | null = null
  if (finalDate) {
    dateObj = new Date(
      finalDate.getFullYear(),
      finalDate.getMonth(),
      finalDate.getDate(),
      state.time ? state.time[0] : 0,
      state.time ? state.time[1] : 0,
      0,
      0
    )
  }

  const timeMin = state.time ? state.time[0] * 60 + state.time[1] : null
  const dateKey = finalDate ? formatDateKey(finalDate) : null
  const label = formatHumanLabel(finalDate, state.time, baseDay)

  return {
    spans,
    dateKey,
    date: dateObj,
    timeMin,
    time: state.time,
    label
  }
}
