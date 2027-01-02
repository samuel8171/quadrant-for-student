import { App as NativeApp } from '@capacitor/app'
import type { PluginListenerHandle } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { useEffect, useRef, useState } from 'react'
import { pomodoroDurationTotalMs } from '../components/now/PomodoroFocusView'
import { useAppStore } from '../state/appStore'
import { ANDROID_REMINDERS_CHANGED, refreshAndroidReminders } from './androidNotifications'
import { readAndroidReminderTarget } from './androidReminderPlan'
import {
  addAndroidPomodoroOverlayListener,
  addAndroidReminderTappedListener,
  consumePendingAndroidReminderTarget,
  isAndroidRuntime,
  syncAndroidPomodoroOverlay
} from './androidRuntime'
import { usePomodoroOverlayStore } from './pomodoroOverlaySettings'
import { useThemeStore } from './themeSettings'

const LOCAL_OWNER_ID = 'local'

interface AndroidShellOptions {
  loaded: boolean
  saveNow(): Promise<void>
}

function reportNativeError(error: unknown): void {
  console.warn('Android 应用操作失败', error)
}

function parseReminderExtraJson(extraJson: string | null | undefined): ReturnType<typeof readAndroidReminderTarget> {
  if (!extraJson) return null
  try {
    return readAndroidReminderTarget(JSON.parse(extraJson))
  } catch {
    return null
  }
}

