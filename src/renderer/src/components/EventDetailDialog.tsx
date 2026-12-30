import { useEffect, useState } from 'react'
import { ImagePlus, Trash2, X } from 'lucide-react'
import type { Quadrant, QuadrantEvent } from '../../../shared/types'
import { MAX_EVENT_PHOTOS } from '../../../shared/types'
import { autoEventWidth, QUADRANT_META } from '../lib/quadrantMath'
import { useModalClosing } from '../hooks/useModalClosing'
import { usePhotoUrls } from '../hooks/usePhotoUrls'
import { isMobileViewport } from '../lib/responsiveLayout'
import CategoryPicker from './CategoryPicker'
import ConfirmDialog from './ConfirmDialog'
import { ShootDaysPicker, todayDateKeyLocal } from './dawn/ShootDays'
import { TimeWheelPicker } from './dawn/WheelPicker'
import GlassModal, { shouldAutoFocusModalInput } from './glass/GlassModal'

interface Props {
  event: QuadrantEvent
  onSave: (patch: Partial<QuadrantEvent>) => void
  onClose: () => void
  onAddPhotos: () => void
  onDeletePhoto: (photoId: string) => void
  photoBusy: boolean
  photoFailed: boolean
  onPlan?: () => void
}

function splitLocalDateTime(value: string): { date: string; time: string } {
  if (!value) return { date: '', time: '' }
  const [date = '', time = ''] = value.split('T')
  return { date, time: time.slice(0, 5) }
}

function combineLocalDateTime(date: string, time: string, fallbackTime: string): string {
  if (!date) return ''
  return `${date}T${time || fallbackTime}`
}

