import type { MoneyConfig } from '../../../../../shared/types'
import MoneyIcon from '../MoneyIcon'
import { rowCost, rowDelta, signed, toMinutes, type Row } from './settleModel'

interface PlannedTaskListProps {
  rows: Row[]
  doneCount: number
  config: MoneyConfig
  onPatchRow: (id: string, patch: Partial<Row>) => void
}

export default function PlannedTaskList({
  rows,
  doneCount,
  config,
  onPatchRow
}: PlannedTaskListProps): JSX.Element {
  return (
    <div className="settle-section">
      <div className="settle-section-head">
        <h3 className="settle-section-title">① 计划内的事</h3>
        <span className="settle-section-meta">
          {doneCount} / {rows.length} 已完成
        </span>
      </div>
      <ul className="settle-rows">
        {rows.map((row) => {
          const cost = rowCost(row, config)
          const delta = rowDelta(row, config)
          const locked = Boolean(row.commitmentId)
          const isAsPlanned = row.plannedMin !== null && row.actualMin === row.plannedMin
          return (
            <li key={row.id} className={`settle-task-card${row.done ? '' : ' missed'}`}>
              <div className="settle-task-top">
                <label className="settle-row-done">
                  <input
                    type="checkbox"
                    className="settle-checkbox"
                    checked={row.done}
                    disabled={locked}
                    onChange={(e) => onPatchRow(row.id, { done: e.target.checked })}
                  />
                  <span className="settle-task-title">{row.title}</span>
                </label>
                <span className="settle-row-cost">
                  {row.done ? (
                    <>
                      <span className="settle-cost-tc">
                        <MoneyIcon kind="tc" size={12} />
                        <b>{cost}</b> 币
                      </span>
                      <em className={delta > 0 ? 'is-pos' : delta < 0 ? 'is-neg' : ''}>
                        {signed(delta)} LT
                      </em>
                    </>
                  ) : (
                    <>
                      <span className="settle-miss">没做</span>
                      <em className="is-neg">{signed(delta)} LT</em>
                    </>
                  )}
                </span>
              </div>

              {row.done && (
                <div className="settle-task-controls">
                  {row.plannedMin !== null && (
                    <span className="settle-plan">计划 {row.plannedMin} 分</span>
                  )}
                  <div className="settle-stepper-group">
                    <div className="settle-stepper">
                      <button
                        type="button"
                        className="settle-step-btn"
                        disabled={locked || row.actualMin <= 0}
                        aria-label={`${row.title} 减少 15 分钟`}
                        onClick={() => onPatchRow(row.id, { actualMin: Math.max(0, row.actualMin - 15) })}
                      >
                        -15
                      </button>
                      <input
                        type="number"
                        className="settle-step-input"
                        min={0}
                        value={row.actualMin}
                        disabled={locked}
                        aria-label={`${row.title} 实际分钟`}
                        onChange={(e) => onPatchRow(row.id, { actualMin: toMinutes(e.target.value) })}
                      />
                      <span className="settle-unit">分</span>
                      <button
                        type="button"
                        className="settle-step-btn"
                        disabled={locked}
                        aria-label={`${row.title} 增加 15 分钟`}
                        onClick={() => onPatchRow(row.id, { actualMin: row.actualMin + 15 })}
                      >
                        +15
                      </button>
                    </div>
                    {row.plannedMin !== null && !locked && (
                      <button
                        type="button"
                        className={`settle-pill settle-pill--sm${isAsPlanned ? ' is-active' : ''}`}
                        onClick={() => onPatchRow(row.id, { actualMin: row.plannedMin! })}
                      >
                        按计划
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
