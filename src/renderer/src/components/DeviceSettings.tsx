import { useEffect, useState } from 'react'
import { PanelsTopLeft } from 'lucide-react'
import { version } from '../../../../package.json'
import { isAndroidRuntime } from '../lib/androidRuntime'
import { isDesktopRuntime } from '../lib/platformApi'
import {
  disableAndroidReminders, enableAndroidReminders, getAndroidReminderState,
  readReminderOptions, saveReminderOptions
} from '../lib/androidNotifications'
import type { ReminderOptions } from '../lib/androidReminderPlan'

export function About(): JSX.Element {
  return <>
    <div className="settings-brand"><PanelsTopLeft size={40} /><strong>象限</strong></div>
    <div className="settings-list">
      <div>版本<span>{version}</span></div>
      <div>运行平台<span>{isAndroidRuntime() ? 'Android' : isDesktopRuntime() ? '桌面端' : '本地离线版'}</span></div>
      <div>数据存储<span>仅保存在本机</span></div>
    </div>
  </>
}

function Switch({ label, checked, disabled, change }: {
  label: string; checked: boolean; disabled: boolean; change: () => void
}): JSX.Element {
  return <div>{label}
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      className={`mine-switch${checked ? ' on' : ''}`} onClick={change}><span className="mine-switch-knob" /></button>
  </div>
}

export function NotificationSettings(): JSX.Element {
  const android = isAndroidRuntime()
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [options, setOptions] = useState(readReminderOptions)
  useEffect(() => {
    if (!android) return
    let live = true
    void getAndroidReminderState().then(state => {
      if (live) setEnabled(state.enabled && state.permission === 'granted')
    }).catch(() => { if (live) setError('无法读取通知权限') })
      .finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [android])

  async function toggle(): Promise<void> {
    setBusy(true)
    setError('')
    try {
      if (enabled) {
        await disableAndroidReminders()
        setEnabled(false)
      } else {
        const state = await enableAndroidReminders()
        setEnabled(state.enabled && state.permission === 'granted')
        if (state.permission !== 'granted') setError('请在 Android 系统设置中允许通知')
      }
    } catch { setError('暂时无法更新通知权限') }
    finally { setBusy(false) }
  }
  function update(patch: Partial<ReminderOptions>): void {
    const next = { ...options, ...patch }
    try {
      saveReminderOptions(next)
      setOptions(next)
      setError('')
    } catch { setError('无法保存提醒设置') }
  }
  function option(key: Exclude<keyof ReminderOptions, 'reviewTime'>, label: string, available = true): JSX.Element {
    return <Switch label={label} disabled={busy || !enabled || !available}
      checked={enabled && available && options[key]} change={() => update({ [key]: !options[key] })} />
  }
  return <>
    <h4>本机通知</h4>
    {!android && <p>请在 Android 版象限中设置本机通知。</p>}
    {error && <p role="alert">{error}</p>}
    <div className="settings-list">
      <Switch label="本机提醒" disabled={busy} checked={enabled} change={() => void toggle()} />
      {option('resident', '通知栏常驻')}
    </div>
    <h4>周计划</h4>
    <div className="settings-list">
      {option('schedule', '事件提醒（提前 10 分钟）')}
      {option('atStart', '开始时提醒', options.schedule)}
      {option('details', '显示详细事件信息', options.schedule)}
    </div>
    <h4>其他提醒</h4>
    <div className="settings-list">
      {option('course', '上课提醒')}
      {option('settlement', '日结提醒')}
      {option('review', '周日复盘提醒')}
      <div>提醒时间<input aria-label="周日复盘提醒时间" type="time" value={options.reviewTime}
        disabled={busy || !enabled || !options.review}
        onChange={event => { if (event.target.value) update({ reviewTime: event.target.value }) }} /></div>
    </div>
  </>
}
