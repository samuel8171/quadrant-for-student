import { useEffect, useState } from 'react'
import { Clock3, Type } from 'lucide-react'
import { CLOCK_FONTS, useNowPrefsStore, type ClockFontId } from '../../lib/nowPrefs'
import { ClockSweep } from '../dawn/ClockSweep'
import { GlassMetrics } from '../dawn/GlassMetrics'
import { MATRIX_GLYPHS } from '../dawn/MatrixDigits'

export interface NowClockCardProps {
  /** Whether the parent Now page is visible (pauses timers & rAF when false) */
  active?: boolean
  /** Compact mode used inside mobile ZoomInto grid tile */
  compact?: boolean
  /** Optional deterministic date override for testing */
  fixedDate?: Date
}

/**
 * Custom rounded-stroke tubular numeral paths on a 16x24 viewBox.
 * Guarantees unmistakably soft, rounded numerals on every OS (even without SF Pro Rounded / Nunito)
 * while maintaining strictly identical per-digit slot width.
 */
const ROUNDED_DIGIT_PATHS: Readonly<Record<string, string>> = {
  '0': 'M 8 3.2 C 11.4 3.2 13 6.2 13 12 C 13 17.8 11.4 20.8 8 20.8 C 4.6 20.8 3 17.8 3 12 C 3 6.2 4.6 3.2 8 3.2 Z',
  '1': 'M 5.4 6.8 L 8.6 3.4 L 8.6 20.6 M 5.2 20.6 L 11.8 20.6',
  '2': 'M 3.6 7.4 C 3.8 4.6 5.8 3.2 8.2 3.2 C 10.9 3.2 12.6 4.9 12.6 7.4 C 12.6 9.8 11.1 11.4 8.2 14.1 L 3.4 20.6 L 12.8 20.6',
  '3': 'M 3.8 6.4 C 4.4 4.3 6.1 3.2 8.2 3.2 C 10.8 3.2 12.5 4.8 12.5 7.2 C 12.5 9.5 10.9 11.2 8.1 11.4 L 7.2 11.4 M 8.1 11.4 C 11.2 11.6 12.9 13.4 12.9 16.1 C 12.9 19 10.9 20.8 8 20.8 C 5.6 20.8 4 19.6 3.3 17.6',
  '4': 'M 10.8 20.6 L 10.8 3.4 L 3.1 15.2 L 13.2 15.2',
  '5': 'M 12.2 3.4 L 4.4 3.4 L 3.8 11.1 C 4.9 10.1 6.4 9.6 8.1 9.6 C 11 9.6 12.9 11.6 12.9 15 C 12.9 18.6 10.8 20.8 7.8 20.8 C 5.4 20.8 3.8 19.6 3.2 17.8',
  '6': 'M 11.6 4.7 C 10.7 3.7 9.5 3.2 8.2 3.2 C 5 3.2 3.1 6.6 3.1 12.4 C 3.1 17.9 5.1 20.8 8.2 20.8 C 11.1 20.8 12.9 18.7 12.9 15.6 C 12.9 12.4 11.1 10.4 8.3 10.4 C 5.7 10.4 3.9 11.9 3.3 14.1',
  '7': 'M 3.3 3.4 L 12.8 3.4 L 6.4 20.6',
  '8': 'M 8 11.4 C 5.3 11.4 3.6 9.8 3.6 7.3 C 3.6 4.8 5.4 3.2 8 3.2 C 10.6 3.2 12.4 4.8 12.4 7.3 C 12.4 9.8 10.7 11.4 8 11.4 Z M 8 11.4 C 4.9 11.4 3.1 13.4 3.1 16.1 C 3.1 19 5.1 20.8 8 20.8 C 10.9 20.8 12.9 19 12.9 16.1 C 12.9 13.4 11.1 11.4 8 11.4 Z',
  '9': 'M 4.4 19.3 C 5.3 20.3 6.5 20.8 7.8 20.8 C 11 20.8 12.9 17.4 12.9 11.6 C 12.9 6.1 10.9 3.2 7.8 3.2 C 4.9 3.2 3.1 5.3 3.1 8.4 C 3.1 11.6 4.9 13.6 7.7 13.6 C 10.3 13.6 12.1 12.1 12.7 9.9'
}

/** Split a Date into strictly fixed 2-digit HH / MM / SS character arrays (zero layout jitter). */
export function splitClockDigits(d: Date): {
  hh: [string, string]
  mm: [string, string]
  ss: [string, string]
  formatted: string
} {
  const h = String(d.getHours()).padStart(2, '0')
  const m = String(d.getMinutes()).padStart(2, '0')
  const s = String(d.getSeconds()).padStart(2, '0')
  return {
    hh: [h[0], h[1]],
    mm: [m[0], m[1]],
    ss: [s[0], s[1]],
    formatted: `${h}:${m}:${s}`
  }
}

function periodGreeting(hour: number): string {
  if (hour < 6) return '凌晨静谧'
  if (hour < 11) return '上午专注'
  if (hour < 14) return '午间小憩'
  if (hour < 18) return '下午推进'
  if (hour < 22) return '晚间沉淀'
  return '夜深收尾'
}

