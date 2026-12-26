import type { MoneyConfig, Quadrant } from '../../../../../shared/types'
import { QUADRANT_META } from '../../../lib/quadrantMath'
import MoneyIcon from '../MoneyIcon'
import { rowCost, rowDelta, signed, toMinutes, type Row } from './settleModel'

interface UnplannedTaskSectionProps {
  rows: Row[]
  config: MoneyConfig
  adding: boolean
  newTitle: string
  newMin: string
  newQuadrant: Quadrant
  onSetAdding: (adding: boolean) => void
  onChangeTitle: (value: string) => void
  onChangeMin: (value: string) => void
  onChangeQuadrant: (value: Quadrant) => void
  onAdd: () => void
  onRemove: (id: string) => void
  onPatchRow: (id: string, patch: Partial<Row>) => void
}

export default function UnplannedTaskSection({
  rows,
  config,
  adding,
  newTitle,
  newMin,
  newQuadrant,
  onSetAdding,
  onChangeTitle,
  onChangeMin,
  onChangeQuadrant,
  onAdd,
  onRemove,
  onPatchRow
}: UnplannedTaskSectionProps): JSX.Element {
  return (
    <div className="settle-section">
      {rows.length === 0 && !adding ? (
        <button
          type="button"
          className="settle-add-trigger"
          onClick={() => onSetAdding(true)}
        >
          <span className="settle-add-plus" aria-hidden="true">＋</span>
          <span>添加计划外事项</span>
        </button>
      ) : (
        <>
          <div className="settle-section-head">
            <h3 className="settle-section-title">② 计划外的事</h3>
            {!adding && (
              <button
                type="button"
                className="settle-inline-add"
                onClick={() => onSetAdding(true)}
              >
                ＋ 添加
              </button>
            )}
          </div>

          {rows.length > 0 && (
            <ul className="settle-rows">
              {rows.map((row) => {
                const cost = rowCost(row, config)
                const delta = rowDelta(row, config)
                return (
                  <li key={row.id} className="settle-task-card">
                    <div className="settle-task-top">
                      <span className="settle-task-title">
                        {row.title}
                        <span className="settle-quad">
                          {row.quadrant ? QUADRANT_META[row.quadrant].label : '无象限'}
                        </span>
                      </span>
                      <div className="settle-task-right">
                        <span className="settle-row-cost">
                          <span className="settle-cost-tc">
                            <MoneyIcon kind="tc" size={12} />
                            <b>{cost}</b> 币
                          </span>
                          <em className={delta > 0 ? 'is-pos' : delta < 0 ? 'is-neg' : ''}>
                            {signed(delta)} LT
                          </em>
                        </span>
                        <button
                          type="button"
                          className="settle-row-remove"
                          aria-label={`移除 ${row.title}`}
                          onClick={() => onRemove(row.id)}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                    <div className="settle-task-controls">
                      <span className="settle-plan">计划外</span>
                      <div className="settle-stepper">
                        <button
                          type="button"
                          className="settle-step-btn"
                          disabled={row.actualMin <= 0}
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
                          aria-label={`${row.title} 实际分钟`}
                          onChange={(e) => onPatchRow(row.id, { actualMin: toMinutes(e.target.value) })}
                        />
                        <span className="settle-unit">分</span>
                        <button
                          type="button"
                          className="settle-step-btn"
                          aria-label={`${row.title} 增加 15 分钟`}
                          onClick={() => onPatchRow(row.id, { actualMin: row.actualMin + 15 })}
                        >
                          +15
                        </button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {adding && (
            <div className="settle-add">
              <input
                type="text"
                className="settle-add-title"
                placeholder="做了什么"
                value={newTitle}
                onChange={(e) => onChangeTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    onAdd()
                  }
                }}
              />
              <div className="settle-add-meta">
                <input
                  type="number"
                  className="settle-add-min"
                  min={0}
                  value={newMin}
                  aria-label="计划外时长（分钟）"
                  onChange={(e) => onChangeMin(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      onAdd()
                    }
                  }}
                />
                <span className="settle-unit">分</span>
                <select
                  value={newQuadrant}
                  aria-label="所属象限"
                  onChange={(e) => onChangeQuadrant(Number(e.target.value) as Quadrant)}
                >
                  {[1, 2, 3, 4].map((q) => (
                    <option key={q} value={q}>
                      {QUADRANT_META[q as Quadrant].label}
                    </option>
                  ))}
                </select>
                <button type="button" className="settle-add-button" onClick={onAdd}>
                  添加
                </button>
                <button
                  type="button"
                  className="settle-btn-ghost settle-btn-ghost--sm"
                  onClick={() => onSetAdding(false)}
                >
                  收起
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
