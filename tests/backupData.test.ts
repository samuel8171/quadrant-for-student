import { describe, expect, it } from 'vitest'
import { LOCAL_SNAPSHOT_META_KEY } from '../src/shared/appDataCodec'
import {
  buildBackupFileName,
  formatBackupSummary,
  parseBackupJson,
  serializeBackupJson,
  summarizeBackupData
} from '../src/shared/backupData'
import type { AppData } from '../src/shared/types'

function sampleData(): AppData {
  return {
    version: 3,
    goals: [{
      id: 'g1',
      title: '完成毕设',
      type: 'long',
      done: false,
      remark: '',
      groupTitles: ['第一阶段'],
      subtasks: [{ id: 's1', title: '开题报告', done: true, group: 1, remark: '', order: 0 }],
      order: 0,
      createdAt: '2026-12-01T00:00:00.000Z'
    }],
    events: [{
      id: 'e1',
      text: '高数复习',
      remark: '',
      quadrant: 2,
      x: 1,
      y: 2,
      width: 6,
      createdAt: '2026-12-01T00:00:00.000Z'
    }],
    eventGroups: [],
    weekPresets: [{
      id: 'p1',
      title: '自习 90m',
      color: '#8AB4F8',
      quadrant: 2,
      durationMin: 90,
      remark: '',
      createdAt: '2026-12-01T00:00:00.000Z'
    }],
    weekEvents: [{
      id: 'w1',
      date: '2026-12-22',
      title: '自习 90m',
      color: '#8AB4F8',
      quadrant: 2,
      startMin: 540,
      endMin: 630,
      remark: '',
      showInQuadrant: false,
      createdAt: '2026-12-01T00:00:00.000Z'
    }],
    weekCounterOffset: 0
  }
}

describe('backupData helpers', () => {
  it('builds a timestamped backup filename', () => {
    expect(buildBackupFileName(new Date(2026, 11, 22, 9, 5))).toBe('象限-备份-2026-12-22-0905.json')
  })

  it('serializes clean AppData without local snapshot metadata', () => {
    const withMeta = {
      ...sampleData(),
      [LOCAL_SNAPSHOT_META_KEY]: { snapshotId: 'snap-1', deviceId: 'dev-1', dirty: true }
    } as AppData
    const serialized = serializeBackupJson(withMeta)
    expect(serialized).not.toContain(LOCAL_SNAPSHOT_META_KEY)
    const parsed = parseBackupJson(serialized)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.summary.goals).toBe(1)
      expect(parsed.summary.events).toBe(1)
      expect(parsed.summary.weekPresets).toBe(1)
      expect(parsed.summary.weekEvents).toBe(1)
      expect(formatBackupSummary(parsed.summary)).toContain('目标 1')
    }
  })

  it('migrates valid v1 backup and rejects invalid or future backups', () => {
    const v1 = JSON.stringify({
      version: 1,
      goals: [{ id: 'g1', title: '旧目标', type: 'short', done: false, createdAt: '2025-01-01T00:00:00Z' }],
      events: [{ id: 'e1', text: '旧卡片', quadrant: 1, x: 0, y: 0, createdAt: '2025-01-01T00:00:00Z' }]
    })
    const okV1 = parseBackupJson(v1)
    expect(okV1.ok).toBe(true)
    if (okV1.ok) {
      expect(okV1.data.version).toBe(2)
      expect(summarizeBackupData(okV1.data).goals).toBe(1)
    }

    expect(parseBackupJson('{bad json').ok).toBe(false)
    expect(parseBackupJson(JSON.stringify({ version: 99, goals: [] })).ok).toBe(false)
    expect(parseBackupJson(JSON.stringify({ version: 3, goals: 'nope' })).ok).toBe(false)
  })

})