function PixelDigitGlyph({ char }: { char: string }): JSX.Element {
  const rows = MATRIX_GLYPHS[char] ?? MATRIX_GLYPHS['0']
  return (
    <svg viewBox="0 0 20 28" className="now-digit-svg now-digit-svg--pixel" aria-hidden="true">
      {rows.map((bits, r) =>
        [0, 1, 2, 3, 4].map((c) => {
          const lit = Boolean(bits & (16 >> c))
          return (
            <circle
              key={`${r}-${c}`}
              cx={2 + c * 4}
              cy={2 + r * 4}
              r={lit ? 1.55 : 1.1}
              className={lit ? 'is-on' : 'is-off'}
            />
          )
        })
      )}
    </svg>
  )
}

function PixelColonGlyph(): JSX.Element {
  return (
    <svg viewBox="0 0 8 28" className="now-colon-svg now-colon-svg--pixel" aria-hidden="true">
      <circle cx="4" cy="9.5" r="1.7" />
      <circle cx="4" cy="18.5" r="1.7" />
    </svg>
  )
}

function RoundedDigitGlyph({ char }: { char: string }): JSX.Element {
  const d = ROUNDED_DIGIT_PATHS[char] ?? ROUNDED_DIGIT_PATHS['0']
  return (
    <svg viewBox="0 0 16 24" className="now-digit-svg now-digit-svg--rounded" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ClockDigitSlot({ char, font }: { char: string; font: ClockFontId }): JSX.Element {
  return (
    <span className="now-digit" data-digit={char} data-font={font}>
      {font === 'pixel' ? (
        <PixelDigitGlyph char={char} />
      ) : font === 'rounded' ? (
        <RoundedDigitGlyph char={char} />
      ) : (
        char
      )}
    </span>
  )
}

function FixedDigitalClock({
  date,
  font,
  compact
}: {
  date: Date
  font: ClockFontId
  compact?: boolean
}): JSX.Element {
  const { hh, mm, ss, formatted } = splitClockDigits(date)
  return (
    <div
      className={`now-digital-clock now-digital-clock--${font}${compact ? ' is-compact' : ''}`}
      data-clock-font={font}
      aria-label={`当前时间 ${formatted}`}
    >
      <span className="now-clock-pair" aria-hidden="true">
        <ClockDigitSlot char={hh[0]} font={font} />
        <ClockDigitSlot char={hh[1]} font={font} />
      </span>
      <span className="now-clock-colon" aria-hidden="true">
        {font === 'pixel' ? <PixelColonGlyph /> : ':'}
      </span>
      <span className="now-clock-pair" aria-hidden="true">
        <ClockDigitSlot char={mm[0]} font={font} />
        <ClockDigitSlot char={mm[1]} font={font} />
      </span>
      <span className="now-clock-colon" aria-hidden="true">
        {font === 'pixel' ? <PixelColonGlyph /> : ':'}
      </span>
      <span className="now-clock-pair now-clock-pair--sec" aria-hidden="true">
        <ClockDigitSlot char={ss[0]} font={font} />
        <ClockDigitSlot char={ss[1]} font={font} />
      </span>
    </div>
  )
}

export function NowClockCard({
  active = true,
  compact = false,
  fixedDate
}: NowClockCardProps): JSX.Element {
  const [now, setNow] = useState<Date>(() => fixedDate ?? new Date())
  const clockFont = useNowPrefsStore((s) => s.clockFont)
  const cycleClockFont = useNowPrefsStore((s) => s.cycleClockFont)

  useEffect(() => {
    if (fixedDate) {
      setNow(fixedDate)
      return
    }
    if (!active) return

    let timer = 0
    const sync = (): void => {
      if (!document.hidden) setNow(new Date())
    }
    sync()
    timer = window.setInterval(sync, 1000)

    const onVis = (): void => {
      if (!document.hidden) sync()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [active, fixedDate])

  const greeting = periodGreeting(now.getHours())
  const currentFontIdx = Math.max(0, CLOCK_FONTS.findIndex((f) => f.value === clockFont))
  const currentFontLabel = CLOCK_FONTS[currentFontIdx]?.label ?? '等宽'

  if (compact) {
    return (
      <GlassMetrics tone="cyan" className="now-card now-card--compact now-clock-compact">
        <div className="now-card-head">
          <span className="now-card-eyebrow">
            <Clock3 size={13} aria-hidden="true" />
            时钟
          </span>
          <span className="now-card-chip">{greeting}</span>
        </div>
        <div className="now-clock-compact-body">
          <ClockSweep size={46} paused={!active} date={fixedDate} />
          <FixedDigitalClock date={now} font={clockFont} compact />
        </div>
      </GlassMetrics>
    )
  }

  return (
    <GlassMetrics tone="cyan" className="now-card now-clock-card">
      <div className="now-card-head">
        <span className="now-card-eyebrow">
          <Clock3 size={13} aria-hidden="true" />
          此刻时间 · {greeting}
        </span>
        <button
          type="button"
          className="now-font-cycle-btn"
          title="点击循环切换字体：等宽 / 衬线 / 圆润 / 点阵"
          aria-label={`数字时钟字体：${currentFontLabel}，点击切换`}
          onClick={cycleClockFont}
        >
          <Type size={12} aria-hidden="true" />
          <span>{currentFontLabel}</span>
          <span className="now-font-dots" aria-hidden="true">
            {CLOCK_FONTS.map((f) => (
              <i key={f.value} className={f.value === clockFont ? 'is-active' : ''} />
            ))}
          </span>
        </button>
      </div>

      <div className="now-clock-main">
        <ClockSweep size={108} paused={!active} date={fixedDate} />
        <div className="now-clock-right">
          <FixedDigitalClock date={now} font={clockFont} />
        </div>
      </div>
    </GlassMetrics>
  )
}

export default NowClockCard
