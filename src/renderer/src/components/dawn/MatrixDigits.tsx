/**
 * Adapted from DawnUI (matrix-digits: https://github.com/csuyincs-creator/dawnui/blob/main/registry/components/matrix-digits.html)
 *
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Licensed under the PolyForm Noncommercial License 1.0.0:
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
import { useMemo } from 'react'

/**
 * 5x7 dot-matrix glyphs (7 rows of 5-bit masks, MSB bit 4 = leftmost col).
 * Digits 0-9 match DawnUI's exact matrix-digits glyph table; extended with ':', '-', '+', '.'.
 */
export const MATRIX_GLYPHS: Readonly<Record<string, readonly number[]>> = {
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [30, 1, 1, 14, 1, 1, 30],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 16, 30, 1, 1, 30],
  '6': [14, 16, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 1, 14],
  ':': [0, 4, 4, 0, 4, 4, 0],
  '-': [0, 0, 0, 14, 0, 0, 0],
  '+': [0, 4, 4, 31, 4, 4, 0],
  '.': [0, 0, 0, 0, 0, 4, 4],
  ' ': [0, 0, 0, 0, 0, 0, 0]
}

export interface MatrixDigitsProps {
  /** Number or string to render in 5x7 dot matrix (e.g. 12, "08", "99+") */
  value: number | string
  /** Minimum number of digit slots (pads numeric values with leading '0', default 2) */
  minDigits?: number
  /** Dot size in px (default 5) */
  dotSize?: number
  /** Gap between dots in px (default 2) */
  dotGap?: number
  /** Color tone variant */
  tone?: 'accent' | 'mint' | 'warm' | 'neutral'
  className?: string
  ariaLabel?: string
}

export function formatMatrixChars(value: number | string, minDigits = 2): string[] {
  const raw = typeof value === 'number'
    ? String(Math.max(0, Math.round(value))).padStart(minDigits, '0')
    : String(value)
  return Array.from(raw).map((ch) => (ch in MATRIX_GLYPHS ? ch : ' '))
}

export function MatrixDigits({
  value,
  minDigits = 2,
  dotSize = 5,
  dotGap = 2,
  tone = 'accent',
  className = '',
  ariaLabel
}: MatrixDigitsProps): JSX.Element {
  const chars = useMemo(() => formatMatrixChars(value, minDigits), [value, minDigits])

  return (
    <div
      className={`dawn-matrix dawn-matrix--${tone}${className ? ` ${className}` : ''}`}
      style={
        {
          '--dawn-dot': `${dotSize}px`,
          '--dawn-dot-gap': `${dotGap}px`
        } as React.CSSProperties
      }
      role="img"
      aria-label={ariaLabel ?? String(value)}
    >
      {chars.map((ch, charIdx) => {
        const rows = MATRIX_GLYPHS[ch] ?? MATRIX_GLYPHS[' ']
        return (
          <div key={charIdx} className="dawn-matrix-char" aria-hidden="true">
            {rows.map((bits, rowIdx) =>
              Array.from({ length: 5 }, (_, colIdx) => {
                const flatIdx = rowIdx * 5 + colIdx + charIdx * 3
                const lit = Boolean(bits & (16 >> colIdx))
                return (
                  <i
                    key={`${rowIdx}-${colIdx}`}
                    className={`dawn-matrix-dot${lit ? ' is-on' : ''}`}
                    style={{ transitionDelay: `${(flatIdx % 7) * 22}ms` }}
                  />
                )
              })
            )}
          </div>
        )
      })}
    </div>
  )
}

export default MatrixDigits
