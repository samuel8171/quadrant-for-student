import { memo, useEffect, useState } from 'react'
import { BookOpenCheck, StickyNote } from 'lucide-react'
import type { NoteItem } from '../../../shared/notes'
import { useAppStore, type NotesTab } from '../state/appStore'
import { ElasticTabs, type ElasticTabItem } from '../components/dawn/ElasticTabs'
import NotesComposer from '../components/notes/NotesComposer'
import NotesList from '../components/notes/NotesList'
import ReviewPage from './ReviewPage'
import '../components/notes/notes.css'

const NOTES_TABS: readonly ElasticTabItem<NotesTab>[] = [
  {
    value: 'notes',
    label: (
      <span className="notes-tab-label">
        <StickyNote size={14} aria-hidden="true" />
        <span>随记备忘</span>
      </span>
    ),
    ariaLabel: '随记备忘'
  },
  {
    value: 'review',
    label: (
      <span className="notes-tab-label">
        <BookOpenCheck size={14} aria-hidden="true" />
        <span>周日复盘</span>
      </span>
    ),
    ariaLabel: '周日复盘'
  }
]

export default memo(function NotesPage({ active = true }: { active?: boolean } = {}): JSX.Element {
  const notesTab = useAppStore((s) => s.notesTab)
  const requestNotesTab = useAppStore((s) => s.requestNotesTab)
  const notesCount = useAppStore((s) => s.data.notes?.length ?? 0)
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null)

  // Clear active note editor if switching to review tab
  useEffect(() => {
    if (notesTab !== 'notes' && editingNote) {
      setEditingNote(null)
    }
  }, [notesTab, editingNote])

  return (
    <div className="page notes-page" data-notes-tab={notesTab}>
      <header className="notes-topbar">
        <div className="notes-topbar-title-group">
          <h1 className="notes-topbar-title">{notesTab === 'notes' ? '随记' : '周日复盘'}</h1>
          {notesTab === 'notes' && notesCount > 0 && (
            <span className="notes-topbar-count">{notesCount} 条</span>
          )}
        </div>
        <div className="notes-topbar-tabs" data-tutorial-id="notes-topbar-tabs">
          <ElasticTabs
            items={NOTES_TABS}
            value={notesTab}
            onChange={(next) => requestNotesTab(next)}
            semantics="tab"
            size="md"
            ariaLabel="随记与周日复盘切换"
          />
        </div>
      </header>

      {notesTab === 'notes' ? (
        <div className="notes-workspace">
          <NotesComposer
            editingNote={editingNote}
            onFinishEdit={() => setEditingNote(null)}
          />
          <NotesList onEditNote={(note) => setEditingNote(note)} />
        </div>
      ) : (
        <div className="notes-review-host">
          <ReviewPage embedded active={active && notesTab === 'review'} />
        </div>
      )}
    </div>
  )
})
