import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calendar, Clock, Plus, Repeat, SlidersHorizontal, Tag, X } from 'lucide-react'
import { resolveCategories } from '../../../../shared/categories'
import type { NoteItem, NoteRepeatRule } from '../../../../shared/notes'
import { useAppStore } from '../../state/appStore'
import { MOBILE_BREAKPOINT } from '../../lib/responsiveLayout'
import CategoryPicker from '../CategoryPicker'
import { BottomSheet10 } from '../dawn/BottomSheet10'
import { PinToTop } from '../dawn/PinToTop'
import { PlainWordsDate } from '../dawn/PlainWordsDate'
import { formatTimeMin, type PlainWordsDateResult } from '../dawn/plainWordsDateParser'
import { RepeatRule } from '../dawn/RepeatRule'
import { expandRepeatDates, formatRepeatRuleText, type ParsedRepeatRule } from '../dawn/repeatRuleParser'
import { ShootDays, ShootDaysPicker, todayDateKeyLocal } from '../dawn/ShootDays'
import { StarSpark } from '../dawn/StarSpark'
import { TimeWheelPicker, parseTimeToMin } from '../dawn/WheelPicker'

export function toNoteRepeatRule(parsed: ParsedRepeatRule | null): NoteRepeatRule | undefined {
  if (!parsed) return undefined
  return {
    freq: parsed.freq,
    interval: Math.max(1, Math.min(365, Math.round(parsed.interval))),
    ...(parsed.weekdays && parsed.weekdays.length > 0 ? { weekdays: [...parsed.weekdays] } : {}),
    ...(parsed.monthDay !== undefined ? { monthDay: parsed.monthDay } : {}),
    ...(parsed.until ? { until: parsed.until } : {}),
    ...(parsed.label ? { label: parsed.label } : {})
  }
}

export function formatNoteRepeatInput(rule: NoteRepeatRule | undefined): string {
  if (!rule) return ''
  if (rule.label && rule.label.trim()) return rule.label.trim()
  return formatRepeatRuleText({
    freq: rule.freq,
    interval: rule.interval,
    weekdays: rule.weekdays,
    monthDay: rule.monthDay,
    until: rule.until
  }).label
}

function useIsMobileViewport(): boolean {
  const [mobile, setMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= MOBILE_BREAKPOINT : false
  )
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = (): void => setMobile(window.innerWidth <= MOBILE_BREAKPOINT)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return mobile
}

export interface NotesComposerProps {
  /** When provided, composer acts as an editor for this note */
  editingNote?: NoteItem | null
  onFinishEdit?: () => void
}

