import { App as NativeApp } from '@capacitor/app'
import type { PluginListenerHandle } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../state/appStore'
import { ANDROID_REMINDERS_CHANGED, refreshAndroidReminders } from './androidNotifications'
import { readAndroidReminderTarget } from './androidReminderPlan'
import { isAndroidRuntime } from './androidRuntime'

const LOCAL_OWNER_ID = 'local'

interface AndroidShellOptions {
  loaded: boolean
  saveNow(): Promise<void>
}

function reportNativeError(error: unknown): void {
  console.warn('Android 应用操作失败', error)
}

export function useAndroidShell(options: AndroidShellOptions): void {
  const { loaded } = options
  const timetable = useAppStore((state) => state.data.timetable)
  const weekEvents = useAppStore((state) => state.data.weekEvents)
  const commitments = useAppStore((state) => state.data.commitments)
  const money = useAppStore((state) => state.data.money)
  const recoveryMode = useAppStore((state) => state.recoveryMode)
  const [reminder, setReminder] = useState<ReturnType<typeof readAndroidReminderTarget>>(null)
  const [refresh, setRefresh] = useState(0)
  const lifecycle = useRef(options)
  lifecycle.current = options

  useEffect(() => {
    if (!isAndroidRuntime()) return
    let disposed = false
    const handles: PluginListenerHandle[] = []
    const listen = (listener: Promise<PluginListenerHandle>): void => {
      void listener.then((handle) => {
        if (disposed) return handle.remove()
        handles.push(handle)
      }).catch(reportNativeError)
    }
    const reconcile = (): void => {
      if (!disposed) setRefresh((value) => value + 1)
    }

    listen(NativeApp.addListener('resume', reconcile))
    listen(NativeApp.addListener('pause', () => {
      if (!disposed && lifecycle.current.loaded) void lifecycle.current.saveNow().catch(reportNativeError)
    }))
    listen(NativeApp.addListener('backButton', ({ canGoBack }) => {
      if (disposed) return
      const mask = Array.from(document.querySelectorAll<HTMLElement>('.modal-mask:not(.closing)')).at(-1)
      if (mask) mask.click()
      else if (canGoBack) window.history.back()
      else void NativeApp.minimizeApp().catch(reportNativeError)
    }))
    listen(LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      if (!disposed) setReminder(readAndroidReminderTarget(notification.extra))
    }))
    window.addEventListener(ANDROID_REMINDERS_CHANGED, reconcile)
    return () => {
      disposed = true
      window.removeEventListener(ANDROID_REMINDERS_CHANGED, reconcile)
      for (const handle of handles) void handle.remove().catch(reportNativeError)
    }
  }, [])

  useEffect(() => {
    if (!isAndroidRuntime() || !loaded) return
    let disposed = false
    void (async () => {
      if (disposed) return
      await refreshAndroidReminders(
        recoveryMode ? undefined : { ownerId: LOCAL_OWNER_ID, data: { timetable, weekEvents, commitments, money } }
      )
    })().catch(reportNativeError)
    return () => { disposed = true }
  }, [loaded, recoveryMode, refresh, timetable, weekEvents, commitments, money])

  useEffect(() => {
    if (!reminder || !loaded) return
    if (!recoveryMode) {
      if (reminder.kind === 'review') {
        useAppStore.getState().setPage('review')
        setReminder(null)
        return
      }
      const kind = reminder.kind === 'course' ? 'courses' : reminder.kind === 'schedule' ? 'day' :
        reminder.kind === 'settlement' ? 'settlement' : 'commitments'
      const scope = reminder.kind === 'commitment-week' ? 'week' : 'day'
      useAppStore.getState().openPlannerTarget({ kind, date: reminder.date, scope })
    }
    setReminder(null)
  }, [loaded, recoveryMode, reminder])
}
