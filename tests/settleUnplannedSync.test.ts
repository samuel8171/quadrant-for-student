import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetSyncGate, useAppStore } from '../src/renderer/src/state/appStore'
import { defaultData } from '../src/shared/defaults'
import { DEFAULT_MONEY_CONFIG, settleDay } from '../src/shared/money'
import type { LedgerEntry } from '../src/shared/types'


function makeUnplanned(id: string, title: string, actualMin = 30): LedgerEntry {
  return {
    id,
    kind: 'unplanned',
    sourceId: null,
    title,
    quadrant: 2,
    plannedMin: null,
    actualMin,
    done: true,
    nightMin: 0,
    costTC: 10,
    deltaLT: 0
  }
}

describe('settle panel unplanned entry persistence sync', () => {
  beforeEach(() => {
    resetSyncGate()
    useAppStore.setState({
      data: {
        ...defaultData(),
        money: {
          enabled: true,
          config: DEFAULT_MONEY_CONFIG,
          days: [],
          weeks: []
        }
      },
      loaded: true,
      recoveryMode: false
    })
  })

  afterEach(() => {
    resetSyncGate()
  })

  it('removes an unplanned entry from persisted ledger so reopening SettlePanel does not resurrect it', () => {
    const date = '2026-12-17'
    const e1 = makeUnplanned('unp-1', '临时改实验报告', 45)
    const e2 = makeUnplanned('unp-2', '取快递', 15)

    const store = useAppStore.getState()
    store.addUnplannedEntry(date, e1)
    store.addUnplannedEntry(date, e2)
    expect(useAppStore.getState().data.money?.days.find((d) => d.date === date)?.entries.map((e) => e.id)).toEqual([
      'unp-1',
      'unp-2'
    ])

    // 模拟在日结面板点击 × 移除 unp-1，关闭面板后重新读取账本构建行集
    store.removeUnplannedEntry(date, 'unp-1')
    const reopenedDay = useAppStore.getState().data.money?.days.find((d) => d.date === date)
    expect(reopenedDay?.entries.map((e) => e.id)).toEqual(['unp-2'])
  })

  it('refuses to remove entries on an already settled day or non-unplanned entries', () => {
    const settledDate = '2026-12-15'
    const openDate = '2026-12-16'
    const settledEntry = makeUnplanned('settled-unp', '已结算的计划外', 30)
    const settledDay = settleDay({
      date: settledDate,
      entries: [settledEntry],
      previousOverdraft: 0,
      settledAt: '2026-12-16T01:00:00.000Z',
      config: DEFAULT_MONEY_CONFIG
    })
    const plannedEntry: LedgerEntry = {
      id: 'plan-1',
      kind: 'planned',
      sourceId: 'ev-1',
      title: '高数习题',
      quadrant: 2,
      plannedMin: 60,
      actualMin: 60,
      done: true,
      nightMin: 0,
      costTC: 20,
      deltaLT: 0
    }
    const commitmentEntry: LedgerEntry = {
      ...makeUnplanned('comm-1', '限期任务', 30),
      commitmentId: 'c-1'
    }

    useAppStore.setState({
      data: {
        ...defaultData(),
        money: {
          enabled: true,
          config: DEFAULT_MONEY_CONFIG,
          days: [
            settledDay,
            {
              date: openDate,
              settledAt: null,
              entries: [plannedEntry, commitmentEntry],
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
          ],
          weeks: []
        }
      }
    })

    const store = useAppStore.getState()
    store.removeUnplannedEntry(settledDate, 'settled-unp')
    store.removeUnplannedEntry(openDate, 'plan-1')
    store.removeUnplannedEntry(openDate, 'comm-1')

    const days = useAppStore.getState().data.money?.days ?? []
    expect(days.find((d) => d.date === settledDate)?.entries.map((e) => e.id)).toEqual(['settled-unp'])
    expect(days.find((d) => d.date === openDate)?.entries.map((e) => e.id)).toEqual(['plan-1', 'comm-1'])
  })
})