export default function NotesComposer({
  editingNote = null,
  onFinishEdit
}: NotesComposerProps): JSX.Element {
  const addNote = useAppStore((s) => s.addNote)
  const updateNote = useAppStore((s) => s.updateNote)
  const storedCategories = useAppStore((s) => s.data.categories)
  const categories = useMemo(() => resolveCategories(storedCategories), [storedCategories])
  const isMobile = useIsMobileViewport()

  const isEditing = Boolean(editingNote)

  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [dueDate, setDueDate] = useState<string | undefined>(undefined)
  const [dueTimeMin, setDueTimeMin] = useState<number | undefined>(undefined)
  const [manualDateLocked, setManualDateLocked] = useState(false)
  const [manualTimeLocked, setManualTimeLocked] = useState(false)
  const [repeatText, setRepeatText] = useState('')
  const [repeatRule, setRepeatRule] = useState<NoteRepeatRule | undefined>(undefined)
  const [repeatDates, setRepeatDates] = useState<string[]>([])
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined)
  const [pinned, setPinned] = useState(false)
  const [starred, setStarred] = useState(false)

  const [optionsOpen, setOptionsOpen] = useState(false)
  const [showSyncedCalendar, setShowSyncedCalendar] = useState(false)
  const [showRepeatPanel, setShowRepeatPanel] = useState(false)
  const [showCategoryPanel, setShowCategoryPanel] = useState(false)

  // Hydrate fields when editingNote changes
  useEffect(() => {
    if (editingNote) {
      setTitle(editingNote.title)
      setBody(editingNote.body)
      setDueDate(editingNote.dueDate)
      setDueTimeMin(editingNote.dueTimeMin)
      setManualDateLocked(Boolean(editingNote.dueDate))
      setManualTimeLocked(editingNote.dueTimeMin !== undefined)
      setRepeatText(formatNoteRepeatInput(editingNote.repeatRule))
      setRepeatRule(editingNote.repeatRule)
      if (editingNote.repeatRule) {
        const anchor = editingNote.dueDate ?? todayDateKeyLocal()
        const end = new Date()
        end.setDate(end.getDate() + 90)
        const endKey = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`
        setRepeatDates(expandRepeatDates(editingNote.repeatRule, anchor, anchor, endKey))
      } else {
        setRepeatDates([])
      }
      setCategoryId(editingNote.categoryId)
      setPinned(editingNote.pinned)
      setStarred(editingNote.starred)
      setOptionsOpen(true)
      setShowRepeatPanel(Boolean(editingNote.repeatRule))
    }
  }, [editingNote])

  const resetDraft = useCallback(() => {
    setTitle('')
    setBody('')
    setDueDate(undefined)
    setDueTimeMin(undefined)
    setManualDateLocked(false)
    setManualTimeLocked(false)
    setRepeatText('')
    setRepeatRule(undefined)
    setRepeatDates([])
    setCategoryId(undefined)
    setPinned(false)
    setStarred(false)
    setOptionsOpen(false)
    setShowSyncedCalendar(false)
    setShowRepeatPanel(false)
    setShowCategoryPanel(false)
  }, [])

  const handleParsedDate = useCallback(
    (result: PlainWordsDateResult) => {
      if (!manualDateLocked) {
        setDueDate(result.dateKey ?? undefined)
      }
      if (!manualTimeLocked) {
        setDueTimeMin(result.timeMin ?? undefined)
      }
    },
    [manualDateLocked, manualTimeLocked]
  )

  const handleCalendarAnchorClick = useCallback((dateKey: string, timeMin: number | null) => {
    setDueDate(dateKey)
    setManualDateLocked(true)
    if (timeMin !== null) {
      setDueTimeMin(timeMin)
      setManualTimeLocked(true)
    }
    setOptionsOpen(true)
    setShowSyncedCalendar(true)
  }, [])

  const handleRepeatRuleChange = useCallback(
    (parsed: ParsedRepeatRule | null, highlighted: string[]) => {
      setRepeatRule(toNoteRepeatRule(parsed))
      setRepeatDates(highlighted)
      if (parsed && !dueDate) {
        setDueDate(highlighted[0] ?? todayDateKeyLocal())
      }
      if (parsed?.timeMin !== undefined && !manualTimeLocked) {
        setDueTimeMin(parsed.timeMin)
      }
    },
    [dueDate, manualTimeLocked]
  )

  // Expand repeat dates across a generous 90-day window so ShootDays highlights stay accurate across months
  const calendarHighlights = useMemo<ReadonlySet<string>>(() => {
    if (!repeatRule) return new Set(repeatDates)
    const anchor = dueDate ?? todayDateKeyLocal()
    const startD = new Date()
    startD.setDate(startD.getDate() - 14)
    const endD = new Date()
    endD.setDate(endD.getDate() + 120)
    const fmt = (d: Date): string =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return new Set(expandRepeatDates(repeatRule, anchor, fmt(startD), fmt(endD)))
  }, [repeatRule, repeatDates, dueDate])

  const selectedCategory = useMemo(
    () => (categoryId ? categories.find((c) => c.id === categoryId) : undefined),
    [categories, categoryId]
  )

  const canSubmit = title.trim().length > 0 || body.trim().length > 0

  const handleSubmit = (): void => {
    if (!canSubmit) return
    if (editingNote) {
      updateNote(editingNote.id, {
        title: title.trim() || body.trim().split(/\r?\n/, 1)[0].slice(0, 48),
        body,
        dueDate,
        dueTimeMin,
        repeatRule,
        categoryId,
        pinned,
        starred
      })
      onFinishEdit?.()
      resetDraft()
      return
    }
    const created = addNote({
      title,
      body,
      dueDate,
      dueTimeMin,
      repeatRule,
      categoryId,
      pinned,
      starred
    })
    if (created) {
      resetDraft()
    }
  }

  const timeString = dueTimeMin !== undefined ? formatTimeMin(dueTimeMin) : ''

  const richOptionsContent = (
    <div className="notes-composer-options">
      <textarea
        className="notes-composer-body"
        rows={isEditing ? 4 : 2}
        value={body}
        placeholder="补充备忘细节、链接或清单…"
        aria-label="随记正文"
        onChange={(e) => setBody(e.target.value)}
      />

      <div className="notes-composer-pickers">
        <div className="notes-picker-slot">
          <ShootDaysPicker
            value={dueDate ?? null}
            highlights={calendarHighlights}
            clearable
            placeholder="提醒日期"
            ariaLabel="选择提醒日期"
            onChange={(d) => {
              setDueDate(d)
              setManualDateLocked(true)
            }}
            onClear={() => {
              setDueDate(undefined)
              setManualDateLocked(false)
            }}
          />
          <button
            type="button"
            className={`notes-mini-toggle${showSyncedCalendar ? ' is-active' : ''}`}
            aria-expanded={showSyncedCalendar}
            onClick={() => setShowSyncedCalendar((v) => !v)}
            title="展开同步日历预览"
          >
            <Calendar size={14} aria-hidden="true" />
            <span>{showSyncedCalendar ? '收起日历' : '日历预览'}</span>
          </button>
        </div>

        <div className="notes-picker-slot">
          <TimeWheelPicker
            value={timeString}
            placeholder="提醒时间"
            ariaLabel="选择提醒时间"
            stepMin={5}
            onChange={(val) => {
              const mins = parseTimeToMin(val)
              if (mins !== null) {
                setDueTimeMin(mins)
                setManualTimeLocked(true)
                if (!dueDate) setDueDate(todayDateKeyLocal())
              }
            }}
          />
          {dueTimeMin !== undefined && (
            <button
              type="button"
              className="notes-clear-pill"
              aria-label="清除时间"
              onClick={() => {
                setDueTimeMin(undefined)
                setManualTimeLocked(false)
              }}
            >
              <X size={12} aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          className={`notes-mini-toggle${showRepeatPanel || repeatRule ? ' is-active' : ''}`}
          aria-expanded={showRepeatPanel}
          onClick={() => setShowRepeatPanel((v) => !v)}
        >
          <Repeat size={14} aria-hidden="true" />
          <span>{repeatRule?.label ?? '重复规则'}</span>
        </button>

        <button
          type="button"
          className={`notes-mini-toggle${showCategoryPanel || selectedCategory ? ' is-active' : ''}`}
          aria-expanded={showCategoryPanel}
          onClick={() => setShowCategoryPanel((v) => !v)}
        >
          <Tag size={14} aria-hidden="true" />
          <span>{selectedCategory ? selectedCategory.name : '分类'}</span>
        </button>
      </div>

      {showRepeatPanel && (
        <div className="notes-composer-subpanel">
          <div className="notes-subpanel-label">自然语言重复规则（自动同步高亮下方日历）</div>
          <RepeatRule
            value={repeatText}
            onValueChange={setRepeatText}
            onRuleChange={handleRepeatRuleChange}
            startDate={dueDate ?? todayDateKeyLocal()}
            showPreview={!showSyncedCalendar}
          />
        </div>
      )}

      {showSyncedCalendar && (
        <div className="notes-composer-subpanel notes-synced-cal">
          <div className="notes-subpanel-label">
            同步日历（已定位当前日期{calendarHighlights.size > 0 ? ` · 高亮 ${calendarHighlights.size} 个重复日` : ''}）
          </div>
          <ShootDays
            mode="single"
            value={dueDate ?? null}
            highlights={calendarHighlights}
            clearable
            onChange={(d) => {
              setDueDate(d)
              setManualDateLocked(true)
            }}
            onClear={() => {
              setDueDate(undefined)
              setManualDateLocked(false)
            }}
          />
        </div>
      )}

      {showCategoryPanel && (
        <div className="notes-composer-subpanel">
          <CategoryPicker
            value={categoryId}
            allowNone
            onChange={(cat) => setCategoryId(cat?.id)}
          />
        </div>
      )}

      <div className="notes-composer-footer">
        <div className="notes-composer-flags">
          <PinToTop pinned={pinned} onToggle={setPinned} size={17} />
          <StarSpark starred={starred} onToggle={setStarred} size={18} />
          {dueDate && (
            <span className="notes-meta-chip">
              <Calendar size={12} aria-hidden="true" />
              {dueDate}
              {dueTimeMin !== undefined ? ` ${formatTimeMin(dueTimeMin)}` : ''}
            </span>
          )}
          {repeatRule && (
            <span className="notes-meta-chip is-accent">
              <Repeat size={12} aria-hidden="true" />
              {repeatRule.label ?? '重复'}
            </span>
          )}
        </div>
        <div className="notes-composer-actions">
          {isEditing && (
            <button
              type="button"
              className="notes-btn ghost"
              onClick={() => {
                onFinishEdit?.()
                resetDraft()
              }}
            >
              取消
            </button>
          )}
          <button
            type="button"
            className="notes-btn primary"
            disabled={!canSubmit}
            onClick={handleSubmit}
          >
            {isEditing ? '保存修改' : '添加随记'}
          </button>
        </div>
      </div>
    </div>
  )

  // On mobile, editing an existing note opens inside BottomSheet10 for ergonomic thumb reach
  if (isEditing && isMobile) {
    return (
      <BottomSheet10
        open={Boolean(editingNote)}
        onClose={() => {
          onFinishEdit?.()
          resetDraft()
        }}
        initialDetent="full"
        title="编辑随记"
      >
        <div className="notes-sheet-editor">
          <PlainWordsDate
            value={title}
            onChange={setTitle}
            onParsedChange={handleParsedDate}
            onCalendarAnchorClick={handleCalendarAnchorClick}
            selectedDateKey={dueDate ?? null}
            placeholder="随记标题（支持「明天下午3点」等自然语言）"
            ariaLabel="编辑随记标题"
          />
          {richOptionsContent}
        </div>
      </BottomSheet10>
    )
  }

  return (
    <section
      className={`notes-composer${isEditing ? ' is-editing' : ''}${optionsOpen ? ' is-expanded' : ''}`}
      aria-label={isEditing ? '编辑随记' : '快速记录随记'}
    >
      <div className="notes-composer-top">
        <div className="notes-composer-input-col">
          <PlainWordsDate
            value={title}
            onChange={setTitle}
            onParsedChange={handleParsedDate}
            onCalendarAnchorClick={handleCalendarAnchorClick}
            selectedDateKey={dueDate ?? null}
            placeholder={
              isMobile
                ? '记一条随记，支持「明天下午3点」'
                : '记下想法，支持直接说「明天下午3点开会」「下周五交周报」…'
            }
            ariaLabel={isEditing ? '编辑随记标题' : '快速输入随记'}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && !optionsOpen && canSubmit) {
                e.preventDefault()
                handleSubmit()
              }
            }}
          />
        </div>
        <div className="notes-composer-quick-btns">
          <button
            type="button"
            className={`notes-icon-btn${optionsOpen ? ' is-active' : ''}`}
            aria-label={optionsOpen ? '收起详细选项' : '展开日期、重复与分类选项'}
            aria-expanded={optionsOpen}
            title="日期 / 重复 / 分类 / 详情"
            onClick={() => setOptionsOpen((v) => !v)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
          </button>
          {!optionsOpen && (
            <button
              type="button"
              className="notes-btn primary notes-quick-add"
              disabled={!canSubmit}
              onClick={handleSubmit}
              aria-label="添加随记"
            >
              <Plus size={16} aria-hidden="true" />
              <span>记录</span>
            </button>
          )}
        </div>
      </div>

      {!optionsOpen && (dueDate || dueTimeMin !== undefined) && (
        <div className="notes-composer-hint-row">
          <span className="notes-meta-chip is-accent">
            <Clock size={12} aria-hidden="true" />
            已自动识别：{dueDate ?? '今天'}
            {dueTimeMin !== undefined ? ` ${formatTimeMin(dueTimeMin)}` : ''}
          </span>
          <button
            type="button"
            className="notes-link-btn"
            onClick={() => {
              setOptionsOpen(true)
              setShowSyncedCalendar(true)
            }}
          >
            在日历中调整
          </button>
        </div>
      )}

      {optionsOpen &&
        (isMobile && !isEditing ? (
          <BottomSheet10
            open={optionsOpen}
            onClose={() => setOptionsOpen(false)}
            initialDetent="half"
            title="详细设置"
          >
            {richOptionsContent}
          </BottomSheet10>
        ) : (
          richOptionsContent
        ))}
    </section>
  )
}
