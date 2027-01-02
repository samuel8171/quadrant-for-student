import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, BookMarked, FileDown, FolderOpen, StickyNote } from 'lucide-react'
import AlertDialog from '../components/AlertDialog'
import ResponsiveLabel from '../components/ResponsiveLabel'
import ReviewRecords from '../components/review/ReviewRecords'
import SegmentedSlider from '../components/review/SegmentedSlider'
import WeekLedger from '../components/money/WeekLedger'
import WeekNotesDrawer, { getCurrentWeekRange } from '../components/notes/WeekNotesDrawer'
import {
  REVIEW_GREEN_RED,
  REVIEW_GREEN_RED_LIGHT,
  REVIEW_RED_GREEN,
  REVIEW_RED_GREEN_LIGHT
} from '../lib/reviewRules'
import { useThemeStore } from '../lib/themeSettings'
import { getPlatformApi, isDesktopRuntime } from '../lib/platformApi'
import './review-editor.css'
import { dateKey, mondayOf } from '../../../shared/dateKey'
import { composeReviewText, latestSettledWeek } from '../../../shared/money'
import { selectWeekNotes } from '../../../shared/notes'
import { useAppStore } from '../state/appStore'

type ReviewView = 'compose' | 'records'

export default function ReviewPage({
  active = true,
  embedded = false,
  onBack
}: {
  active?: boolean
  embedded?: boolean
  onBack?: () => void
} = {}): JSX.Element {
  const theme = useThemeStore((s) => s.resolved)
  const money = useAppStore((s) => s.data.money)
  const notes = useAppStore((s) => s.data.notes)
  const reviewEdit = useAppStore((s) => s.reviewEdit)
  const setReviewEdit = useAppStore((s) => s.setReviewEdit)
  const saveReviewDraft = useAppStore((s) => s.saveReviewDraft)
  const markReviewSavedForWeek = useAppStore((s) => s.markReviewSavedForWeek)

  // 复盘汇入的唯一入参（spec §8）：仅当功能启用、且已有周结算时才有值。
  // 「从未启用」（money 缺席）与「已关闭」（enabled !== true）都在这里归为 undefined，
  // 于是 `composeReviewText` 走原样返回的分支 —— 关闭态的字节一致由构造保证，
  // 而不是靠导出层记得别加东西。
  const latestWeek = latestSettledWeek(money)

  const pageRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const [view, setView] = useState<ReviewView>('compose')
  const [navDir, setNavDir] = useState<'none' | 'forward' | 'back'>('none')
  const [weekNotesOpen, setWeekNotesOpen] = useState(false)
  const readingPosition = useRef({
    page: 0, editor: 0, start: 0, end: 0, direction: 'none' as HTMLTextAreaElement['selectionDirection']
  })
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const weekNotesCount = useMemo(() => {
    const { weekStart, weekEnd } = getCurrentWeekRange()
    return selectWeekNotes(notes, weekStart, weekEnd).length
  }, [notes])

  const showToast = (msg: string): void => {
    setToast(msg)
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2200)
  }

  useLayoutEffect(() => {
    const page = pageRef.current
    const ta = taRef.current
    if (!page) return
    if (!ta) { page.scrollTop = 0; return }
    const position = readingPosition.current
    ta.setSelectionRange(position.start, position.end, position.direction ?? undefined)
    ta.scrollTop = position.editor
    page.scrollTop = position.page
  }, [view])

  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const page = pageRef.current
    const editor = taRef.current
    if (!active || !page || !editor || !viewport || view !== 'compose') return
    const update = (): void => {
      const hidden = document.activeElement === editor
        ? page.getBoundingClientRect().bottom - viewport.offsetTop - viewport.height
        : 0
      page.style.setProperty('--review-keyboard-inset', `${Math.max(0, hidden)}px`)
    }
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    editor.addEventListener('focus', update)
    editor.addEventListener('blur', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      editor.removeEventListener('focus', update)
      editor.removeEventListener('blur', update)
      page.style.removeProperty('--review-keyboard-inset')
    }
  }, [active, view])

  const saveWord = async (): Promise<void> => {
    try {
      // 唯一的汇入点：把本周账本摘要拼进正文后再交给导出链。
      // 导出层（reviewDoc.ts / platformApi.saveReview）一行不改 —— `ReviewExport`
      // 仍是 { completion, quality, stress, text }，没有 money 字段。
      const record = await getPlatformApi().saveReview({
        ...reviewEdit,
        text: composeReviewText(reviewEdit.text, latestWeek)
      })
      markReviewSavedForWeek(dateKey(mondayOf(new Date())))
      saveReviewDraft()
      showToast(`已保存：${record.fileName}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    }
  }

  const goRecords = (): void => {
    const ta = taRef.current
    if (ta) readingPosition.current = {
      page: pageRef.current?.scrollTop ?? 0, editor: ta.scrollTop,
      start: ta.selectionStart, end: ta.selectionEnd, direction: ta.selectionDirection
    }
    setNavDir('forward')
    setView('records')
  }

  const backCompose = (): void => {
    setNavDir('back')
    setView('compose')
  }

  useEffect(() => {
    if (!active || !onBack || view !== 'compose' || error) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onBack()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, onBack, view, error])

  const insertNoteQuote = (quote: string): void => {
    const trimmed = quote.trim()
    if (!trimmed) return
    const current = reviewEdit.text
    const nextText = current.trim().length > 0 ? `${current.replace(/\s+$/, '')}\n${trimmed}` : trimmed
    setReviewEdit({ text: nextText })
    showToast('已引用到复盘正文')
  }

  if (view === 'records') {
    return (
      <div ref={pageRef} className={`review-page${embedded ? ' is-embedded' : ''}`}>
        <div key="records" className={`review-view ${navDir === 'forward' ? 'page-enter-right' : ''}`}>
          <header className="page-header review-header">
            <button className="back-btn review-back rbtn" title="返回复盘" aria-label="返回" onClick={backCompose}>
              <ArrowLeft size={16} aria-hidden="true" />
              <ResponsiveLabel full="返回" />
            </button>
            <h1>复盘记录</h1>
          </header>
          <ReviewRecords />
        </div>
      </div>
    )
  }

  return (
    <div ref={pageRef} className={`review-page${embedded ? ' is-embedded' : ''}`}>
      <div key="compose" className={`review-view review-compose ${navDir === 'back' ? 'page-enter-left' : ''}`}>
        <header className={embedded ? 'review-header review-header--embedded' : 'page-header review-header'}>
          {!embedded && onBack && (
            <button
              type="button"
              className="back-btn review-back rbtn"
              title="返回目标"
              aria-label="返回目标"
              onClick={onBack}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <ResponsiveLabel full="返回" />
            </button>
          )}
          {!embedded ? (
            <h1>周日复盘</h1>
          ) : (
            <span className="review-embedded-caption">本周评分与复盘记录</span>
          )}
          <div className="review-header-actions">
            <button
              type="button"
              className={`review-btn ghost rbtn${weekNotesOpen ? ' is-active' : ''}`}
              title="查看本周随记"
              aria-label="查看本周随记"
              aria-expanded={weekNotesOpen}
              onClick={() => setWeekNotesOpen((open) => !open)}
            >
              <StickyNote size={15} aria-hidden="true" />
              <ResponsiveLabel
                full={weekNotesCount > 0 ? `本周随记 (${weekNotesCount})` : '本周随记'}
                short={weekNotesCount > 0 ? `随记 ${weekNotesCount}` : '随记'}
              />
            </button>
            <button
              className="review-btn ghost rbtn"
              title="保存草稿"
              aria-label="保存草稿"
              onClick={() => { saveReviewDraft(); showToast('草稿已保存') }}
            >
              <BookMarked size={15} aria-hidden="true" />
              <ResponsiveLabel full="保存草稿" short="草稿" />
            </button>
            <button
              className="review-btn primary rbtn"
              title={isDesktopRuntime() ? '保存为 Word' : '保存记录'}
              aria-label={isDesktopRuntime() ? '保存为 Word' : '保存记录'}
              onClick={() => void saveWord()}
            >
              <FileDown size={15} aria-hidden="true" />
              <ResponsiveLabel full={isDesktopRuntime() ? '保存为 Word' : '保存记录'} short="保存" />
            </button>
            <button
              className="review-btn ghost review-btn-records rbtn"
              aria-label="复盘记录"
              title="复盘记录"
              onClick={goRecords}
            >
              <FolderOpen size={15} aria-hidden="true" />
              <ResponsiveLabel full="复盘记录" short="记录" />
            </button>
          </div>
        </header>

        <WeekNotesDrawer
          open={weekNotesOpen}
          onClose={() => setWeekNotesOpen(false)}
          notes={notes}
          onInsertQuote={insertNoteQuote}
        />

        {latestWeek && <WeekLedger week={latestWeek} />}

        <div className="review-sliders" data-tutorial-id="review-sliders">
          <SegmentedSlider
            label="计划完成度"
            value={reviewEdit.completion}
            colors={[...(theme === 'light' ? REVIEW_RED_GREEN_LIGHT : REVIEW_RED_GREEN)]}
            onChange={(n) => setReviewEdit({ completion: n })}
          />
          <SegmentedSlider
            label="计划完成质量"
            value={reviewEdit.quality}
            colors={[...(theme === 'light' ? REVIEW_RED_GREEN_LIGHT : REVIEW_RED_GREEN)]}
            onChange={(n) => setReviewEdit({ quality: n })}
          />
          <SegmentedSlider
            label="压力指数"
            value={reviewEdit.stress}
            colors={[...(theme === 'light' ? REVIEW_GREEN_RED_LIGHT : REVIEW_GREEN_RED)]}
            onChange={(n) => setReviewEdit({ stress: n })}
          />
        </div>

        <div className="review-writing-area">
          <div aria-hidden="true" className="review-text-mirror">{reviewEdit.text + '\u200b'}</div>
          <textarea
            ref={taRef}
            className="review-textarea"
            value={reviewEdit.text}
            placeholder="写下本周的复盘…"
            aria-label="本周复盘正文"
            onChange={(e) => setReviewEdit({ text: e.target.value })}
          />
        </div>
      </div>

      {toast && <div className="review-toast">{toast}</div>}
      {error && <AlertDialog title="保存失败" message={error} onClose={() => setError(null)} />}
    </div>
  )
}
