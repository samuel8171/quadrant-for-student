import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  Check, Copy, Download, ExternalLink, FolderOpen, Play, RefreshCw, Upload, X
} from 'lucide-react'
import AppIcon from './AppIcon'
import { ElasticTabs } from './dawn/ElasticTabs'
import { TimeWheelPicker } from './dawn/WheelPicker'
import { version } from '../../../../package.json'
import {
  STUDENT_LATEST_RELEASE_API,
  STUDENT_RELEASES_URL,
  compareVersions,
  formatByteSize,
  parseGitHubRelease,
  pickPlatformAsset,
  type UpdateAsset,
  type UpdateCheckResult,
  type UpdateDownloadProgress
} from '../../../shared/appUpdate'
import {
  buildBackupFileName,
  formatBackupSummary,
  parseBackupJson,
  serializeBackupJson,
  summarizeBackupData,
  type BackupSummary
} from '../../../shared/backupData'
import type { AppData } from '../../../shared/types'
import {
  downloadAndroidUpdateApk,
  exportAndroidBackupJson,
  getAndroidPermissionStatus,
  isAndroidRuntime,
  openAndroidExactAlarmSettings,
  openAndroidExternalUrl,
  openAndroidNotificationSettings,
  openAndroidOverlaySettings,
  requestAndroidIgnoreBatteryOptimizations,
  scheduleAndroidTestReminder,
  type AndroidPermissionStatus
} from '../lib/androidRuntime'
import { toggleAndroidPomodoroOverlay, usePomodoroOverlayStore } from '../lib/pomodoroOverlaySettings'
import { getPlatformApi, isDesktopRuntime } from '../lib/platformApi'
import { useAppStore } from '../state/appStore'
import {
  disableAndroidReminders, enableAndroidReminders, getAndroidReminderState,
  readReminderOptions, saveReminderOptions
} from '../lib/androidNotifications'
import type { ReminderOptions, ScheduleReminderTiming } from '../lib/androidReminderPlan'

function triggerBlobDownload(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function openProjectUrl(url: string): Promise<{ ok: boolean; error?: string }> {
  const api = getPlatformApi()
  if (api.openExternalUrl) {
    return api.openExternalUrl(url)
  }
  if (isAndroidRuntime()) {
    const res = await openAndroidExternalUrl(url)
    if (res.ok) return res
  }
  const opened = window.open(url, '_blank', 'noopener,noreferrer')
  if (opened) return { ok: true }
  return { ok: false, error: '浏览器拦截了新窗口，请复制链接后打开。' }
}

async function checkLatestReleaseWeb(): Promise<UpdateCheckResult> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 15_000)
  try {
    const res = await fetch(STUDENT_LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal
    })
    if (!res.ok) {
      if (res.status === 403 || res.status === 429) {
        return { ok: false, error: 'GitHub 接口请求过于频繁，请稍后重试或直接打开发布页' }
      }
      if (res.status === 404) {
        return { ok: false, error: '暂未找到已发布的学生离线版安装包' }
      }
      return { ok: false, error: `检查更新失败（HTTP ${res.status}）` }
    }
    const json: unknown = await res.json()
    const release = parseGitHubRelease(json)
    if (!release) {
      return { ok: false, error: '版本信息解析失败，请前往发布页手动查看' }
    }
    return {
      ok: true,
      currentVersion: version,
      hasUpdate: compareVersions(version, release.version) < 0,
      release
    }
  } catch {
    return { ok: false, error: '无法连接 GitHub，请检查网络或代理后重试，也可手动打开发布页。' }
  } finally {
    window.clearTimeout(timer)
  }
}


