import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  DEFAULT_CATEGORIES,
  WEEK_COLORS,
  contrastInkForHex,
  findCategoryForWeekItem,
  isHexColor,
  normalizeHexColor,
  resolveCategories
} from '../src/shared/categories'
import { decodeAppData, validAppData } from '../src/shared/appDataCodec'
import { defaultData } from '../src/shared/defaults'
import { parseData, serializeData } from '../src/main/dataCodec'
import { readCssBundle } from './helpers/readCssBundle'

describe('global event categories & navigation layout', () => {
  it('provides 8 default categories mapped 1:1 to existing WEEK_COLORS', () => {
    expect(DEFAULT_CATEGORIES).toHaveLength(WEEK_COLORS.length)
    expect(DEFAULT_CATEGORIES.map((c) => c.name)).toEqual([
      '学习',
      '运动',
      '娱乐',
      '工作',
      '生活',
      '社交',
      '创作',
      '休息'
    ])
    expect(DEFAULT_CATEGORIES.map((c) => c.color)).toEqual([...WEEK_COLORS])
  })

  it('validates custom hex colors and chooses high-contrast icon ink', () => {
    expect(isHexColor('#1A2B3C')).toBe(true)
    expect(isHexColor('#1a2b3c')).toBe(true)
    expect(isHexColor('red')).toBe(false)
    expect(normalizeHexColor('#1a2b3c')).toBe('#1A2B3C')
    expect(contrastInkForHex('#8CD9C1')).toBe('#12161F')
    expect(contrastInkForHex('#1D3557')).toBe('#FFFFFF')
  })

  it('maps legacy week events without categoryId to matching default categories by color', () => {
    const categories = resolveCategories()
    const legacySport = findCategoryForWeekItem(categories, { color: WEEK_COLORS[1] })
    expect(legacySport?.id).toBe('sport')
    expect(legacySport?.name).toBe('运动')

    const explicit = findCategoryForWeekItem(categories, { categoryId: 'work', color: WEEK_COLORS[0] })
    expect(explicit?.id).toBe('work')
  })

  it('round-trips custom categories and categoryId through shared and Electron codecs', () => {
    const customCategory = {
      id: 'cat-research',
      name: '科研',
      color: '#3A7AFE',
      icon: 'code' as const
    }
    const sample = {
      ...defaultData(),
      categories: [...resolveCategories(), customCategory],
      events: [
        {
          id: 'e1',
          text: '写论文',
          remark: '',
          quadrant: 1 as const,
          x: 2,
          y: 3,
          width: 4,
          categoryId: customCategory.id,
          createdAt: '2026-12-29T00:00:00.000Z'
        }
      ],
      weekPresets: [
        {
          id: 'p1',
          title: '晨跑',
          color: '#3A7AFE',
          categoryId: customCategory.id,
          quadrant: 2 as const,
          durationMin: 60,
          remark: '',
          createdAt: '2026-12-29T00:00:00.000Z'
        }
      ],
      weekEvents: [
        {
          id: 'w1',
          date: '2026-12-29',
          title: '写论文',
          color: '#3A7AFE',
          categoryId: customCategory.id,
          quadrant: 1 as const,
          startMin: 540,
          endMin: 660,
          remark: '',
          showInQuadrant: false,
          createdAt: '2026-12-29T00:00:00.000Z'
        }
      ]
    }
    expect(validAppData(sample)).toBe(true)
    const decoded = decodeAppData(JSON.parse(serializeData(sample)))
    expect(decoded.kind).toBe('ready')
    expect(decoded.data.categories?.some((c) => c.id === 'cat-research')).toBe(true)
    expect(decoded.data.events[0].categoryId).toBe('cat-research')
    expect(decoded.data.weekEvents[0].color).toBe('#3A7AFE')

    const parsedDesktop = parseData(serializeData(sample))
    expect(parsedDesktop.categories?.some((c) => c.id === 'cat-research')).toBe(true)
    expect(parsedDesktop.events[0].categoryId).toBe('cat-research')
    expect(parsedDesktop.weekEvents[0].color).toBe('#3A7AFE')
    expect(parsedDesktop.weekPresets[0].categoryId).toBe('cat-research')
  })

  it('removes legacy .event-handle circle completely and defaults startup page to now with 5 nav items', () => {
    const themeCss = readCssBundle('src/renderer/src/styles/theme.css')
    const eventCardSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/EventCard.tsx'), 'utf8')
    const sidebarSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/Sidebar.tsx'), 'utf8')
    const navSliceSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/state/slices/navigationSlice.ts'), 'utf8')

    expect(themeCss).not.toContain('.event-handle')
    expect(eventCardSrc).not.toContain('event-handle')
    expect(navSliceSrc).toContain("page: 'now'")
    expect(sidebarSrc).toMatch(/now[\s\S]*quadrant[\s\S]*weekly[\s\S]*notes[\s\S]*mine/)
    expect(sidebarSrc).not.toContain("label: '周日复盘'")
    expect(themeCss).toMatch(/grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/)
  })
})
