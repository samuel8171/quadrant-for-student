import { describe, expect, it } from 'vitest'
import { DEFAULT_MONEY_CONFIG } from '../src/shared/money'
import type { LedgerDay, WeekEvent } from '../src/shared/types'
import {
  buildRows,
  carriedOverdraftOf,
  formatSemanticDate,
  nightMinOf,
  nightQuestion,
  rowCost,
  rowDelta,
  signed,
  toEntry,
  toMinutes
} from '../src/renderer/src/components/money/settle/settleModel'

describe('settleModel', () => {
  it('formats semantic dates relative to today', () => {
    expect(formatSemanticDate('2026-12-26', '2026-12-26')).toContain('今天 · 12月26日')
    expect(formatSemanticDate('2026-12-25', '2026-12-26')).toContain('昨天 · 12月25日')
    expect(formatSemanticDate('2026-12-23', '2026-12-26')).toContain('3 天前 · 12月23日')
  })

  it('normalizes minute inputs, signed formatting, and night question phrasing', () => {
    expect(toMinutes('')).toBe(0)
    expect(toMinutes('-15')).toBe(0)
    expect(toMinutes('abc')).toBe(0)
    expect(toMinutes('29.6')).toBe(30)
    expect(signed(5)).toBe('+5')
    expect(signed(-2)).toBe('-2')
    expect(signed(0)).toBe('0')
    expect(nightQuestion('2026-12-26', '2026-12-25')).toBe('昨夜 23:30 之后还在做事')
    expect(nightQuestion('2026-12-26', '2026-12-22')).toBe('2026-12-22 23:30 之后还在做事')
  })

  it('computes row night minutes, cost, leisure delta, and entry serialization consistently', () => {
    const row = {
      id: 'r1',
      kind: 'planned' as const,
      sourceId: 'w1',
      title: '高数复习',
      quadrant: 2 as const,
      plannedMin: 60,
      actualMin: 60,
      done: true,
      startMin: 23 * 60, // 23:00 -> 24:00 (30 min night)
      fixedNightMin: 0
    }
    expect(nightMinOf(row, DEFAULT_MONEY_CONFIG)).toBe(30)
    expect(rowCost(row, DEFAULT_MONEY_CONFIG)).toBeGreaterThan(0)
    expect(rowDelta(row, DEFAULT_MONEY_CONFIG)).toBe(DEFAULT_MONEY_CONFIG.rewardLT)
    const entry = toEntry(row, DEFAULT_MONEY_CONFIG)
    expect(entry.nightMin).toBe(30)
    expect(entry.costTC).toBe(rowCost(row, DEFAULT_MONEY_CONFIG))
    expect(entry.deltaLT).toBe(DEFAULT_MONEY_CONFIG.rewardLT)

    const missed = { ...row, done: false }
    expect(nightMinOf(missed, DEFAULT_MONEY_CONFIG)).toBe(0)
    expect(rowCost(missed, DEFAULT_MONEY_CONFIG)).toBe(0)
    expect(rowDelta(missed, DEFAULT_MONEY_CONFIG)).toBe(-DEFAULT_MONEY_CONFIG.missPenaltyLT)
  })

  it('deduplicates already recorded planned events and skips commitment-linked week events', () => {
    const day: LedgerDay = {
      date: '2026-12-25',
      settledAt: null,
      entries: [
        {
          id: 'e1',
          kind: 'planned',
          sourceId: 'w1',
          title: '已记录事件',
          quadrant: 1,
          plannedMin: 60,
          actualMin: 45,
          done: true,
          nightMin: 0,
          costTC: 11,
          deltaLT: 0.5
        }
      ],
      videoMin: 0,
      gameMin: 0,
      latePhone: false,
      dayLimit: 0,
      spentTC: 0,
      overdraft: 0,
      deltaLT: 0,
      nightPending: true,
      isRestDay: false
    }
    const events: WeekEvent[] = [
      {
        id: 'w1',
        date: '2026-12-25',
        title: '已记录事件',
        color: '#fff',
        quadrant: 1,
        startMin: 600,
        endMin: 660,
        remark: '',
        showInQuadrant: false,
        createdAt: '2026-12-25T00:00:00Z'
      },
      {
        id: 'w2',
        date: '2026-12-25',
        title: '限期绑定事件',
        color: '#fff',
        quadrant: 2,
        startMin: 700,
        endMin: 760,
        remark: '',
        showInQuadrant: false,
        commitmentId: 'c1',
        createdAt: '2026-12-25T00:00:00Z'
      },
      {
        id: 'w3',
        date: '2026-12-25',
        title: '新增计划事件',
        color: '#fff',
        quadrant: 2,
        startMin: 800,
        endMin: 860,
        remark: '',
        showInQuadrant: false,
        createdAt: '2026-12-25T00:00:00Z'
      }
    ]
    const rows = buildRows(day, events)
    expect(rows.map((r) => r.sourceId)).toEqual(['w1', 'w3'])
    expect(rows[0].actualMin).toBe(45)
    expect(rows[1].plannedMin).toBe(60)
  })

  it('derives carried overdraft from settled previous day snapshot', () => {
    const days: LedgerDay[] = [
      {
        date: '2026-12-24',
        settledAt: '2026-12-24T23:30:00Z',
        entries: [],
        videoMin: 0,
        gameMin: 0,
        latePhone: false,
        dayLimit: 80,
        spentTC: 110,
        overdraft: 30,
        deltaLT: 0,
        nightPending: false,
        isRestDay: false
      }
    ]
    expect(carriedOverdraftOf(days, '2026-12-25', DEFAULT_MONEY_CONFIG)).toBe(30)
    expect(carriedOverdraftOf(days, '2026-12-26', DEFAULT_MONEY_CONFIG)).toBe(0)
  })
})