export default function EventDetailDialog({
  event, onSave, onClose, onAddPhotos, onDeletePhoto, photoBusy, photoFailed, onPlan
}: Props): JSX.Element {
  const { closing, close, reopen, finish: finishClose } = useModalClosing(onClose)
  const {
    text: title,
    quadrant: eventQuadrant,
    remark: eventRemark,
    deadline: eventDeadline,
    escalateAt: eventEscalateAt,
    categoryId: eventCategoryId
  } = event
  const [text, setText] = useState(title)
  const [quadrant, setQuadrant] = useState<Quadrant>(eventQuadrant)
  const [categoryId, setCategoryId] = useState<string | undefined>(eventCategoryId)
  const [remark, setRemark] = useState(eventRemark)
  const [deadline, setDeadline] = useState(toLocalInput(eventDeadline))
  const [escalateAt, setEscalateAt] = useState(toLocalInput(eventEscalateAt))
  const [photoToDelete, setPhotoToDelete] = useState<string | null>(null)
  const photos = event.photos ?? []
  const urls = usePhotoUrls(photos)

  useEffect(() => {
    setText(title)
    setQuadrant(eventQuadrant)
    setCategoryId(eventCategoryId)
    setRemark(eventRemark)
    setDeadline(toLocalInput(eventDeadline))
    setEscalateAt(toLocalInput(eventEscalateAt))
  }, [title, eventQuadrant, eventCategoryId, eventRemark, eventDeadline, eventEscalateAt])

  const deadlineParts = splitLocalDateTime(deadline)
  const escalateParts = splitLocalDateTime(escalateAt)

  const save = (): void => {
    const trimmed = text.trim()
    if (!trimmed) return
    onSave({
      ...(trimmed === event.text && Boolean(categoryId) === Boolean(event.categoryId)
        ? {}
        : { text: trimmed, width: autoEventWidth(trimmed, Boolean(categoryId)) }),
      quadrant,
      categoryId,
      remark,
      deadline: fromLocalInput(deadline),
      escalateAt:
        (quadrant === 2 || quadrant === 3) && escalateAt
          ? fromLocalInput(escalateAt)
          : undefined
    })
    close()
  }

  return (<>
    <GlassModal closing={closing} onExitComplete={finishClose} onReopen={reopen} onMaskClick={close}>
      <div className="event-detail-body" data-tutorial-id="event-detail-modal">
      <h3>事件详细信息</h3>
      <label className="modal-field">
        名称
        <input value={text} onChange={(e) => setText(e.target.value)} autoFocus={shouldAutoFocusModalInput()} />
      </label>
      <label className="modal-field">
        所属象限
        <select value={quadrant} onChange={(e) => setQuadrant(Number(e.target.value) as Quadrant)}>
          {([1, 2, 3, 4] as Quadrant[]).map((q) => (
            <option key={q} value={q}>
              {QUADRANT_META[q].label}
            </option>
          ))}
        </select>
      </label>
      <div className="modal-field">
        分类
        <CategoryPicker
          value={categoryId}
          allowNone
          onChange={(cat) => setCategoryId(cat?.id)}
        />
      </div>
      <label className="modal-field">
        备注
        <textarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          rows={3}
        />
      </label>
      <div className="modal-field">
        <span>截止时间</span>
        <div className="dawn-datetime-row">
          <ShootDaysPicker
            value={deadlineParts.date || null}
            placeholder="选择日期"
            ariaLabel="截止日期"
            clearable
            onClear={() => setDeadline('')}
            onChange={(nextDate) =>
              setDeadline(combineLocalDateTime(nextDate, deadlineParts.time, '23:55'))
            }
          />
          <TimeWheelPicker
            value={deadlineParts.time}
            placeholder="时间"
            minTime="00:00"
            maxTime="23:55"
            stepMin={5}
            ariaLabel="截止时间"
            onChange={(nextTime) =>
              setDeadline(combineLocalDateTime(deadlineParts.date || todayDateKeyLocal(), nextTime, '23:55'))
            }
          />
          {deadline && (
            <button
              type="button"
              className="dawn-datetime-clear"
              aria-label="清除截止时间"
              title="清除截止时间"
              onClick={() => setDeadline('')}
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {(quadrant === 2 || quadrant === 3) && (
        <div className="modal-field">
          <span>转为紧急时间</span>
          <div className="dawn-datetime-row">
            <ShootDaysPicker
              value={escalateParts.date || null}
              placeholder="选择日期"
              ariaLabel="转为紧急日期"
              clearable
              onClear={() => setEscalateAt('')}
              onChange={(nextDate) =>
                setEscalateAt(combineLocalDateTime(nextDate, escalateParts.time, '09:00'))
              }
            />
            <TimeWheelPicker
              value={escalateParts.time}
              placeholder="时间"
              minTime="00:00"
              maxTime="23:55"
              stepMin={5}
              ariaLabel="转为紧急时间"
              onChange={(nextTime) =>
                setEscalateAt(combineLocalDateTime(escalateParts.date || todayDateKeyLocal(), nextTime, '09:00'))
              }
            />
            {escalateAt && (
              <button
                type="button"
                className="dawn-datetime-clear"
                aria-label="清除转为紧急时间"
                title="清除转为紧急时间"
                onClick={() => setEscalateAt('')}
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
      <section className="event-detail-photos" aria-label="事件照片">
        <div className="event-detail-photo-header">
          <span>照片 {photos.length}/{MAX_EVENT_PHOTOS}</span>
          <button type="button" className="modal-btn event-detail-photo-add" onClick={onAddPhotos}
            disabled={photoBusy || photos.length >= MAX_EVENT_PHOTOS}>
            <ImagePlus size={16} aria-hidden="true" />
            {photoBusy ? '正在添加…' : '添加照片'}
          </button>
        </div>
        {photoFailed && <p className="event-detail-photo-status" role="status">照片添加失败，请重新选择。</p>}
        {photos.length > 0 && (
          <ul className="event-detail-photo-list">
            {photos.map((id, index) => (
              <li key={id}>
                {urls[index]
                  ? <img src={urls[index]!} alt={`第 ${index + 1} 张照片`} />
                  : <span className="event-detail-photo-placeholder">照片 {index + 1}</span>}
                <button type="button" className="event-detail-photo-delete"
                  aria-label={`删除第 ${index + 1} 张照片`} disabled={photoBusy}
                  onClick={() => {
                    if (isMobileViewport()) onDeletePhoto(id)
                    else setPhotoToDelete(id)
                  }}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="modal-actions">
        {onPlan && <button type="button" className="modal-btn" onClick={onPlan}>绑定到某天／某周</button>}
        <button className="modal-btn" onClick={close}>
          取消
        </button>
        <button className="modal-btn primary" onClick={save} disabled={!text.trim()}>
          保存
        </button>
      </div>
      </div>
    </GlassModal>
    {photoToDelete && (
      <ConfirmDialog message="确定删除这张照片？"
        onConfirm={() => onDeletePhoto(photoToDelete)}
        onCancel={() => setPhotoToDelete(null)}
      />
    )}
  </>)
}

function toLocalInput(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromLocalInput(value: string): string | undefined {
  return value ? new Date(value).toISOString() : undefined
}
