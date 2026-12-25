import { useModalClosing } from '../hooks/useModalClosing'
import GlassModal from './glass/GlassModal'

interface Props {
  title?: string
  message: string
  /** 可选的补充说明（同步差异摘要、影响范围等），支持换行。 */
  detail?: string
  /** `detail` 中是否含⚠️警示，决定其配色。 */
  warning?: boolean
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({
  title = '确认操作',
  message,
  detail,
  warning,
  confirmLabel = '确认',
  cancelLabel = '取消',
  onConfirm,
  onCancel
}: Props): JSX.Element {
  const { closing, close, reopen, finish: finishClose } = useModalClosing(onCancel)
  return (
    <GlassModal
      closing={closing} onExitComplete={finishClose} onReopen={reopen}
      onMaskClick={close}
      className="confirm-modal"
      /* 原 `.confirm-modal` 的外宽是 360px；GlassModal 内边距已移入 `.gs-dialog-body`，contentWidth 即外宽 */
      contentWidth="min(360px, calc(100vw - 2 * var(--modal-edge-x, 24px)))"
    >
      <h3>{title}</h3>
      <p className="confirm-message">{message}</p>
      {detail && <div className={`confirm-detail${warning ? ' warning' : ''}`}>{detail}</div>}
      <div className="modal-actions">
        <button className="modal-btn" autoFocus onClick={close}>
          {cancelLabel}
        </button>
        <button
          className="modal-btn primary"
          onClick={() => {
            onConfirm()
            close()
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </GlassModal>
  )
}
