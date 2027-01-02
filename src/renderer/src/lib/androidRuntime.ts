import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { NativeReminderPayload, ResidentSnapshotPayload } from './androidReminderPlan'

const TABLET_SMALLEST_WIDTH_DP = 600

export interface AndroidPermissionStatus {
  notifications: boolean
  exactAlarm: boolean
  overlay: boolean
  ignoringBatteryOptimizations: boolean
}

export interface PomodoroOverlayPayload {
  enabled: boolean
  mode: 'work' | 'rest'
  status: 'idle' | 'running' | 'paused'
  remainingMs: number
  targetEndMs: number | null
  totalMs: number
  workMin: number
  restMin: number
  cyclesTotal: number
  cycleIndex: number
  completedInCycle: number
  taskLabel: string
  theme: 'light' | 'dark'
  lightStyle: 'blend' | 'paper' | 'frost' | 'liquid'
}

export interface PomodoroOverlayActionEvent {
  action: 'toggle' | 'reset' | 'close' | 'open'
}

export interface ReminderTappedEvent {
  extraJson: string
}

interface QuadrantDeviceNative {
  getSmallestWidth(): Promise<{ smallestWidthDp: number }>
  exportBackupJson?(options: { fileName: string; content: string }): Promise<{ ok: boolean; location?: string }>
  downloadUpdateApk?(options: { url: string; fileName: string }): Promise<{ ok: boolean; fileName?: string }>
  openExternalUrl?(options: { url: string }): Promise<{ ok: boolean }>
  getPermissionStatus?(): Promise<AndroidPermissionStatus>
  openExactAlarmSettings?(): Promise<{ ok: boolean }>
  openOverlaySettings?(): Promise<{ ok: boolean }>
  requestIgnoreBatteryOptimizations?(): Promise<{ ok: boolean }>
  openAppNotificationSettings?(): Promise<{ ok: boolean }>
  syncNativeReminders?(options: {
    enabled: boolean
    resident: boolean
    remindersJson: string
    snapshotJson: string
  }): Promise<{ ok: boolean; scheduledCount?: number; exact?: boolean; residentRunning?: boolean }>
  scheduleTestReminder?(options: { delaySec?: number; title?: string; body?: string }): Promise<{
    ok: boolean
    atMs?: number
    exact?: boolean
  }>
  consumePendingReminderTarget?(): Promise<{ extraJson: string | null }>
  syncPomodoroOverlay?(options: PomodoroOverlayPayload): Promise<{
    ok: boolean
    showing?: boolean
    needsPermission?: boolean
  }>
  addListener?(
    eventName: 'pomodoroOverlayAction',
    listenerFunc: (event: PomodoroOverlayActionEvent) => void
  ): Promise<PluginListenerHandle>
  addListener?(
    eventName: 'reminderTapped',
    listenerFunc: (event: ReminderTappedEvent) => void
  ): Promise<PluginListenerHandle>
}

const AndroidDevice = registerPlugin<QuadrantDeviceNative>('QuadrantDevice')

export function isAndroidRuntime(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export function isAndroidDevice(): boolean {
  if (isAndroidRuntime()) return true
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
}

export async function isAndroidTablet(fallbackWidthDp: number): Promise<boolean> {
  if (!isAndroidRuntime()) return false
  try {
    const { smallestWidthDp } = await AndroidDevice.getSmallestWidth()
    if (Number.isFinite(smallestWidthDp) && smallestWidthDp > 0) {
      return smallestWidthDp >= TABLET_SMALLEST_WIDTH_DP
    }
  } catch {
    // The display size still lets the renderer start if the plugin is unavailable.
  }
  return fallbackWidthDp >= TABLET_SMALLEST_WIDTH_DP
}

export async function getAndroidPermissionStatus(): Promise<AndroidPermissionStatus | null> {
  if (!isAndroidRuntime() || !AndroidDevice.getPermissionStatus) return null
  try {
    return await AndroidDevice.getPermissionStatus()
  } catch {
    return null
  }
}

export async function openAndroidExactAlarmSettings(): Promise<{ ok: boolean; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.openExactAlarmSettings) {
    return { ok: false, error: '当前环境不支持打开闹钟权限设置' }
  }
  try {
    return await AndroidDevice.openExactAlarmSettings()
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '无法打开闹钟权限设置' }
  }
}

