import { useState } from 'react'
import ValueSlider from '../ValueSlider'

interface Props {
  label: string
  value: number
  colors: string[]
  onChange: (value: number) => void
}

const SEGMENTS = 10

export default function SegmentedSlider({ label, value, colors, onChange }: Props): JSX.Element {
  const [draft, setDraft] = useState<number>()
  const current = Math.max(0, Math.min(SEGMENTS, Math.round(draft ?? value)))
  const format = (n: number): string => `${n * 10}%`
  return (
    <div className="review-slider-row">
      <span className="review-slider-label">{label}</span>
      <ValueSlider label={label} value={current} min={0} max={SEGMENTS} step={1}
        variant="metric" color={colors[Math.max(0, current - 1)]} format={format}
        onChange={n => setDraft(n === value ? undefined : n)}
        onCommit={n => { setDraft(undefined); onChange(n) }} />
      <span className="review-slider-readout">{format(current)}</span>
    </div>
  )
}
