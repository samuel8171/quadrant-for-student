import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, CopyPlus, Pin, Star, StickyNote, X } from 'lucide-react'
import { addDays, dateKey, mondayOf } from '../../../../shared/dateKey'
import { selectWeekNotes, type NoteItem } from '../../../../shared/notes'
import { MOBILE_BREAKPOINT } from '../../lib/responsiveLayout'
import { BottomSheet10 } from '../dawn/BottomSheet10'

export function formatNoteQuote(note: NoteItem): string {
  const status = note.done ? '[已完成] ' : ''
  const title = note.title.trim() || '未命名随记'
  const body = note.body.trim().replace(/\s+/g, ' ')
  if (!body) return `- ${status}${title}`
  const summary = body.length > 80 ? `${body.slice(0, 80)}…` : body
  return `- ${status}${title}：${summary}`
}

export function getCurrentWeekRange(now: Date = new Date()): { weekStart: string; weekEnd: string } {
  const mon = mondayOf(now)
  const sun = addDays(mon, 6)
  return { weekStart: dateKey(mon), weekEnd: dateKey(sun) }
}

export interface WeekNotesDrawerProps {
  open: boolean
  onClose: () => void
  notes: readonly NoteItem[] | undefined
  onInsertQuote: (quoteText: string) => void
  referenceDate?: Date
}

export default function WeekNotesDrawer({
  open,
  onClose,
  notes,
  onInsertQuote,
  referenceDate
}: WeekNotesDrawerProps): JSX.Element | null {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= MOBILE_BREAKPOINT : false
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = (): void => setIsMobile(window.innerWidth <= MOBILE_BREAKPOINT)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const { weekStart, weekEnd } = useMemo(() => getCurrentWeekRange(referenceDate), [referenceDate])
  const weekNotes = useMemo(
    () => selectWeekNotes(notes, weekStart, weekEnd),
    [notes, weekStart, weekEnd]
  )

  const handleInsertAll = (): void => {
    if (weekNotes.length === 0) return
    const block = `【本周随记摘录 ${weekStart} ~ ${weekEnd}】\n${weekNotes.map(formatNoteQuote).join('\n')}`
    onInsertQuote(block)
  }

  const content = (
    <div className="week-notes-body">
      <div className="week-notes-range">
        <span>{weekStart} ~ {weekEnd}</span>
        {weekNotes.length > 0 && (
          <button
            type="button"
            className="week-notes-insert-all"
            onClick={handleInsertAll}
          >
            <CopyPlus size={13} aria-hidden="true" />
            <span>全部引用</span>
          </button>
        )}
      </div>

      {weekNotes.length === 0 ? (
        <div className="week-notes-empty">
          本周暂无随记记录，在「随记备忘」写下的笔记会自动汇集到这里方便复盘回顾。
        </div>
      ) : (
        <ul className="week-notes-list">
          {weekNotes.map((note) => (
            <li key={note.id} className={`week-notes-item${note.done ? ' is-done' : ''}`}>
              <div className="week-notes-item-main">
                <div className="week-notes-item-title">
                  {note.done && <CheckCircle2 size={13} className="week-notes-done-icon" aria-hidden="true" />}
                  {note.pinned && <Pin size={12} className="week-notes-flag" aria-hidden="true" />}
                  {note.starred && <Star size={12} className="week-notes-star" aria-hidden="true" />}
                  <span>{note.title || '未命名随记'}</span>
                </div>
                {note.body && <p className="week-notes-item-desc">{note.body}</p>}
              </div>
              <button
                type="button"
                className="week-notes-quote-btn"
                title="引用到复盘正文"
                onClick={() => onInsertQuote(formatNoteQuote(note))}
              >
                <CopyPlus size={13} aria-hidden="true" />
                <span>引用</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  if (isMobile) {
    return (
      <BottomSheet10
        open={open}
        onClose={onClose}
        initialDetent="half"
        title={`本周随记（${weekNotes.length}）`}
      >
        {content}
      </BottomSheet10>
    )
  }

  if (!open) return null

  return (
    <aside className="week-notes-drawer" aria-label="本周随记参考">
      <div className="week-notes-head">
        <span className="week-notes-title">
          <StickyNote size={15} aria-hidden="true" />
          <span>本周随记</span>
          <span className="week-notes-badge">{weekNotes.length}</span>
        </span>
        <button
          type="button"
          className="week-notes-close"
          aria-label="收起本周随记"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      {content}
    </aside>
  )
}