export function BackupSettings(): JSX.Element {
  const data = useAppStore((s) => s.data)
  const recoveryMode = useAppStore((s) => s.recoveryMode)
  const importBackupData = useAppStore((s) => s.importBackupData)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [pendingImport, setPendingImport] = useState<{
    fileName: string
    data: AppData
    summary: BackupSummary
  } | null>(null)

  const currentSummary = summarizeBackupData(data)

  const handleExport = async (): Promise<void> => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const content = serializeBackupJson(data)
      const fileName = buildBackupFileName()
      const api = getPlatformApi()
      if (api.exportBackupJson) {
        const res = await api.exportBackupJson(fileName, content)
        if (res.canceled) return
        if (!res.ok) {
          setError(res.error || '导出备份失败')
          return
        }
        setNotice(res.filePath ? `已导出至 ${res.filePath}` : `已导出备份文件：${fileName}`)
        return
      }
      if (isAndroidRuntime()) {
        const res = await exportAndroidBackupJson(fileName, content)
        if (res.ok) {
          setNotice(`已导出至 ${res.location ?? `Download/${fileName}`}`)
          return
        }
      }
      triggerBlobDownload(fileName, content)
      setNotice(`已导出备份文件：${fileName}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出备份失败')
    } finally {
      setBusy(false)
    }
  }

  const stageImportContent = (fileName: string, raw: string): void => {
    const parsed = parseBackupJson(raw)
    if (!parsed.ok) {
      setPendingImport(null)
      setError(parsed.error)
      return
    }
    setError('')
    setNotice('')
    setPendingImport({ fileName, data: parsed.data, summary: parsed.summary })
  }

  const handleImportClick = async (): Promise<void> => {
    setError('')
    setNotice('')
    const api = getPlatformApi()
    if (api.importBackupJson) {
      setBusy(true)
      try {
        const res = await api.importBackupJson()
        if (res.canceled) return
        if (!res.ok || typeof res.content !== 'string') {
          setError(res.error || '读取备份文件失败')
          return
        }
        stageImportContent(res.fileName || 'backup.json', res.content)
      } catch (err) {
        setError(err instanceof Error ? err.message : '读取备份文件失败')
      } finally {
        setBusy(false)
      }
      return
    }
    fileInputRef.current?.click()
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    setBusy(true)
    try {
      const content = await file.text()
      stageImportContent(file.name, content)
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取备份文件失败')
    } finally {
      setBusy(false)
    }
  }

  const confirmImport = async (): Promise<void> => {
    if (!pendingImport) return
    setBusy(true)
    setError('')
    try {
      const result = await importBackupData(pendingImport.data)
      if (!result.ok) {
        setError(result.error || '导入备份失败')
        return
      }
      const importedName = pendingImport.fileName
      setPendingImport(null)
      setNotice(`已从「${importedName}」恢复本地数据`)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <h4>本地 JSON 备份</h4>
    <div className="settings-list">
      <div>目标<span>{currentSummary.goals}</span></div>
      <div>四象限事件<span>{currentSummary.events}{currentSummary.eventGroups > 0 ? `（${currentSummary.eventGroups} 组）` : ''}</span></div>
      <div>周计划 / 预设<span>{currentSummary.weekEvents} / {currentSummary.weekPresets}</span></div>
      <div>课表 / 待排事项<span>{currentSummary.courses} 门 / {currentSummary.commitments} 件</span></div>
      <div>金钱账本<span>{currentSummary.moneyEnabled ? `已开启（${currentSummary.moneyDays} 天）` : `${currentSummary.moneyDays > 0 ? `已关闭（保留 ${currentSummary.moneyDays} 天）` : '未启用'}`}</span></div>
    </div>
    <p className="backup-note">备份包含目标、四象限、周计划与预设、课表、待排事项与金钱账本；不包含本地图片附件与壁纸。</p>
    {recoveryMode && <p role="alert">当前处于恢复预览模式，已禁用覆盖导入以保护原始存档。</p>}
    <div className="settings-actions-row">
      <button type="button" className="settings-reset settings-reset--primary settings-btn-inline" disabled={busy} onClick={() => void handleExport()}>
        <Download size={15} aria-hidden="true" />
        导出 JSON 备份
      </button>
      <button type="button" className="settings-reset settings-btn-inline" disabled={busy || recoveryMode} onClick={() => void handleImportClick()}>
        <Upload size={15} aria-hidden="true" />
        导入 JSON 备份
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="backup-import-input"
        onChange={(event) => void handleFileChange(event)}
      />
    </div>
    {notice && <p className="settings-status" role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {pendingImport && (
      <div className="backup-confirm" role="region" aria-label="确认导入备份">
        <strong>确认用「{pendingImport.fileName}」覆盖当前数据？</strong>
        <p className="backup-confirm-row">当前本机：{formatBackupSummary(currentSummary)}</p>
        <p className="backup-confirm-row">备份文件：{formatBackupSummary(pendingImport.summary)}</p>
        <p className="backup-confirm-warn">覆盖前会自动保留一份本机备份副本，导入完成后立即生效。</p>
        <div className="settings-actions-row">
          <button type="button" className="settings-reset" disabled={busy} onClick={() => setPendingImport(null)}>
            取消
          </button>
          <button type="button" className="settings-reset settings-reset--primary" disabled={busy} onClick={() => void confirmImport()}>
            确认导入覆盖
          </button>
        </div>
      </div>
    )}
  </>
}

export function About(): JSX.Element {
  const desktop = isDesktopRuntime()
  const android = isAndroidRuntime()
  const [copied, setCopied] = useState(false)
  const [checking, setChecking] = useState(false)
  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(null)
  const [progress, setProgress] = useState<UpdateDownloadProgress | null>(null)
  const [downloadedPath, setDownloadedPath] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const copiedTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const api = getPlatformApi()
    if (!api.onAppUpdateProgress) return
    return api.onAppUpdateProgress((next) => {
      setProgress(next)
      if (next.status === 'done' && next.filePath) {
        setDownloadedPath(next.filePath)
        setActionNotice('安装包已下载完成。')
      } else if (next.status === 'canceled') {
        setActionNotice('已取消下载。')
      } else if (next.status === 'error') {
        setActionError(next.error || '下载更新失败')
      }
    })
  }, [])

  useEffect(() => () => {
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current)
  }, [])

  const handleOpenReleases = async (url = STUDENT_RELEASES_URL): Promise<void> => {
    setActionError('')
    const res = await openProjectUrl(url)
    if (!res.ok && res.error) setActionError(res.error)
  }

  const handleCopyUrl = async (): Promise<void> => {
    setActionError('')
    try {
      await navigator.clipboard.writeText(STUDENT_RELEASES_URL)
      setCopied(true)
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current)
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setActionError('复制失败，请手动复制地址。')
    }
  }

  const handleCheckUpdate = async (): Promise<void> => {
    setChecking(true)
    setActionError('')
    setActionNotice('')
    try {
      const api = getPlatformApi()
      const res = api.checkAppUpdate ? await api.checkAppUpdate() : await checkLatestReleaseWeb()
      setCheckResult(res)
    } finally {
      setChecking(false)
    }
  }

  const handleDownloadAsset = async (asset: UpdateAsset): Promise<void> => {
    setActionError('')
    setActionNotice('')
    setDownloadedPath(null)
    const api = getPlatformApi()
    if (api.downloadAppUpdate) {
      setProgress({ status: 'downloading', downloaded: 0, total: asset.size, percent: 0 })
      const res = await api.downloadAppUpdate(asset.url, asset.name)
      if (res.canceled) {
        setProgress(null)
        return
      }
      if (!res.ok) {
        setProgress(null)
        setActionError(res.error || '下载更新失败')
        return
      }
      if (res.filePath) {
        setDownloadedPath(res.filePath)
        setActionNotice('安装包已下载完成。')
      }
      return
    }
    if (android && asset.platform === 'android') {
      const res = await downloadAndroidUpdateApk(asset.url, asset.name)
      if (res.ok) {
        setActionNotice(`已开始在系统通知栏下载 ${asset.name}，下载完成后点击通知即可安装。`)
        return
      }
    }
    const openRes = await openProjectUrl(asset.url)
    if (!openRes.ok && openRes.error) setActionError(openRes.error)
    else setActionNotice(`已开始下载 ${asset.name}`)
  }

  const handleCancelDownload = async (): Promise<void> => {
    const api = getPlatformApi()
    await api.cancelAppUpdateDownload?.()
  }

  const handleOpenDownloaded = async (): Promise<void> => {
    if (!downloadedPath) return
    setActionError('')
    const api = getPlatformApi()
    const res = await api.openDownloadedUpdate?.(downloadedPath)
    if (res && !res.ok) setActionError(res.error || '无法运行安装包')
  }

  const handleShowInFolder = async (): Promise<void> => {
    if (!downloadedPath) return
    setActionError('')
    const api = getPlatformApi()
    const res = await api.showDownloadedUpdateInFolder?.(downloadedPath)
    if (res && !res.ok) setActionError(res.error || '无法打开所在文件夹')
  }

  const downloading = progress?.status === 'downloading'
  const platformKey = desktop ? 'windows' : android ? 'android' : 'web'
  const release = checkResult?.ok ? checkResult.release : null
  const primaryAsset = release ? pickPlatformAsset(release, platformKey) : null

  return <>
    <div className="settings-brand"><AppIcon className="brand-logo" size={44} /><strong>象限</strong></div>
    <div className="settings-list">
      <div>版本<span>{version}</span></div>
      <div>运行平台<span>{android ? 'Android' : desktop ? '桌面端' : '本地离线版'}</span></div>
      <div className="about-link-row">
        <div className="about-link-copy">
          <strong>学生离线版项目</strong>
          <small>github.com/samuel8171/quadrant-for-student</small>
        </div>
        <div className="about-link-actions">
          <button type="button" className="about-chip-btn" onClick={() => void handleCopyUrl()}>
            {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copied ? '已复制' : '复制'}
          </button>
          <button type="button" className="about-chip-btn" onClick={() => void handleOpenReleases()}>
            <ExternalLink size={14} aria-hidden="true" />
            下载页
          </button>
        </div>
      </div>
    </div>

    <div className="update-section">
      <div className="update-head">
        <h4>软件更新</h4>
        <button
          type="button"
          className="settings-reset settings-btn-inline update-check-btn"
          disabled={checking || downloading}
          onClick={() => void handleCheckUpdate()}
        >
          <RefreshCw size={14} className={checking ? 'spin' : undefined} aria-hidden="true" />
          {checking ? '检查中…' : '检查更新'}
        </button>
      </div>

      {checkResult && !checkResult.ok && (
        <div className="update-card">
          <p role="alert">{checkResult.error}</p>
          <div className="settings-actions-row">
            <button type="button" className="settings-reset settings-btn-inline" onClick={() => void handleOpenReleases()}>
              <ExternalLink size={14} aria-hidden="true" />
              手动前往发布页
            </button>
          </div>
        </div>
      )}

      {checkResult?.ok && release && (
        <div className="update-card">
          <div className="update-meta">
            <span className={`update-badge${checkResult.hasUpdate ? ' is-new' : ''}`}>
              {checkResult.hasUpdate ? `发现新版本 v${release.version}` : `已是最新版本 v${version}`}
            </span>
            {release.publishedAt && (
              <small>{new Date(release.publishedAt).toLocaleDateString('zh-CN')}</small>
            )}
          </div>
          {release.notes && <pre className="update-notes">{release.notes}</pre>}

          {downloading && progress && (
            <div className="update-progress">
              <div className="update-progress-track" aria-hidden="true">
                <div
                  className="update-progress-fill"
                  style={{ transform: `scaleX(${((progress.percent ?? 0) / 100).toFixed(4)})` }}
                />
              </div>
              <div className="update-progress-meta">
                <span>
                  {formatByteSize(progress.downloaded)}
                  {progress.total > 0 ? ` / ${formatByteSize(progress.total)}` : ''}
                  {progress.percent !== null ? `（${progress.percent}%）` : ''}
                </span>
                <button type="button" className="about-chip-btn" onClick={() => void handleCancelDownload()}>
                  <X size={13} aria-hidden="true" />
                  取消
                </button>
              </div>
            </div>
          )}

          {!downloading && downloadedPath && (
            <div className="settings-actions-row">
              <button type="button" className="settings-reset settings-reset--primary settings-btn-inline" onClick={() => void handleOpenDownloaded()}>
                <Play size={14} aria-hidden="true" />
                运行安装包
              </button>
              <button type="button" className="settings-reset settings-btn-inline" onClick={() => void handleShowInFolder()}>
                <FolderOpen size={14} aria-hidden="true" />
                打开文件夹
              </button>
            </div>
          )}

          {!downloading && !downloadedPath && (
            <div className="settings-actions-row">
              {platformKey === 'web' ? (
                <>
                  {release.windowsAsset && (
                    <button
                      type="button"
                      className="settings-reset settings-reset--primary settings-btn-inline"
                      onClick={() => void handleDownloadAsset(release.windowsAsset!)}
                    >
                      <Download size={14} aria-hidden="true" />
                      下载 Windows 版（{formatByteSize(release.windowsAsset.size)}）
                    </button>
                  )}
                  {release.androidAsset && (
                    <button
                      type="button"
                      className="settings-reset settings-btn-inline"
                      onClick={() => void handleDownloadAsset(release.androidAsset!)}
                    >
                      <Download size={14} aria-hidden="true" />
                      下载 Android 版（{formatByteSize(release.androidAsset.size)}）
                    </button>
                  )}
                </>
              ) : primaryAsset ? (
                <button
                  type="button"
                  className={`settings-reset settings-btn-inline${checkResult.hasUpdate ? ' settings-reset--primary' : ''}`}
                  onClick={() => void handleDownloadAsset(primaryAsset)}
                >
                  <Download size={14} aria-hidden="true" />
                  {checkResult.hasUpdate ? '直接下载更新' : '重新下载安装包'}（{formatByteSize(primaryAsset.size)}）
                </button>
              ) : null}
              <button
                type="button"
                className="settings-reset settings-btn-inline"
                onClick={() => void handleOpenReleases(release.releaseUrl)}
              >
                <ExternalLink size={14} aria-hidden="true" />
                查看发布页
              </button>
            </div>
          )}
        </div>
      )}

      {actionNotice && <p className="settings-status" role="status">{actionNotice}</p>}
      {actionError && <p role="alert">{actionError}</p>}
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
  const [testing, setTesting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [options, setOptions] = useState(readReminderOptions)
  const [perms, setPerms] = useState<AndroidPermissionStatus | null>(null)
  const overlayEnabled = usePomodoroOverlayStore((s) => s.enabled)

  useEffect(() => {
    if (!android) {
      setBusy(false)
      return
    }
    let live = true
    const loadState = (): void => {
      void Promise.all([getAndroidReminderState(), getAndroidPermissionStatus()])
        .then(([state, permState]) => {
          if (!live) return
          setEnabled(state.enabled && state.permission === 'granted')
          setPerms(permState)
        })
        .catch(() => { if (live) setError('无法读取通知权限') })
        .finally(() => { if (live) setBusy(false) })
    }
    loadState()
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') loadState()
    }
    window.addEventListener('focus', loadState)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      live = false
      window.removeEventListener('focus', loadState)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [android])

  async function toggle(): Promise<void> {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (enabled) {
        await disableAndroidReminders()
        setEnabled(false)
      } else {
        const state = await enableAndroidReminders()
        const granted = state.enabled && state.permission === 'granted'
        setEnabled(granted)
        if (!granted) setError('请在 Android 系统设置中允许通知')
        const permState = await getAndroidPermissionStatus()
        setPerms(permState)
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
      setNotice('')
    } catch { setError('无法保存提醒设置') }
  }

  async function handleTestReminder(): Promise<void> {
    setTesting(true)
    setError('')
    setNotice('')
    try {
      const res = await scheduleAndroidTestReminder(5)
      if (!res.ok) {
        setError(res.error || '发送测试提醒失败')
      } else {
        setNotice(
          res.exact
            ? '已预约 5 秒后的精确测试提醒，可现在切到桌面或划掉后台验证弹出。'
            : '已预约 5 秒后的测试提醒（未开启精确闹钟权限时系统可能略有延迟）。'
        )
      }
    } finally {
      setTesting(false)
    }
  }

  async function handleToggleOverlay(): Promise<void> {
    setError('')
    setNotice('')
    const res = await toggleAndroidPomodoroOverlay()
    const permState = await getAndroidPermissionStatus()
    setPerms(permState)
    if (!res.enabled) {
      setNotice('已关闭番茄钟悬浮窗')
    } else if (res.needsPermission) {
      setNotice('请先在系统设置中开启「显示在其他应用的上层」，授权后返回即自动生效。')
    }
  }

  function option(
    key: 'resident' | 'schedule' | 'details' | 'settlement' | 'course' | 'review',
    label: string,
    available = true
  ): JSX.Element {
    return (
      <Switch
        label={label}
        disabled={busy || !enabled || !available}
        checked={enabled && available && options[key]}
        change={() => update({ [key]: !options[key] })}
      />
    )
  }

  const timingItems: { value: ScheduleReminderTiming; label: string }[] = [
    { value: 'before10', label: '提前 10 分钟' },
    { value: 'atStart', label: '开始时提醒' }
  ]

  return <>
    <h4>本机通知与后台常驻</h4>
    {!android && <p>请在 Android 版象限中设置本机通知、后台服务与番茄钟悬浮窗。</p>}
    {notice && <p className="settings-status" role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="settings-list">
      <Switch label="本机提醒" disabled={busy || !android} checked={enabled} change={() => void toggle()} />
      {option('resident', '后台常驻服务（通知栏常驻）')}
    </div>
    <p className="backup-note">
      开启后台常驻后，系统通知栏将实时展示当日时间流逝圆环、进行中/下一项日程进度条与待排事项提醒，并提升后台被清理后的提醒送达率。
    </p>
    {android && (
      <>
        <h4>系统权限检查</h4>
        <div className="settings-list">
          <div>
            通知权限
            {perms?.notifications ? (
              <span className="settings-perm-ok">已允许</span>
            ) : (
              <button type="button" className="about-chip-btn" onClick={() => void openAndroidNotificationSettings()}>
                去开启
              </button>
            )}
          </div>
          <div>
            闹钟和提醒（精确准点）
            {perms?.exactAlarm ? (
              <span className="settings-perm-ok">已允许</span>
            ) : (
              <button type="button" className="about-chip-btn" onClick={() => void openAndroidExactAlarmSettings()}>
                去开启
              </button>
            )}
          </div>
          <div>
            后台无限制（防系统杀进程）
            {perms?.ignoringBatteryOptimizations ? (
              <span className="settings-perm-ok">已开启</span>
            ) : (
              <button type="button" className="about-chip-btn" onClick={() => void requestAndroidIgnoreBatteryOptimizations()}>
                去开启
              </button>
            )}
          </div>
        </div>
        <div className="settings-actions-row">
          <button
            type="button"
            className="settings-reset settings-btn-inline"
            disabled={busy || testing || !enabled}
            onClick={() => void handleTestReminder()}
          >
            {testing ? '预约中…' : '测试后台提醒（5 秒后）'}
          </button>
        </div>
      </>
    )}
    <h4>周计划事件提醒</h4>
    <div className="settings-list">
      {option('schedule', '事件提醒')}
      <div className="settings-timing-row">
        提醒时机
        <ElasticTabs
          className="settings-timing-tabs"
          size="sm"
          semantics="pressed"
          ariaLabel="事件提醒时机"
          value={options.scheduleTiming}
          items={timingItems}
          onChange={(nextTiming) => {
            if (!busy && enabled && options.schedule) {
              update({ scheduleTiming: nextTiming })
            }
          }}
        />
      </div>
      {option('details', '显示详细事件信息', options.schedule)}
    </div>
    <h4>番茄钟悬浮窗</h4>
    <div className="settings-list">
      <Switch
        label="番茄钟悬浮显示"
        disabled={!android}
        checked={android && overlayEnabled}
        change={() => void handleToggleOverlay()}
      />
      {android && (
        <div>
          悬浮窗权限（显示在其他应用上层）
          {perms?.overlay ? (
            <span className="settings-perm-ok">已允许</span>
          ) : (
            <button type="button" className="about-chip-btn" onClick={() => void openAndroidOverlaySettings()}>
              去开启
            </button>
          )}
        </div>
      )}
    </div>
    <p className="backup-note">
      可在所有应用上层自由拖动并展开控制番茄钟，自动贴合当前明暗主题；从多任务清理后台后自动关闭。
    </p>
    <h4>其他提醒</h4>
    <div className="settings-list">
      {option('course', '上课提醒')}
      {option('settlement', '日结提醒')}
      {option('review', '周日复盘提醒')}
      <div>
        提醒时间
        <span className="settings-time-wrap">
          <TimeWheelPicker
            value={options.reviewTime}
            minTime="00:00"
            maxTime="23:55"
            stepMin={5}
            disabled={busy || !enabled || !options.review}
            triggerClassName="settings-time-trigger"
            ariaLabel="周日复盘提醒时间"
            onChange={(nextTime) => {
              if (nextTime) update({ reviewTime: nextTime })
            }}
          />
        </span>
      </div>
    </div>
  </>
}