export function useAndroidShell(options: AndroidShellOptions): void {
  const { loaded } = options
  const timetable = useAppStore((state) => state.data.timetable)
  const weekEvents = useAppStore((state) => state.data.weekEvents)
  const commitments = useAppStore((state) => state.data.commitments)
  const money = useAppStore((state) => state.data.money)
  const recoveryMode = useAppStore((state) => state.recoveryMode)

  const pomodoroMode = useAppStore((state) => state.pomodoroMode)
  const pomodoroStatus = useAppStore((state) => state.pomodoroStatus)
  const pomodoroWorkMin = useAppStore((state) => state.pomodoroWorkMin)
  const pomodoroRestMin = useAppStore((state) => state.pomodoroRestMin)
  const pomodoroLongRestMin = useAppStore((state) => state.pomodoroLongRestMin)
  const pomodoroCyclesTotal = useAppStore((state) => state.pomodoroCyclesTotal)
  const pomodoroCycleIndex = useAppStore((state) => state.pomodoroCycleIndex)
  const pomodoroCompletedInCycle = useAppStore((state) => state.pomodoroCompletedInCycle)
  const pomodoroTargetEndMs = useAppStore((state) => state.pomodoroTargetEndMs)
  const pausedRemainingKey = useAppStore((state) =>
    state.pomodoroStatus === 'running' ? -1 : state.pomodoroRemainingMs
  )
  const pomodoroTaskLabel = useAppStore((state) => state.pomodoroTaskLabel)

  const overlayEnabled = usePomodoroOverlayStore((state) => state.enabled)
  const setOverlayEnabled = usePomodoroOverlayStore((state) => state.setEnabled)
  const setOverlayActiveOnScreen = usePomodoroOverlayStore((state) => state.setActiveOnScreen)
  const resolvedTheme = useThemeStore((state) => state.resolved)
  const lightStyle = useThemeStore((state) => state.lightStyle)

  const [reminder, setReminder] = useState<ReturnType<typeof readAndroidReminderTarget>>(null)
  const [refresh, setRefresh] = useState(0)
  const [overlayRefresh, setOverlayRefresh] = useState(0)
  const lifecycle = useRef(options)
  lifecycle.current = options

  useEffect(() => {
    if (!isAndroidRuntime()) return
    let disposed = false
    const handles: PluginListenerHandle[] = []
    const listen = (listener: Promise<PluginListenerHandle> | null): void => {
      if (!listener) return
      void listener.then((handle) => {
        if (disposed) return handle.remove()
        handles.push(handle)
      }).catch(reportNativeError)
    }
    const reconcile = (): void => {
      if (!disposed) {
        setRefresh((value) => value + 1)
        setOverlayRefresh((value) => value + 1)
      }
    }
    const consumePendingTap = (): void => {
      void consumePendingAndroidReminderTarget()
        .then((extraJson) => {
          if (disposed) return
          const target = parseReminderExtraJson(extraJson)
          if (target) setReminder(target)
        })
        .catch(reportNativeError)
    }

    consumePendingTap()

    listen(
      NativeApp.addListener('resume', () => {
        if (disposed) return
        consumePendingTap()
        reconcile()
      })
    )
    listen(
      NativeApp.addListener('pause', () => {
        if (!disposed && lifecycle.current.loaded) void lifecycle.current.saveNow().catch(reportNativeError)
      })
    )
    listen(
      NativeApp.addListener('backButton', ({ canGoBack }) => {
        if (disposed) return
        const mask = Array.from(document.querySelectorAll<HTMLElement>('.modal-mask:not(.closing)')).at(-1)
        if (mask) mask.click()
        else if (canGoBack) window.history.back()
        else void NativeApp.minimizeApp().catch(reportNativeError)
      })
    )
    listen(
      LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
        if (!disposed) setReminder(readAndroidReminderTarget(notification.extra))
      })
    )
    listen(
      addAndroidReminderTappedListener(({ extraJson }) => {
        if (disposed) return
        const target = parseReminderExtraJson(extraJson)
        if (target) setReminder(target)
      })
    )
    listen(
      addAndroidPomodoroOverlayListener(({ action }) => {
        if (disposed) return
        const store = useAppStore.getState()
        if (action === 'toggle') {
          store.togglePomodoro(Date.now())
        } else if (action === 'reset') {
          store.resetPomodoro()
        } else if (action === 'close') {
          setOverlayEnabled(false)
          setOverlayActiveOnScreen(false)
        }
      })
    )
    window.addEventListener(ANDROID_REMINDERS_CHANGED, reconcile)
    return () => {
      disposed = true
      window.removeEventListener(ANDROID_REMINDERS_CHANGED, reconcile)
      for (const handle of handles) void handle.remove().catch(reportNativeError)
    }
  }, [setOverlayActiveOnScreen, setOverlayEnabled])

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

  // Sync Pomodoro floating overlay with state & theme (intentionally omits per-250ms remainingMs while running,
  // because QuadrantPomodoroOverlayService ticks smoothly in native using targetEndMs).
  useEffect(() => {
    if (!isAndroidRuntime()) return
    let disposed = false
    const totalMs = pomodoroDurationTotalMs(
      pomodoroMode,
      pomodoroWorkMin,
      pomodoroRestMin,
      pomodoroLongRestMin,
      pomodoroCompletedInCycle,
      pomodoroCyclesTotal
    )
    const remaining =
      pomodoroStatus === 'running' && pomodoroTargetEndMs !== null
        ? Math.max(0, pomodoroTargetEndMs - Date.now())
        : useAppStore.getState().pomodoroRemainingMs
    void syncAndroidPomodoroOverlay({
      enabled: overlayEnabled,
      mode: pomodoroMode,
      status: pomodoroStatus,
      remainingMs: remaining,
      targetEndMs: pomodoroStatus === 'running' ? pomodoroTargetEndMs : null,
      totalMs,
      workMin: pomodoroWorkMin,
      restMin: pomodoroRestMin,
      cyclesTotal: pomodoroCyclesTotal,
      cycleIndex: pomodoroCycleIndex,
      completedInCycle: pomodoroCompletedInCycle,
      taskLabel: pomodoroTaskLabel,
      theme: resolvedTheme,
      lightStyle
    })
      .then((res) => {
        if (!disposed) setOverlayActiveOnScreen(Boolean(res.showing))
      })
      .catch(reportNativeError)
    return () => {
      disposed = true
    }
  }, [
    overlayEnabled,
    overlayRefresh,
    pomodoroMode,
    pomodoroStatus,
    pomodoroWorkMin,
    pomodoroRestMin,
    pomodoroLongRestMin,
    pomodoroCyclesTotal,
    pomodoroCycleIndex,
    pomodoroCompletedInCycle,
    pomodoroTargetEndMs,
    pausedRemainingKey,
    pomodoroTaskLabel,
    resolvedTheme,
    lightStyle,
    setOverlayActiveOnScreen
  ])

  useEffect(() => {
    if (!reminder || !loaded) return
    if (!recoveryMode) {
      if (reminder.kind === 'review') {
        useAppStore.getState().openReview()
        setReminder(null)
        return
      }
      const kind =
        reminder.kind === 'course'
          ? 'courses'
          : reminder.kind === 'schedule'
            ? 'day'
            : reminder.kind === 'settlement'
              ? 'settlement'
              : 'commitments'
      const scope = reminder.kind === 'commitment-week' ? 'week' : 'day'
      useAppStore.getState().openPlannerTarget({ kind, date: reminder.date, scope })
    }
    setReminder(null)
  }, [loaded, recoveryMode, reminder])
}
