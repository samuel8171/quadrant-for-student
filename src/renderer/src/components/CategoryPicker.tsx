import { useMemo, useState } from 'react'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  CATEGORY_ICON_IDS,
  CATEGORY_ICON_LABELS,
  WEEK_COLORS,
  contrastInkForHex,
  normalizeHexColor,
  resolveCategories,
  type CategoryIconId,
  type EventCategory
} from '../../../shared/categories'
import { useAppStore } from '../state/appStore'
import CategoryIcon from './CategoryIcon'
import '../styles/category-picker.css'

interface Props {
  value?: string
  allowNone?: boolean
  onChange: (category: EventCategory | undefined) => void
}

export default function CategoryPicker({ value, allowNone = false, onChange }: Props): JSX.Element {
  const storedCategories = useAppStore((s) => s.data.categories)
  const addCategory = useAppStore((s) => s.addCategory)
  const updateCategory = useAppStore((s) => s.updateCategory)
  const deleteCategory = useAppStore((s) => s.deleteCategory)
  const categories = useMemo(() => resolveCategories(storedCategories), [storedCategories])

  const [editorMode, setEditorMode] = useState<'closed' | 'create' | 'edit'>('closed')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [draftColor, setDraftColor] = useState<string>(WEEK_COLORS[0])
  const [draftIcon, setDraftIcon] = useState<CategoryIconId>('star')

  const openCreate = (): void => {
    setEditorMode('create')
    setEditingId(null)
    setDraftName('')
    setDraftColor(WEEK_COLORS[categories.length % WEEK_COLORS.length])
    setDraftIcon('star')
  }

  const openEdit = (category: EventCategory): void => {
    setEditorMode('edit')
    setEditingId(category.id)
    setDraftName(category.name)
    setDraftColor(normalizeHexColor(category.color))
    setDraftIcon(category.icon)
  }

  const closeEditor = (): void => {
    setEditorMode('closed')
    setEditingId(null)
  }

  const submitEditor = (): void => {
    const name = draftName.trim()
    if (!name) return
    const color = normalizeHexColor(draftColor)
    if (editorMode === 'create') {
      const created = addCategory({ name, color, icon: draftIcon })
      if (created) onChange(created)
      closeEditor()
      return
    }
    if (editorMode === 'edit' && editingId) {
      updateCategory(editingId, { name, color, icon: draftIcon })
      if (value === editingId) {
        onChange({ id: editingId, name, color, icon: draftIcon })
      }
      closeEditor()
    }
  }

  const handleDelete = (category: EventCategory): void => {
    if (category.builtin) return
    deleteCategory(category.id)
    if (value === category.id) {
      if (allowNone) onChange(undefined)
      else onChange(categories.find((c) => c.id !== category.id))
    }
    if (editingId === category.id) closeEditor()
  }

  const selected = categories.find((c) => c.id === value)

  return (
    <div className="category-picker">
      <div className="category-chip-grid" role="radiogroup" aria-label="事件分类">
        {allowNone && (
          <button
            type="button"
            role="radio"
            aria-checked={!value}
            className={`category-chip category-chip--none${!value ? ' selected' : ''}`}
            onClick={() => onChange(undefined)}
          >
            <span>无分类</span>
          </button>
        )}
        {categories.map((cat) => {
          const isSelected = cat.id === value
          const ink = contrastInkForHex(cat.color)
          return (
            <button
              key={cat.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`category-chip${isSelected ? ' selected' : ''}`}
              style={{ '--cat-color': cat.color } as React.CSSProperties}
              onClick={() => onChange(cat)}
            >
              <span
                className="category-chip-icon"
                style={{ backgroundColor: cat.color, color: ink }}
              >
                <CategoryIcon icon={cat.icon} size={12} />
              </span>
              <span className="category-chip-name">{cat.name}</span>
            </button>
          )
        })}
        <button
          type="button"
          className="category-chip category-chip--add"
          onClick={() => (editorMode === 'create' ? closeEditor() : openCreate())}
          aria-expanded={editorMode === 'create'}
        >
          <Plus size={13} aria-hidden="true" />
          <span>添加分类</span>
        </button>
      </div>

      {selected && editorMode === 'closed' && (
        <div className="category-selected-actions">
          <button
            type="button"
            className="category-mini-btn"
            onClick={() => openEdit(selected)}
            title={`编辑分类「${selected.name}」`}
          >
            <Pencil size={12} aria-hidden="true" />
            <span>编辑「{selected.name}」</span>
          </button>
          {!selected.builtin && (
            <button
              type="button"
              className="category-mini-btn danger"
              onClick={() => handleDelete(selected)}
              title={`删除分类「${selected.name}」`}
            >
              <Trash2 size={12} aria-hidden="true" />
              <span>删除</span>
            </button>
          )}
        </div>
      )}

      {editorMode !== 'closed' && (
        <div className="category-editor">
          <div className="category-editor-head">
            <span>{editorMode === 'create' ? '新建分类' : '编辑分类'}</span>
            <button type="button" className="category-editor-close" onClick={closeEditor} aria-label="关闭分类编辑">
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="category-editor-row">
            <input
              className="category-name-input"
              value={draftName}
              maxLength={12}
              placeholder="分类名称（如：科研、阅读）"
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  submitEditor()
                }
                if (e.key === 'Escape') {
                  e.preventDefault()
                  closeEditor()
                }
              }}
            />
          </div>
          <div className="category-editor-colors">
            {WEEK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`color-dot${draftColor.toUpperCase() === c.toUpperCase() ? ' selected' : ''}`}
                style={{ backgroundColor: c }}
                title={c}
                aria-label={`预设颜色 ${c}`}
                onClick={() => setDraftColor(c)}
              />
            ))}
            <label
              className={`category-custom-color${
                !(WEEK_COLORS as readonly string[]).some((c) => c.toUpperCase() === draftColor.toUpperCase())
                  ? ' selected'
                  : ''
              }`}
              style={{ backgroundColor: draftColor }}
              title="自定义颜色"
            >
              <input
                type="color"
                value={draftColor}
                aria-label="自定义颜色"
                onChange={(e) => setDraftColor(e.target.value.toUpperCase())}
              />
              <span style={{ color: contrastInkForHex(draftColor) }}>自</span>
            </label>
          </div>
          <div className="category-editor-icons" role="radiogroup" aria-label="分类图标">
            {CATEGORY_ICON_IDS.map((iconId) => {
              const active = draftIcon === iconId
              return (
                <button
                  key={iconId}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={CATEGORY_ICON_LABELS[iconId]}
                  aria-label={CATEGORY_ICON_LABELS[iconId]}
                  className={`category-icon-option${active ? ' selected' : ''}`}
                  style={
                    active
                      ? { backgroundColor: draftColor, color: contrastInkForHex(draftColor), borderColor: draftColor }
                      : undefined
                  }
                  onClick={() => setDraftIcon(iconId)}
                >
                  <CategoryIcon icon={iconId} size={15} />
                </button>
              )
            })}
          </div>
          <div className="category-editor-actions">
            <button type="button" className="category-mini-btn" onClick={closeEditor}>
              取消
            </button>
            <button
              type="button"
              className="category-mini-btn primary"
              disabled={!draftName.trim()}
              onClick={submitEditor}
            >
              <Check size={13} aria-hidden="true" />
              <span>{editorMode === 'create' ? '添加' : '保存'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
