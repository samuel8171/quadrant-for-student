import type { PermissionState } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { isAndroidRuntime } from './androidRuntime'
import { reminderOptions, type ReminderOptions } from './androidReminderPlan'
import { ANDROID_REMINDER_CHANNELS, obsoleteAndroidReminderIds, planAndroidReminders, reconcileAndroidReminders, type AndroidReminderData } from './androidReminderPlan'

const REMINDERS_KEY = 'quadrant-android-reminders-v1'
const SETTINGS_KEY = 'quadrant-android-reminder-settings-v1'
// Scheduled reminders use positive IDs. Keep the ongoing notice out of that namespace.
const RESIDENT_ID = 0
export const ANDROID_REMINDERS_CHANGED = 'quadrant:android-reminders-changed'

export interface AndroidReminderState {
  enabled: boolean
  permission: PermissionState
}

let pendingChange = Promise.resolve()
let latestChange = 0

export function readReminderOptions(): ReminderOptions {
  try { return reminderOptions(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')) }
  catch { return reminderOptions() }
}

export function saveReminderOptions(options: ReminderOptions): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(reminderOptions(options)))
  window.dispatchEvent(new Event(ANDROID_REMINDERS_CHANGED))
}

async function updateResident(visible: boolean): Promise<void> {
  const { notifications } = await LocalNotifications.getDeliveredNotifications()
  const present = notifications.some(item => item.id === RESIDENT_ID)
  if (!visible && present) {
    await LocalNotifications.removeDeliveredNotificationsById({ ids: [RESIDENT_ID] })
  } else if (visible && !present) {
    const channel = { id: 'quadrant-resident', name: '通知栏常驻', importance: 2 as const }
    await LocalNotifications.createChannel(channel)
    await LocalNotifications.schedule({ notifications: [{
      id: RESIDENT_ID, channelId: channel.id, title: '象限', body: '轻触打开象限',
      ongoing: true, autoCancel: false
    }] })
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
  const permission = current.permission === 'granted'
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
    // In Capacitor's Android implementation, getPending also includes persisted
    // delivered notices. Use their ownership to clear both the alarm and tray.
    const { notifications: pending } = await LocalNotifications.getPending()
    if (request !== latestChange) return
    const options = readReminderOptions()
    const desired = active ? planAndroidReminders(active.data, active.ownerId, new Date(), undefined, options) : []
    const { cancel, schedule } = reconcileAndroidReminders(desired, pending)
    const obsoleteIds = obsoleteAndroidReminderIds(pending, active?.ownerId)
    if (cancel.length) await LocalNotifications.cancel({ notifications: cancel })
    if (obsoleteIds.length) await LocalNotifications.removeDeliveredNotificationsById({ ids: obsoleteIds })
    if (request === latestChange) await updateResident(Boolean(active && options.resident))
    if (request !== latestChange || !schedule.length) return
    await Promise.all(ANDROID_REMINDER_CHANNELS.map((channel) => LocalNotifications.createChannel(channel)))
    if (request !== latestChange) return
    const stillUpcoming = schedule.filter((item) => item.schedule?.at && item.schedule.at.getTime() > Date.now())
    if (stillUpcoming.length) await LocalNotifications.schedule({ notifications: stillUpcoming })
  })
  pendingChange = change.catch(() => undefined)
  return change
}
