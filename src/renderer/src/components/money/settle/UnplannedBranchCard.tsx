interface UnplannedBranchCardProps {
  date: string
  restCost: number
  confirmRest: boolean
  restDiscards: string[]
  unplannedSectionOpen: boolean
  onRestCardClick: () => void
  onCancelRest: () => void
  onConfirmRest: () => void
  onOpenDay: (date: string) => void
  onToggleUnplanned: () => void
}

export default function UnplannedBranchCard({
  date,
  restCost,
  confirmRest,
  restDiscards,
  unplannedSectionOpen,
  onRestCardClick,
  onCancelRest,
  onConfirmRest,
  onOpenDay,
  onToggleUnplanned
}: UnplannedBranchCardProps): JSX.Element {
  return (
    <div className="settle-section settle-branch">
      <h3 className="settle-section-title">这一天没有安排计划</h3>
      <div className="settle-decision-grid">
        <button
          type="button"
          className="settle-decision-card settle-decision-card--rest"
          onClick={onRestCardClick}
        >
          <span className="settle-decision-title">申报休息日</span>
          <span className="settle-decision-sub">
            固定扣 {restCost} 时币 · 娱币不变
          </span>
        </button>
        <button
          type="button"
          className="settle-decision-card settle-decision-card--backfill"
          onClick={() => onOpenDay(date)}
        >
          <span className="settle-decision-title">去这一天的时间轴补计划</span>
          <span className="settle-decision-sub">
            补完后点击右上角「完成」自动回到这里
          </span>
        </button>
      </div>

      {confirmRest && (
        <div className="settle-confirm-bar" role="alertdialog" aria-label="确认申报休息日">
          <p className="settle-confirm-text">
            申报休息日将固定扣 {restCost} 时币，并清空已填的{restDiscards.join('、')}。
          </p>
          <div className="settle-confirm-actions">
            <button
              type="button"
              className="settle-btn-ghost"
              onClick={onCancelRest}
            >
              取消
            </button>
            <button
              type="button"
              className="settle-btn-danger"
              onClick={onConfirmRest}
            >
              确认申报休息日
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        className="settle-expand-toggle"
        aria-expanded={unplannedSectionOpen}
        onClick={onToggleUnplanned}
      >
        <span>或者直接补记计划外的事</span>
        <span className={`settle-chevron${unplannedSectionOpen ? ' is-open' : ''}`} aria-hidden="true">
          ▾
        </span>
      </button>
    </div>
  )
}
