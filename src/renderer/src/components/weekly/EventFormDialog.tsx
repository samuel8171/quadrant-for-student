import { useEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import {
  WEEK_COLORS,
  type EventCategory,
  type Quadrant,
  type WeekEvent,
  type WeekPreset
} from '../../../../shared/types'
import { findCategoryForWeekItem, resolveCategories } from '../../../../shared/categories'
import { QUADRANT_META } from '../../lib/quadrantMath'
import {
  MAX_DURATION_MIN,
  MIN_DURATION_MIN,
  clampEndForDuration,
  clampEventTimes,
  clampStartForDuration,
  validateEventTimes,
  normalizeDuration
} from '../../lib/weekRules'
import { useAppStore } from '../../state/appStore'
import { overlappingCourses } from '../../../../shared/timetable'
import CategoryPicker from '../CategoryPicker'
import ConfirmDialog from '../ConfirmDialog'
import { ElasticTabs } from '../dawn/ElasticTabs'
import { TimeWheelPicker, formatMinToTime, parseTimeToMin } from '../dawn/WheelPicker'
import GlassModal, { shouldAutoFocusModalInput } from '../glass/GlassModal'
import { useModalClosing } from '../../hooks/useModalClosing'
import { isMobileViewport } from '../../lib/responsiveLayout'

export type WeeklyFormState =
  | { kind: 'preset-create' }
  | { kind: 'preset-edit'; preset: WeekPreset }
  | { kind: 'event-create'; date: string; startMin: number; presetId?: string }
  | { kind: 'event-edit'; event: WeekEvent }

interface Props {
  form: WeeklyFormState
  onClose: () => void
}

const QUICK_DURATIONS = [30, 60, 90, 120, 150, 180, 240]
const CREATE_MODE_ITEMS = [
  { value: 'custom' as const, label: '自定义' },
  { value: 'preset' as const, label: '从事件预设' }
]

interface FieldState {
  title: string
  color: string
  categoryId?: string
  quadrant: Quadrant
  remark: string
  error: string
  durationMin: number
  customDuration: boolean
  startMin: number
  endMin: number
  showInQuadrant: boolean
  lockDuration: boolean
}

function initState(
  form: WeeklyFormState,
  presets: WeekPreset[] = [],
  categories: readonly EventCategory[] = []
): FieldState {
  const defaultCat = categories[0]
  if (form.kind === 'preset-edit') {
    const matched = findCategoryForWeekItem(categories, form.preset)
    return {
      title: form.preset.title,
      color: matched?.color ?? form.preset.color,
      categoryId: matched?.id ?? form.preset.categoryId,
      quadrant: form.preset.quadrant,
      remark: form.preset.remark,
      error: '',
      durationMin: form.preset.durationMin,
      customDuration: false,
      startMin: 420,
      endMin: 480,
      showInQuadrant: false,
      lockDuration: false
    }
  }
  if (form.kind === 'event-edit') {
    const matched = findCategoryForWeekItem(categories, form.event)
    return {
      title: form.event.title,
      color: matched?.color ?? form.event.color,
      categoryId: matched?.id ?? form.event.categoryId,
      quadrant: form.event.quadrant,
      remark: form.event.remark,
      error: '',
      durationMin: 60,
      customDuration: false,
      startMin: form.event.startMin,
      endMin: form.event.endMin,
      showInQuadrant: form.event.showInQuadrant,
      lockDuration: false
    }
  }
  if (form.kind === 'event-create') {
    const preset = form.presetId ? presets.find((item) => item.id === form.presetId) : undefined
    const matched = preset ? findCategoryForWeekItem(categories, preset) : defaultCat
    const duration = preset?.durationMin ?? 60
    const startMin = clampStartForDuration(form.startMin, duration)
    const times = clampEventTimes(startMin, startMin + duration)
    return {
      title: preset?.title ?? '',
      color: matched?.color ?? preset?.color ?? WEEK_COLORS[0],
      categoryId: matched?.id ?? preset?.categoryId,
      quadrant: preset?.quadrant ?? 1,
      remark: preset?.remark ?? '',
      error: '',
      durationMin: duration,
      customDuration: false,
      startMin: times.startMin,
      endMin: times.endMin,
      showInQuadrant: false,
      lockDuration: false
    }
  }
  return {
    title: '',
    color: defaultCat?.color ?? WEEK_COLORS[0],
    categoryId: defaultCat?.id,
    quadrant: 1,
    remark: '',
    error: '',
    durationMin: 60,
    customDuration: false,
    startMin: 420,
    endMin: 480,
    showInQuadrant: false,
    lockDuration: false
  }
}

export default function EventFormDialog({ form, onClose }: Props): JSX.Element {
  const { closing, close, reopen, finish: finishClose } = useModalClosing(onClose)
  const addPreset = useAppStore((s) => s.addPreset)
  const updatePreset = useAppStore((s) => s.updatePreset)
  const deletePreset = useAppStore((s) => s.deletePreset)
  const addWeekEvent = useAppStore((s) => s.addWeekEvent)
  const updateWeekEvent = useAppStore((s) => s.updateWeekEvent)
  const deleteWeekEvent = useAppStore((s) => s.deleteWeekEvent)
  const weekPresets = useAppStore((s) => s.data.weekPresets)
  const storedCategories = useAppStore((s) => s.data.categories)
  const categories = resolveCategories(storedCategories)
  const timetable = useAppStore((s) => s.data.timetable)

  const [fields, setFields] = useState<FieldState>(() => initState(form, weekPresets, categories))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [mode, setMode] = useState<'custom' | 'preset'>('custom')
  const [selectedPresetId, setSelectedPresetId] = useState('')
  const prevFormRef = useRef(form)

  useEffect(() => {
    if (prevFormRef.current !== form) {
      prevFormRef.current = form
      reopen()
    }
  }, [form, reopen])

  useEffect(() => {
    setFields(initState(form, weekPresets, resolveCategories(useAppStore.getState().data.categories)))
    setMode(form.kind === 'event-create' && form.presetId ? 'preset' : 'custom')
    setSelectedPresetId(form.kind === 'event-create' ? form.presetId ?? '' : '')
  }, [form, weekPresets])

  const isPreset = form.kind === 'preset-create' || form.kind === 'preset-edit'
  const isEdit = form.kind === 'preset-edit' || form.kind === 'event-edit'
  const eventDate = form.kind === 'event-create' ? form.date : form.kind === 'event-edit' ? form.event.date : null
  const courseConflicts = eventDate ? overlappingCourses(timetable, eventDate, fields.startMin, fields.endMin) : []
  /*
   * 下拉里的预设与左侧面板**用同一个顺序**：都取 `weekPresets` 的数组顺序。
   * 面板曾按 `createdAt` 重排，而下拉这里也照抄了一份；两者一旦分叉，用户
   * 在面板里拖出来的顺序到下拉里就对不上。数组顺序是唯一真源（见
   * `weekRules.reorderPresetsInList`）。
   */
  const sortedPresets = weekPresets

  const startTimeStr = formatMinToTime(Math.min(23 * 60 + 55, Math.max(7 * 60, fields.startMin)))
  const endTimeStr = formatMinToTime(Math.min(24 * 60, Math.max(7 * 60, fields.endMin)))
  const customDurationStr = formatMinToTime(Math.min(MAX_DURATION_MIN, Math.max(MIN_DURATION_MIN, fields.durationMin)))

  const applyPreset = (presetId: string): void => {
    setSelectedPresetId(presetId)
    const preset = weekPresets.find((p) => p.id === presetId)
    if (!preset) return
    const matched = findCategoryForWeekItem(categories, preset)
    const duration = preset.durationMin
    const start = clampStartForDuration(fields.startMin, duration)
    setFields((f) => ({
      ...f,
      title: preset.title,
      color: matched?.color ?? preset.color,
      categoryId: matched?.id ?? preset.categoryId,
      quadrant: preset.quadrant,
      remark: preset.remark,
      startMin: start,
      endMin: start + duration,
      durationMin: duration,
      customDuration: false,
      error: ''
    }))
  }

  const setStartTime = (value: number): void => {
    if (!fields.lockDuration) {
      setFields((f) => ({ ...f, startMin: value, error: '' }))
      return
    }
    const duration = normalizeDuration(fields.endMin - fields.startMin)
    const start = clampStartForDuration(value, duration)
    setFields((f) => ({ ...f, startMin: start, endMin: start + duration, error: '' }))
  }

  const setEndTime = (value: number): void => {
    if (!fields.lockDuration) {
      setFields((f) => ({ ...f, endMin: value, error: '' }))
      return
    }
    const duration = normalizeDuration(fields.endMin - fields.startMin)
    const end = clampEndForDuration(value, duration)
    setFields((f) => ({ ...f, startMin: end - duration, endMin: end, error: '' }))
  }

  const switchMode = (next: 'custom' | 'preset'): void => {
    setMode(next)
    if (next === 'custom') {
      const customForm = form.kind === 'event-create' ? { ...form, presetId: undefined } : form
      setFields(initState(customForm, weekPresets, categories))
      setSelectedPresetId('')
    }
  }

  const save = (): void => {
    const title = fields.title.trim()
    if (!title) {
      setFields((f) => ({ ...f, error: '请输入标题' }))
      return
    }
    if (isPreset) {
      const duration = normalizeDuration(fields.durationMin)
      if (fields.durationMin < MIN_DURATION_MIN || fields.durationMin > MAX_DURATION_MIN) {
        setFields((f) => ({ ...f, error: `时长需在${MIN_DURATION_MIN}分钟到10小时之间` }))
        return
      }
      if (form.kind === 'preset-create') {
        addPreset({
          title,
          color: fields.color,
          categoryId: fields.categoryId,
          quadrant: fields.quadrant,
          durationMin: duration,
          remark: fields.remark
        })
      } else {
        updatePreset(form.preset.id, {
          title,
          color: fields.color,
          categoryId: fields.categoryId,
          quadrant: fields.quadrant,
          durationMin: duration,
          remark: fields.remark
        })
      }
      close()
      return
    }
    const timeError = validateEventTimes(fields.startMin, fields.endMin)
    if (timeError) {
      setFields((f) => ({ ...f, error: timeError }))
      return
    }
    const times = clampEventTimes(fields.startMin, fields.endMin)
    if (form.kind === 'event-create') {
      const result = addWeekEvent({
        date: form.date,
        title,
        color: fields.color,
        categoryId: fields.categoryId,
        quadrant: fields.quadrant,
        startMin: times.startMin,
        endMin: times.endMin,
        remark: fields.remark,
        showInQuadrant: fields.showInQuadrant,
        presetId: selectedPresetId || undefined
      })
      if (!result.ok) {
        setFields((f) => ({ ...f, error: '该象限事件已达30个，无法继续添加' }))
        return
      }
    } else {
      const result = updateWeekEvent(form.event.id, {
        title,
        color: fields.color,
        categoryId: fields.categoryId,
        quadrant: fields.quadrant,
        startMin: times.startMin,
        endMin: times.endMin,
        remark: fields.remark,
        showInQuadrant: fields.showInQuadrant
      })
      if (!result.ok) {
        setFields((f) => ({ ...f, error: result.reason === 'commitment-schedule'
          ? '此排程需要在事项期限内，且只关联原四象限卡片。' : '该象限事件已达30个，无法继续添加' }))
        return
      }
    }
    close()
  }

  const doDelete = (): void => {
    const pushUndo = useAppStore.getState().pushUndo
    if (form.kind === 'preset-edit') {
      const target = form.preset
      const prevPresets = useAppStore.getState().data.weekPresets
      deletePreset(target.id)
      pushUndo({
        label: `已删除预设「${target.title}」`,
        restore: () => {
          useAppStore.setState((s) => ({ data: { ...s.data, weekPresets: prevPresets } }))
          useAppStore.getState().updatePreset(target.id, { remark: target.remark })
        }
      })
    }
    if (form.kind === 'event-edit') {
      const target = form.event
      const prevData = useAppStore.getState().data
      const prevWeekEvents = prevData.weekEvents
      const prevEvents = prevData.events
      deleteWeekEvent(target.id)
      pushUndo({
        label: `已删除日程「${target.title}」`,
        restore: () => {
          useAppStore.setState((s) => ({
            data: { ...s.data, weekEvents: prevWeekEvents, events: prevEvents }
          }))
          useAppStore.getState().updateWeekEvent(target.id, { remark: target.remark })
        }
      })
    }
    close()
  }

  const titleText =
    form.kind === 'preset-create'
      ? '新建事件预设'
      : form.kind === 'preset-edit'
        ? '编辑事件预设'
        : form.kind === 'event-create'
          ? '新建事件'
          : '编辑事件'

  return (
    <>
      {/*
       * 外壳改用 `GlassModal`（2026-09-25）。
       *
       * 这是全应用最后一个还在用老壳（`.modal-mask > .modal.weekly-dialog`）的弹窗 ——
       * 逐按钮点过一遍（`tmp/popup-inventory.mjs`）：日视图里「添加」「新建预设」
       * 点出来的浮层清单里只有 `div.modal-mask`，没有 `.gs-plate`，也就是**唯一没有玻璃的弹出物**。
       *
       * 改完之后它与其余六个弹窗共用同一套外壳：材质板 + 圆角 + 内容层限高。
       * 两点注意：
       *  · 旧壳的 460px 宽（`.weekly-dialog`）由 `.modal.glass-host` 的 `width:auto` 让位，
       *    宽度改由 `contentWidth` 表达：412 + 2×24 内边距 = 460，与原尺寸逐像素一致；
       *  · 表单字段多、在小屏上会很高 —— 限高滚动由 GlassModal 的 `.gs-dialog-body` 兜住
       *    （那条规则本来就是为这个弹窗写的，见 glass.css §七）。
       */}
      <GlassModal
        closing={closing} onExitComplete={finishClose} onReopen={reopen}
        onMaskClick={close}
        className="weekly-dialog"
        contentWidth="min(460px, calc(100vw - 2 * var(--modal-edge-x, 24px)))"
      >
        <h3>{titleText}</h3>
        {form.kind === 'event-create' && (
          <div className="modal-field">
            <ElasticTabs
              className="create-mode-tabs"
              size="sm"
              fullWidth
              semantics="pressed"
              ariaLabel="事件创建方式"
              value={mode}
              onChange={switchMode}
              items={CREATE_MODE_ITEMS}
            />
            {mode === 'preset' && (
              <select
                className="preset-select"
                value={selectedPresetId}
                onChange={(e) => applyPreset(e.target.value)}
              >
                <option value="">选择事件预设</option>
                {sortedPresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        <label className="modal-field">
          标题
          <input
            value={fields.title}
            autoFocus={shouldAutoFocusModalInput()}
            placeholder="输入事件标题"
            onChange={(e) => setFields((f) => ({ ...f, title: e.target.value, error: '' }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                save()
              }
              if (e.key === 'Escape') close()
            }}
          />
        </label>
        <div className="modal-field">
          分类
          <CategoryPicker
            value={fields.categoryId}
            onChange={(cat) => {
              if (!cat) return
              setFields((f) => ({ ...f, categoryId: cat.id, color: cat.color, error: '' }))
            }}
          />
        </div>
        <div className="modal-field">
          重要紧急程度
          <div className="quad-row">
            {([1, 2, 3, 4] as Quadrant[]).map((q) => (
              <button
                key={q}
                type="button"
                className={`quad-option${fields.quadrant === q ? ' selected' : ''}`}
                onClick={() => setFields((f) => ({ ...f, quadrant: q, error: '' }))}
              >
                <span className="quad-dot" style={{ background: QUADRANT_META[q].color }} />
                <span>{QUADRANT_META[q].label}</span>
              </button>
            ))}
          </div>
        </div>
        {!isPreset && (
          <label className="modal-field">
            <span className="toggle-row">
              <input
                type="checkbox"
                checked={fields.showInQuadrant}
                onChange={(e) =>
                  setFields((f) => ({ ...f, showInQuadrant: e.target.checked, error: '' }))
                }
              />
              在四象限中呈现
            </span>
          </label>
        )}
        {isPreset ? (
          <div className="modal-field">
            事件时间长度
            <div className="duration-row">
              {QUICK_DURATIONS.map((duration) => (
                <button
                  key={duration}
                  type="button"
                  className={`duration-chip${
                    !fields.customDuration && fields.durationMin === duration ? ' selected' : ''
                  }`}
                  onClick={() =>
                    setFields((f) => ({
                      ...f,
                      durationMin: duration,
                      customDuration: false,
                      error: ''
                    }))
                  }
                >
                  {duration / 60}小时
                </button>
              ))}
              <button
                type="button"
                className={`duration-chip${fields.customDuration ? ' selected' : ''}`}
                onClick={() => setFields((f) => ({ ...f, customDuration: true, error: '' }))}
              >
                自定义
              </button>
            </div>
            {fields.customDuration && (
              <div className="duration-custom">
                <TimeWheelPicker
                  value={customDurationStr}
                  minTime="00:05"
                  maxTime="10:00"
                  stepMin={5}
                  ariaLabel="自定义时长（小时:分钟）"
                  onChange={(nextTime) => {
                    const mins = parseTimeToMin(nextTime)
                    if (mins !== null) {
                      setFields((f) => ({ ...f, durationMin: mins, error: '' }))
                    }
                  }}
                />
              </div>
            )}
          </div>
        ) : (
          <div className="modal-field">
            <div className="time-head">
              <span>时间</span>
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={fields.lockDuration}
                  onChange={(e) =>
                    setFields((f) => ({ ...f, lockDuration: e.target.checked, error: '' }))
                  }
                />
                锁定时长
              </label>
            </div>
            <div className="time-row">
              <span className="time-label">开始</span>
              <TimeWheelPicker
                value={startTimeStr}
                minTime="07:00"
                maxTime="23:55"
                stepMin={5}
                ariaLabel="开始时间"
                onChange={(nextTime) => {
                  const mins = parseTimeToMin(nextTime)
                  if (mins !== null) setStartTime(mins)
                }}
              />
            </div>
            <div className="time-row">
              <span className="time-label">截止</span>
              <TimeWheelPicker
                value={endTimeStr}
                minTime="07:00"
                maxTime="24:00"
                stepMin={5}
                endHour24
                ariaLabel="截止时间"
                onChange={(nextTime) => {
                  const mins = parseTimeToMin(nextTime)
                  if (mins !== null) setEndTime(mins)
                }}
              />
            </div>
          </div>
        )}
        <label className="modal-field">
          备注
          <textarea
            value={fields.remark}
            rows={3}
            placeholder="可选"
            onChange={(e) => setFields((f) => ({ ...f, remark: e.target.value }))}
          />
        </label>
        {fields.error && <div className="dialog-error">{fields.error}</div>}
        {courseConflicts.length > 0 && <p className="planner-error" role="status">与课程重叠：{courseConflicts.map((course) => course.title).join('、')}</p>}
        <div className="modal-actions">
          {isEdit && (
            <button
              className="modal-btn danger"
              onClick={() => {
                if (isMobileViewport()) doDelete()
                else setConfirmDelete(true)
              }}
            >
              <Trash2 size={14} />
              删除
            </button>
          )}
          <span className="modal-spacer" />
          <button className="modal-btn" onClick={close}>
            取消
          </button>
          <button className="modal-btn primary" onClick={save}>
            {courseConflicts.length ? '仍然保存' : '保存'}
          </button>
        </div>
      </GlassModal>
      {confirmDelete && (
        <ConfirmDialog
          message="确定删除？此操作不可撤销。"
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  )
}
