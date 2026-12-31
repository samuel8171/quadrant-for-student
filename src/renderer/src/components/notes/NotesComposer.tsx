import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Calendar, Clock, Plus, Repeat, SlidersHorizontal, Tag, X } from 'lucide-react'
import { resolveCategories } from '../../../../shared/categories'
import type { NoteItem, NoteRepeatRule } from '../../../../shared/notes'
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport'
import { useEffectiveMotionMode } from '../../lib/motionSettings'
import { useAppStore } from '../../state/appStore'
import CategoryPicker from '../CategoryPicker'
import { BottomSheet10 } from '../dawn/BottomSheet10'
import { PinToTop } from '../dawn/PinToTop'
import { PlainWordsDate } from '../dawn/PlainWordsDate'
import { formatTimeMin, type PlainWordsDateResult } from '../dawn/plainWordsDateParser'
import { RepeatRule } from '../dawn/RepeatRule'
import { expandRepeatDates, formatRepeatRuleText, type ParsedRepeatRule } from '../dawn/repeatRuleParser'
import { ShootDaysPicker, todayDateKeyLocal } from '../dawn/ShootDays'
import { StarSpark } from '../dawn/StarSpark'
import { TimeWheelPicker, parseTimeToMin } from '../dawn/WheelPicker'

const COMPOSER_OPEN_SPRING = {
  height: { type: 'spring' as const, stiffness: 320, damping: 28, mass: 0.78, restDelta: 0.5 },
  y: { type: 'spring' as const, stiffness: 340, damping: 26, mass: 0.74 },
  opacity: { duration: 0.18, ease: [0.16, 1, 0.3, 1] as const }
}

const COMPOSER_CLOSE_SPRING = {
  height: { duration: 0.24, ease: [0.32, 0.72, 0, 1] as const },
  y: { duration: 0.22, ease: [0.32, 0.72, 0, 1] as const },
  opacity: { duration: 0.15, ease: [0.4, 0, 1, 1] as const }
}

const QUICK_ADD_SPRING = {
  width: { type: 'spring' as const, stiffness: 380, damping: 30, mass: 0.75 },
  opacity: { duration: 0.15, ease: [0.16, 1, 0.3, 1] as const },
  scale: { type: 'spring' as const, stiffness: 420, damping: 30, mass: 0.7 }
}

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
  const motionMode = useEffectiveMotionMode()
  const isFullMotion = motionMode === 'full'
  const isOsReduced = motionMode === 'os-reduced'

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

  const handleDateAnchorClick = useCallback((dateKey: string, timeMin: number | null) => {
    setDueDate(dateKey)
    setManualDateLocked(true)
    if (timeMin !== null) {
      setDueTimeMin(timeMin)
      setManualTimeLocked(true)
    }
    setOptionsOpen(true)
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

  // Expand repeat dates across a generous 90-day window so ShootDaysPicker highlights stay accurate across months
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

  const subpanelOpenTransition = isOsReduced
    ? { duration: 0 }
    : isFullMotion
      ? COMPOSER_OPEN_SPRING
      : { duration: 0.16, ease: 'easeOut' as const }

  const subpanelCloseTransition = isOsReduced
    ? { duration: 0 }
    : isFullMotion
      ? COMPOSER_CLOSE_SPRING
      : { duration: 0.12, ease: 'easeIn' as const }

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

      <AnimatePresence initial={false}>
        {showRepeatPanel && (
          <motion.div
            key="repeat-subpanel"
            className="notes-composer-subpanel-motion"
            initial={isOsReduced ? false : { height: 0, opacity: 0, y: -6 }}
            animate={{ height: 'auto', opacity: 1, y: 0, transition: subpanelOpenTransition }}
            exit={{ height: 0, opacity: 0, y: -4, transition: subpanelCloseTransition }}
          >
            <div className="notes-composer-subpanel">
              <div className="notes-subpanel-label">自然语言重复规则</div>
              <RepeatRule
                value={repeatText}
                onValueChange={setRepeatText}
                onRuleChange={handleRepeatRuleChange}
                startDate={dueDate ?? todayDateKeyLocal()}
                showPreview
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {showCategoryPanel && (
          <motion.div
            key="category-subpanel"
            className="notes-composer-subpanel-motion"
            initial={isOsReduced ? false : { height: 0, opacity: 0, y: -6 }}
            animate={{ height: 'auto', opacity: 1, y: 0, transition: subpanelOpenTransition }}
            exit={{ height: 0, opacity: 0, y: -4, transition: subpanelCloseTransition }}
          >
            <div className="notes-composer-subpanel">
              <CategoryPicker
                value={categoryId}
                allowNone
                onChange={(cat) => setCategoryId(cat?.id)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
        initialDetent="min"
        title="编辑随记"
      >
        <div className="notes-sheet-editor">
          <PlainWordsDate
            value={title}
            onChange={setTitle}
            onParsedChange={handleParsedDate}
            onCalendarAnchorClick={handleDateAnchorClick}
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
      data-tutorial-id="notes-composer"
      aria-label={isEditing ? '编辑随记' : '快速记录随记'}
    >
      <div className="notes-composer-top">
        <div className="notes-composer-input-col">
          <PlainWordsDate
            value={title}
            onChange={setTitle}
            onParsedChange={handleParsedDate}
            onCalendarAnchorClick={handleDateAnchorClick}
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
        {/* Quick-add sits to the LEFT of the settings button so toggling options NEVER shifts the settings button's absolute position */}
        <div className="notes-composer-quick-btns">
          <AnimatePresence initial={false}>
            {!optionsOpen && (
              <motion.div
                key="quick-add-wrap"
                className="notes-quick-add-wrap"
                initial={isOsReduced ? false : { width: 0, opacity: 0, scale: 0.92 }}
                animate={{
                  width: 'auto',
                  opacity: 1,
                  scale: 1,
                  transition: isOsReduced ? { duration: 0 } : QUICK_ADD_SPRING
                }}
                exit={{
                  width: 0,
                  opacity: 0,
                  scale: 0.92,
                  transition: isOsReduced ? { duration: 0 } : { duration: 0.16, ease: [0.4, 0, 0.2, 1] }
                }}
              >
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
              </motion.div>
            )}
          </AnimatePresence>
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
        </div>
      </div>

      {!optionsOpen && (dueDate || dueTimeMin !== undefined) && (
        <div className="notes-composer-hint-row">
          <span className="notes-meta-chip is-accent">
            <Clock size={12} aria-hidden="true" />
            已自动识别：{dueDate ?? '今天'}
            {dueTimeMin !== undefined ? ` ${formatTimeMin(dueTimeMin)}` : ''}
          </span>
        </div>
      )}

      {isMobile && !isEditing ? (
        <BottomSheet10
          open={optionsOpen}
          onClose={() => setOptionsOpen(false)}
          initialDetent="min"
          title="详细设置"
        >
          {richOptionsContent}
        </BottomSheet10>
      ) : (
        <AnimatePresence initial={false}>
          {optionsOpen && (
            <motion.div
              key="composer-options-collapse"
              className="notes-composer-options-collapse"
              initial={isOsReduced ? false : { height: 0, opacity: 0, y: -10 }}
              animate={{
                height: 'auto',
                opacity: 1,
                y: 0,
                transition: subpanelOpenTransition
              }}
              exit={{
                height: 0,
                opacity: 0,
                y: -8,
                transition: subpanelCloseTransition
              }}
            >
              {richOptionsContent}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </section>
  )
}
