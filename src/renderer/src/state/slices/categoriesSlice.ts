import {
  DEFAULT_CATEGORIES,
  isCategoryIconId,
  normalizeHexColor,
  resolveCategories,
  type CategoryIconId,
  type EventCategory
} from '../../../../shared/categories'
import type { AppData } from '../../../../shared/types'
import { autoEventWidth } from '../../lib/quadrantMath'
import type { AppState, AppStoreGet, AppStoreSet, StoreRuntimeDeps } from './types'

export function createCategoriesSlice(
  set: AppStoreSet,
  get: AppStoreGet,
  { saveSoon }: StoreRuntimeDeps
): Pick<AppState, 'addCategory' | 'updateCategory' | 'deleteCategory'> {
  return {
    addCategory: (fields) => {
      const name = fields.name.trim()
      if (!name) return null
      const current = get().data
      const base = resolveCategories(current.categories)
      const created: EventCategory = {
        id: crypto.randomUUID(),
        name,
        color: normalizeHexColor(fields.color),
        icon: isCategoryIconId(fields.icon) ? fields.icon : 'star'
      }
      const data: AppData = {
        ...current,
        categories: [...base, created]
      }
      saveSoon(data)
      set({ data })
      return created
    },

    updateCategory: (id, patch) => {
      const current = get().data
      const base = resolveCategories(current.categories)
      const target = base.find((c) => c.id === id)
      if (!target) return
      const nextName = patch.name !== undefined ? patch.name.trim() || target.name : target.name
      const nextColor = patch.color !== undefined ? normalizeHexColor(patch.color, target.color) : target.color
      const nextIcon: CategoryIconId =
        patch.icon !== undefined && isCategoryIconId(patch.icon) ? patch.icon : target.icon
      const categories = base.map((c) =>
        c.id === id ? { ...c, name: nextName, color: nextColor, icon: nextIcon } : c
      )
      const colorChanged = nextColor !== target.color
      const weekEvents = colorChanged
        ? current.weekEvents.map((e) => (e.categoryId === id ? { ...e, color: nextColor } : e))
        : current.weekEvents
      const weekPresets = colorChanged
        ? current.weekPresets.map((p) => (p.categoryId === id ? { ...p, color: nextColor } : p))
        : current.weekPresets
      const data: AppData = {
        ...current,
        categories,
        weekEvents,
        weekPresets
      }
      saveSoon(data)
      set({ data })
    },

    deleteCategory: (id) => {
      const current = get().data
      const base = resolveCategories(current.categories)
      const target = base.find((c) => c.id === id)
      if (!target || target.builtin) return
      const categories = base.filter((c) => c.id !== id)
      const events = current.events.map((e) => {
        if (e.categoryId !== id) return e
        const { categoryId: _removed, ...rest } = e
        return { ...rest, width: autoEventWidth(rest.text, false) }
      })
      const weekEvents = current.weekEvents.map((e) => {
        if (e.categoryId !== id) return e
        const { categoryId: _removed, ...rest } = e
        return rest
      })
      const weekPresets = current.weekPresets.map((p) => {
        if (p.categoryId !== id) return p
        const { categoryId: _removed, ...rest } = p
        return rest
      })
      const data: AppData = {
        ...current,
        categories: categories.length > 0 ? categories : DEFAULT_CATEGORIES.map((c) => ({ ...c })),
        events,
        weekEvents,
        weekPresets
      }
      saveSoon(data)
      set({ data })
    }
  }
}
