import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { Check, Hourglass, Pencil, Plus, Quote, Trash2, X } from 'lucide-react'
import { dateKey } from '../../../../shared/dateKey'
import { DEFAULT_MOTTO, daysUntilCountdown, type CustomCountdown } from '../../../../shared/nowDashboard'
import { useAppStore } from '../../state/appStore'
import ConfirmDialog from '../ConfirmDialog'
import { BottomSheet10 } from '../dawn/BottomSheet10'
import { GlassMetrics } from '../dawn/GlassMetrics'
import { ShootDaysPicker } from '../dawn/ShootDays'
import GlassModal from '../glass/GlassModal'

export interface NowMottoCountdownCardProps {
  now: Date
  isMobile?: boolean
  compact?: boolean
}

export function formatCountdownBadge(days: number): { text: string; tone: 'future' | 'today' | 'past' } {
  if (days === 0) return { text: '就是今天', tone: 'today' }
  if (days > 0) return { text: `还有 ${days} 天`, tone: 'future' }
  return { text: `已过 ${Math.abs(days)} 天`, tone: 'past' }
}

export function NowMottoCountdownCard({
  now,
  isMobile = false,
  compact = false
}: NowMottoCountdownCardProps): JSX.Element {
  const today = dateKey(now)
  const storedMotto = useAppStore((s) => s.data.nowDashboard?.motto)
  const countdowns = useAppStore((s) => s.data.nowDashboard?.countdowns ?? [])
  const setMotto = useAppStore((s) => s.setMotto)
  const addCountdown = useAppStore((s) => s.addCountdown)
  const updateCountdown = useAppStore((s) => s.updateCountdown)
  const deleteCountdown = useAppStore((s) => s.deleteCountdown)

  const motto = storedMotto && storedMotto.trim().length > 0 ? storedMotto : DEFAULT_MOTTO
  const [editingMotto, setEditingMotto] = useState(false)
  const [mottoDraft, setMottoDraft] = useState(motto)

  const [editorOpen, setEditorOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<CustomCountdown | null>(null)
  const [deletePendingItem, setDeletePendingItem] = useState<CustomCountdown | null>(null)
  const [cdTitle, setCdTitle] = useState('')
  const [cdDate, setCdDate] = useState(today)

  const performDeleteCountdown = (item: CustomCountdown): void => {
    const prevList = useAppStore.getState().data.nowDashboard?.countdowns ?? []
    deleteCountdown(item.id)
    if (isMobile) {
      useAppStore.getState().pushUndo({
        label: `已删除倒计时「${item.title}」`,
        detail: item.targetDate,
        restore: () => {
          useAppStore.setState((s) => ({
            data: {
              ...s.data,
              nowDashboard: {
                ...(s.data.nowDashboard ?? {}),
                countdowns: prevList
              }
            }
          }))
          useAppStore.getState().setMotto(useAppStore.getState().data.nowDashboard?.motto ?? '')
        }
      })
    }
  }

  const openAddCountdown = (): void => {
    setEditingItem(null)
    setCdTitle('')
    setCdDate(today)
    setEditorOpen(true)
  }

  const openEditCountdown = (item: CustomCountdown): void => {
    setEditingItem(item)
    setCdTitle(item.title)
    setCdDate(item.targetDate)
    setEditorOpen(true)
  }

  const saveCountdown = (): void => {
    const clean = cdTitle.trim()
    if (!clean || !cdDate) return
    if (editingItem) {
      updateCountdown(editingItem.id, { title: clean, targetDate: cdDate })
    } else {
      addCountdown(clean, cdDate)
    }
    setEditorOpen(false)
    setEditingItem(null)
  }

  const commitMotto = (): void => {
    setMotto(mottoDraft)
    setEditingMotto(false)
  }

  const primaryCountdown = countdowns[0]

  if (compact) {
    const badge = primaryCountdown
      ? formatCountdownBadge(daysUntilCountdown(primaryCountdown.targetDate, today))
      : null
    return (
      <GlassMetrics tone="neutral" className="now-card now-card--compact now-motto-compact">
        <div className="now-card-head">
          <span className="now-card-eyebrow">
            <Quote size={13} aria-hidden="true" />
            座右铭
          </span>
          {badge && <span className={`now-cd-badge is-${badge.tone}`}>{badge.text}</span>}
        </div>
        <p className="now-motto-compact-text">{motto}</p>
        {primaryCountdown && (
          <small className="now-motto-compact-cd">
            <Hourglass size={11} aria-hidden="true" />
            {primaryCountdown.title}
          </small>
        )}
      </GlassMetrics>
    )
  }

  const editorForm = (
    <div className="now-cd-form">
      <label className="now-cd-field">
        <span>倒计时名称</span>
        <input
          value={cdTitle}
          placeholder="例如：期末考试、项目发布"
          autoFocus={!isMobile}
          onChange={(e) => setCdTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') saveCountdown()
          }}
        />
      </label>
      <div className="now-cd-field">
        <span>目标日期</span>
        <ShootDaysPicker value={cdDate} onChange={setCdDate} placeholder="选择目标日期" />
      </div>
      <div className="now-cd-form-actions">
        <button type="button" className="now-btn-ghost" onClick={() => setEditorOpen(false)}>
          取消
        </button>
        <button
          type="button"
          className="now-btn-primary"
          disabled={!cdTitle.trim() || !cdDate}
          onClick={saveCountdown}
        >
          保存
        </button>
      </div>
    </div>
  )

  return (
    <GlassMetrics tone="neutral" className="now-card now-motto-card">
      <div className="now-motto-grid">
        <div className="now-motto-section">
        <div className="now-card-head">
          <span className="now-card-eyebrow">
            <Quote size={13} aria-hidden="true" />
            座右铭
          </span>
          {!editingMotto && (
            <button
              type="button"
              className="now-mini-icon-btn"
              aria-label="编辑座右铭"
              title="编辑座右铭"
              onClick={() => {
                setMottoDraft(storedMotto ?? '')
                setEditingMotto(true)
              }}
            >
              <Pencil size={12} />
            </button>
          )}
        </div>

        {editingMotto ? (
          <div className="now-motto-editor">
            <input
              value={mottoDraft}
              autoFocus
              placeholder={DEFAULT_MOTTO}
              maxLength={80}
              onChange={(e) => setMottoDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitMotto()
                if (e.key === 'Escape') setEditingMotto(false)
              }}
            />
            <button type="button" className="now-mini-icon-btn is-accent" aria-label="保存座右铭" onClick={commitMotto}>
              <Check size={13} />
            </button>
            <button type="button" className="now-mini-icon-btn" aria-label="取消编辑" onClick={() => setEditingMotto(false)}>
              <X size={13} />
            </button>
          </div>
        ) : (
          <blockquote
            className="now-motto-quote"
            title="点击编辑座右铭"
            onClick={() => {
              setMottoDraft(storedMotto ?? '')
              setEditingMotto(true)
            }}
          >
            {motto}
          </blockquote>
        )}
      </div>

      <div className="now-countdown-section">
        <div className="now-card-head">
          <span className="now-card-eyebrow">
            <Hourglass size={13} aria-hidden="true" />
            倒计时
          </span>
          <button type="button" className="now-add-cd-btn" onClick={openAddCountdown}>
            <Plus size={12} aria-hidden="true" />
            <span>添加</span>
          </button>
        </div>

        {countdowns.length === 0 ? (
          <p className="now-cd-empty">还没有倒计时，点击「添加」记录重要节点。</p>
        ) : (
          <div className="now-cd-list">
            {countdowns.map((item) => {
              const days = daysUntilCountdown(item.targetDate, today)
              const badge = formatCountdownBadge(days)
              return (
                <div key={item.id} className="now-cd-row">
                  <button
                    type="button"
                    className="now-cd-main"
                    onClick={() => openEditCountdown(item)}
                    title="点击编辑倒计时"
                  >
                    <strong>{item.title}</strong>
                    <small>{item.targetDate}</small>
                  </button>
                  <span className={`now-cd-badge is-${badge.tone}`}>{badge.text}</span>
                  <button
                    type="button"
                    className="now-mini-icon-btn is-danger"
                    aria-label={`删除倒计时 ${item.title}`}
                    title="删除倒计时"
                    onClick={() => {
                      if (isMobile) performDeleteCountdown(item)
                      else setDeletePendingItem(item)
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              )
            })}
          </div>
        )}

        <AnimatePresence>
          {editorOpen && !isMobile && (
            <GlassModal
              key={editingItem ? `edit-cd-${editingItem.id}` : 'add-cd'}
              onMaskClick={() => setEditorOpen(false)}
              className="now-cd-modal"
              contentWidth="min(400px, calc(100vw - 2 * var(--modal-edge-x, 24px)))"
              padding="22px"
            >
              <h3>{editingItem ? '编辑倒计时' : '新建倒计时'}</h3>
              {editorForm}
            </GlassModal>
          )}
        </AnimatePresence>

        {isMobile && (
          <BottomSheet10
            open={editorOpen}
            onClose={() => setEditorOpen(false)}
            initialDetent="half"
            title={editingItem ? '编辑倒计时' : '新建倒计时'}
          >
            {editorForm}
          </BottomSheet10>
        )}
        </div>
      </div>
      <AnimatePresence>
        {!isMobile && deletePendingItem && (
          <ConfirmDialog
            key={`delete-cd-${deletePendingItem.id}`}
            message={`确定删除倒计时「${deletePendingItem.title}」？`}
            detail={`目标日期：${deletePendingItem.targetDate}`}
            onConfirm={() => {
              performDeleteCountdown(deletePendingItem)
              setDeletePendingItem(null)
            }}
            onCancel={() => setDeletePendingItem(null)}
          />
        )}
      </AnimatePresence>
    </GlassMetrics>
  )
}

export default NowMottoCountdownCard