export async function openAndroidOverlaySettings(): Promise<{ ok: boolean; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.openOverlaySettings) {
    return { ok: false, error: '当前环境不支持打开悬浮窗权限设置' }
  }
  try {
    return await AndroidDevice.openOverlaySettings()
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '无法打开悬浮窗权限设置' }
  }
}

export async function requestAndroidIgnoreBatteryOptimizations(): Promise<{ ok: boolean; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.requestIgnoreBatteryOptimizations) {
    return { ok: false, error: '当前环境不支持申请电池优化白名单' }
  }
  try {
    return await AndroidDevice.requestIgnoreBatteryOptimizations()
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '无法打开电池优化设置' }
  }
}

export async function openAndroidNotificationSettings(): Promise<{ ok: boolean; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.openAppNotificationSettings) {
    return { ok: false, error: '当前环境不支持打开通知设置' }
  }
  try {
    return await AndroidDevice.openAppNotificationSettings()
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '无法打开通知设置' }
  }
}

export async function syncNativeAndroidReminders(payload: {
  enabled: boolean
  resident: boolean
  reminders: NativeReminderPayload[]
  snapshot: ResidentSnapshotPayload
}): Promise<{ ok: boolean; scheduledCount?: number; exact?: boolean; residentRunning?: boolean }> {
  if (!isAndroidRuntime() || !AndroidDevice.syncNativeReminders) {
    return { ok: false }
  }
  try {
    return await AndroidDevice.syncNativeReminders({
      enabled: payload.enabled,
      resident: payload.resident,
      remindersJson: JSON.stringify(payload.reminders),
      snapshotJson: JSON.stringify(payload.snapshot)
    })
  } catch {
    return { ok: false }
  }
}

export async function scheduleAndroidTestReminder(
  delaySec = 5
): Promise<{ ok: boolean; atMs?: number; exact?: boolean; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.scheduleTestReminder) {
    return { ok: false, error: '当前环境不支持测试原生提醒' }
  }
  try {
    return await AndroidDevice.scheduleTestReminder({
      delaySec,
      title: '象限提醒测试',
      body: '后台提醒通道与精确闹钟已生效'
    })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '发送测试提醒失败' }
  }
}

export async function consumePendingAndroidReminderTarget(): Promise<string | null> {
  if (!isAndroidRuntime() || !AndroidDevice.consumePendingReminderTarget) return null
  try {
    const res = await AndroidDevice.consumePendingReminderTarget()
    return res.extraJson ?? null
  } catch {
    return null
  }
}

export async function syncAndroidPomodoroOverlay(
  payload: PomodoroOverlayPayload
): Promise<{ ok: boolean; showing?: boolean; needsPermission?: boolean }> {
  if (!isAndroidRuntime() || !AndroidDevice.syncPomodoroOverlay) {
    return { ok: false, showing: false }
  }
  try {
    return await AndroidDevice.syncPomodoroOverlay(payload)
  } catch {
    return { ok: false, showing: false }
  }
}

export function addAndroidPomodoroOverlayListener(
  listener: (event: PomodoroOverlayActionEvent) => void
): Promise<PluginListenerHandle> | null {
  if (!isAndroidRuntime() || !AndroidDevice.addListener) return null
  return AndroidDevice.addListener('pomodoroOverlayAction', listener)
}

export function addAndroidReminderTappedListener(
  listener: (event: ReminderTappedEvent) => void
): Promise<PluginListenerHandle> | null {
  if (!isAndroidRuntime() || !AndroidDevice.addListener) return null
  return AndroidDevice.addListener('reminderTapped', listener)
}

export async function exportAndroidBackupJson(
  fileName: string,
  content: string
): Promise<{ ok: boolean; location?: string; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.exportBackupJson) {
    return { ok: false, error: '当前环境不支持原生导出' }
  }
  try {
    return await AndroidDevice.exportBackupJson({ fileName, content })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '原生导出失败' }
  }
}

export async function downloadAndroidUpdateApk(
  url: string,
  fileName: string
): Promise<{ ok: boolean; fileName?: string; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.downloadUpdateApk) {
    return { ok: false, error: '当前环境不支持原生下载' }
  }
  try {
    return await AndroidDevice.downloadUpdateApk({ url, fileName })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '启动下载失败' }
  }
}

export async function openAndroidExternalUrl(
  url: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.openExternalUrl) {
    return { ok: false, error: '当前环境不支持原生打开链接' }
  }
  try {
    return await AndroidDevice.openExternalUrl({ url })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '打开链接失败' }
  }
}
