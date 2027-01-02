import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LocalNotifications } from '@capacitor/local-notifications'
import { reminderOptions, DEFAULT_REMINDERS } from '../src/renderer/src/lib/androidReminderPlan'
import {
  enableAndroidReminders, disableAndroidReminders, readReminderOptions, refreshAndroidReminders, saveReminderOptions
} from '../src/renderer/src/lib/androidNotifications'

vi.mock('../src/renderer/src/lib/androidRuntime', () => ({
  isAndroidRuntime: () => true,
  syncNativeAndroidReminders: vi.fn(async () => ({ ok: false }))
}))
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: vi.fn(async () => ({ display: 'granted' })),
    getPending: vi.fn(async () => ({ notifications: [] })),
    getDeliveredNotifications: vi.fn(async () => ({ notifications: [] })),
    createChannel: vi.fn(), schedule: vi.fn(), removeDeliveredNotificationsById: vi.fn()
  }
}))

beforeEach(() => {
  const storage = new Map()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('validates local options and supports mutually-exclusive schedule timing with legacy migration', () => {
  expect(readReminderOptions()).toEqual(DEFAULT_REMINDERS)
  expect(reminderOptions({ reviewTime: '24:60', scheduleTiming: 'invalid' as unknown as 'before10' })).toEqual(DEFAULT_REMINDERS)
  expect(reminderOptions({ atStart: true }).scheduleTiming).toBe('atStart')
  const options = { ...DEFAULT_REMINDERS, scheduleTiming: 'atStart' as const, reviewTime: '09:03', review: true, details: true, settlement: false }
  saveReminderOptions(options)
  expect(readReminderOptions()).toEqual(options)
})

it('only posts a resident notification when explicitly enabled, avoids duplicates and clears on disable', async () => {
  const input = { ownerId: 'owner', data: { weekEvents: [] } }
  saveReminderOptions({ ...DEFAULT_REMINDERS, resident: true })
  await refreshAndroidReminders(input)
  expect(LocalNotifications.schedule).not.toHaveBeenCalled()
  await enableAndroidReminders()
  await refreshAndroidReminders(input)
  const notice = vi.mocked(LocalNotifications.schedule).mock.calls[0][0].notifications[0]
  expect(notice).toMatchObject({ ongoing: true, autoCancel: false, channelId: 'quadrant-resident' })
  vi.mocked(LocalNotifications.getDeliveredNotifications).mockResolvedValue({ notifications: [notice] })
  await refreshAndroidReminders(input)
  expect(LocalNotifications.schedule).toHaveBeenCalledTimes(1)
  await disableAndroidReminders()
  expect(LocalNotifications.removeDeliveredNotificationsById).toHaveBeenCalledWith({ ids: [notice.id] })
})
