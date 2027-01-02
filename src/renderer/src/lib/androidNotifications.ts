import type { PermissionState } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { isAndroidRuntime, syncNativeAndroidReminders } from './androidRuntime'
import {
  ANDROID_REMINDER_CHANNELS,
  buildNativeReminderPayloads,
  buildResidentSnapshot,
  obsoleteAndroidReminderIds,
  planAndroidReminders,
  reconcileAndroidReminders,
  reminderOptions,
  type AndroidReminderData,
  type ReminderOptions
} from './androidReminderPlan'

const REMINDERS_KEY = 'quadrant-android-reminders-v1'
const SETTINGS_KEY = 'quadrant-android-reminder-settings-v1'
// Legacy Capacitor resident notification ID kept only to clean up old builds.
const RESIDENT_ID = 0
export const ANDROID_REMINDERS_CHANGED = 'quadrant:android-reminders-changed'

export interface AndroidReminderState {
  enabled: boolean
  permission: PermissionState
}

let pendingChange = Promise.resolve()
let latestChange = 0

export function readReminderOptions(): ReminderOptions {
  try {
    return reminderOptions(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'))
  } catch {
    return reminderOptions()
  }
}

export function saveReminderOptions(options: ReminderOptions): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(reminderOptions(options)))
  window.dispatchEvent(new Event(ANDROID_REMINDERS_CHANGED))
}

async function clearLegacyCapacitorNotifications(ownerId?: string): Promise<void> {
  try {
    const [{ notifications: pending }, { notifications: delivered }] = await Promise.all([
      LocalNotifications.getPending(),
      LocalNotifications.getDeliveredNotifications()
    ])
    const cancel = pending
      .filter((item) => item.id === RESIDENT_ID || obsoleteAndroidReminderIds([item], undefined).length > 0)
      .map((item) => ({ id: item.id }))
    if (cancel.length) await LocalNotifications.cancel({ notifications: cancel })
    const removeIds = [
      ...obsoleteAndroidReminderIds(delivered, ownerId),
      ...delivered.filter((item) => item.id === RESIDENT_ID).map((item) => item.id)
    ]
    if (removeIds.length) {
      await LocalNotifications.removeDeliveredNotificationsById({ ids: Array.from(new Set(removeIds)) })
    }
  } catch {
    // Legacy cleanup is best-effort.
  }
}

async function updateFallbackResident(visible: boolean): Promise<void> {
  const { notifications } = await LocalNotifications.getDeliveredNotifications()
  const present = notifications.some((item) => item.id === RESIDENT_ID)
  if (!visible && present) {
    await LocalNotifications.removeDeliveredNotificationsById({ ids: [RESIDENT_ID] })
  } else if (visible && !present) {
    const channel = { id: 'quadrant-resident', name: '通知栏常驻', importance: 2 as const }
    await LocalNotifications.createChannel(channel)
    await LocalNotifications.schedule({
      notifications: [
        {
          id: RESIDENT_ID,
          channelId: channel.id,
          title: '象限',
          body: '轻触打开象限',
          ongoing: true,
          autoCancel: false
        }
      ]
    })
  }
}

export async function getAndroidReminderState(): Promise<AndroidReminderState> {
  if (!isAndroidRuntime()) return { enabled: false, permission: 'denied' }
  const { display } = await LocalNotifications.checkPermissions()
  return { enabled: localStorage.getItem(REMINDERS_KEY) === 'enabled', permission: display }
}

export async function enableAndroidReminders(): Promise<AndroidReminderState> {
  if (!isAndroidRuntime()) return { enabled: false, permission: 'denied' }
  const current = await getAndroidReminderState()
  const permission =
    current.permission === 'granted'
      ? current.permission
      : (await LocalNotifications.requestPermissions()).display
  if (permission === 'granted') {
    localStorage.setItem(REMINDERS_KEY, 'enabled')
    window.dispatchEvent(new Event(ANDROID_REMINDERS_CHANGED))
  }
  return { enabled: permission === 'granted' || current.enabled, permission }
}

export async function disableAndroidReminders(): Promise<void> {
  if (!isAndroidRuntime()) return
  localStorage.removeItem(REMINDERS_KEY)
  await refreshAndroidReminders()
}

export function refreshAndroidReminders(input?: { data: AndroidReminderData; ownerId: string }): Promise<void> {
  if (!isAndroidRuntime()) return Promise.resolve()
  const request = ++latestChange
  const change = pendingChange.then(async () => {
    if (request !== latestChange) return
    const { enabled, permission } = await getAndroidReminderState()
    const active = enabled && permission === 'granted' ? input : undefined
    const options = readReminderOptions()
    const now = new Date()
    const desired = active ? planAndroidReminders(active.data, active.ownerId, now, undefined, options) : []
    const nativePayloads = buildNativeReminderPayloads(desired).filter((item) => item.atMs > Date.now())
    const snapshot = active
      ? buildResidentSnapshot(active.data, now)
      : {
          dayStartMin: 420,
          dayEndMin: 1440,
          updatedAtMs: now.getTime(),
          todayItems: [],
          pendingCommitments: { total: 0, dayCount: 0, weekCount: 0, topTitles: [] }
        }

    // Prefer native AlarmManager + Foreground Service (survives background kills & renders rich resident UI).
    const nativeRes = await syncNativeAndroidReminders({
      enabled: Boolean(active),
      resident: Boolean(active && options.resident),
      reminders: nativePayloads,
      snapshot
    })
    if (nativeRes.ok) {
      if (request === latestChange) {
        await clearLegacyCapacitorNotifications(active?.ownerId)
      }
      return
    }

    // Fallback path (non-native / mocked unit test environment).
    const { notifications: pending } = await LocalNotifications.getPending()
    if (request !== latestChange) return
    const { cancel, schedule } = reconcileAndroidReminders(desired, pending)
    const obsoleteIds = obsoleteAndroidReminderIds(pending, active?.ownerId)
    if (cancel.length) await LocalNotifications.cancel({ notifications: cancel })
    if (obsoleteIds.length) await LocalNotifications.removeDeliveredNotificationsById({ ids: obsoleteIds })
    if (request === latestChange) await updateFallbackResident(Boolean(active && options.resident))
    if (request !== latestChange || !schedule.length) return
    await Promise.all(ANDROID_REMINDER_CHANNELS.map((channel) => LocalNotifications.createChannel(channel)))
    if (request !== latestChange) return
    const stillUpcoming = schedule.filter((item) => item.schedule?.at && item.schedule.at.getTime() > Date.now())
    if (stillUpcoming.length) await LocalNotifications.schedule({ notifications: stillUpcoming })
  })
  pendingChange = change.catch(() => undefined)
  return change
}
