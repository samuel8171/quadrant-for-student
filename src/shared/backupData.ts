import { decodeAppDataText, LOCAL_SNAPSHOT_META_KEY, validAppData } from './appDataCodec'
import type { AppData } from './types'

export interface BackupSummary {
  goals: number
  events: number
  eventGroups: number
  weekPresets: number
  weekEvents: number
  courses: number
  commitments: number
  moneyEnabled: boolean
  moneyDays: number
  notes: number
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function buildBackupFileName(now: Date = new Date()): string {
  const yyyy = now.getFullYear()
  const mm = pad2(now.getMonth() + 1)
  const dd = pad2(now.getDate())
  const hh = pad2(now.getHours())
  const min = pad2(now.getMinutes())
  return `象限-备份-${yyyy}-${mm}-${dd}-${hh}${min}.json`
}

export function serializeBackupJson(data: AppData): string {
  const raw = data as AppData & Record<string, unknown>
  const clean: Record<string, unknown> = { ...raw }
  if (LOCAL_SNAPSHOT_META_KEY in clean) delete clean[LOCAL_SNAPSHOT_META_KEY]
  if (!validAppData(clean)) {
    throw new Error('当前数据格式异常，无法导出备份')
  }
  return JSON.stringify(clean, null, 2)
}

export function summarizeBackupData(data: AppData): BackupSummary {
  return {
    goals: data.goals.length,
    events: data.events.length,
    eventGroups: data.eventGroups?.length ?? 0,
    weekPresets: data.weekPresets.length,
    weekEvents: data.weekEvents.length,
    courses: data.timetable?.courses.length ?? 0,
    commitments: data.commitments?.length ?? 0,
    moneyEnabled: data.money?.enabled === true,
    moneyDays: data.money?.days.length ?? 0,
    notes: data.notes?.length ?? 0
  }
}

export function formatBackupSummary(summary: BackupSummary): string {
  const base = `目标 ${summary.goals} · 四象限 ${summary.events} · 预设 ${summary.weekPresets} · 周计划 ${summary.weekEvents} · 课表 ${summary.courses} 门 · 待排 ${summary.commitments} · 账本 ${summary.moneyDays} 天`
  return summary.notes > 0 ? `${base} · 随记 ${summary.notes}` : base
}

export function parseBackupJson(
  raw: string
): { ok: true; data: AppData; summary: BackupSummary } | { ok: false; error: string } {
  const decoded = decodeAppDataText(raw)
  if (decoded.kind !== 'ready') {
    return { ok: false, error: '所选文件不是有效的象限 JSON 备份，未修改当前数据。' }
  }
  return {
    ok: true,
    data: decoded.data,
    summary: summarizeBackupData(decoded.data)
  }
}
