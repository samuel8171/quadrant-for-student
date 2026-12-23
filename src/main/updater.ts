import { app, dialog, net, shell, type BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  STUDENT_LATEST_RELEASE_API,
  compareVersions,
  isAllowedReleaseUrl,
  parseGitHubRelease,
  type UpdateCheckResult,
  type UpdateDownloadProgress,
  type UpdateDownloadResult
} from '../shared/appUpdate'

const MAX_BACKUP_BYTES = 20 * 1024 * 1024
const CHECK_TIMEOUT_MS = 15_000
const PROGRESS_THROTTLE_MS = 80

let activeDownload: { controller: AbortController; tempPath: string } | null = null
const downloadedFiles = new Set<string>()

export async function exportBackupJsonFile(
  win: BrowserWindow | null,
  fileName: string,
  content: string
): Promise<{ ok: boolean; filePath?: string; canceled?: boolean; error?: string }> {
  if (typeof content !== 'string') return { ok: false, error: '备份内容无效' }
  const safeName = path.basename(fileName || 'quadrant-backup.json')
  const options = {
    title: '导出本地数据备份',
    defaultPath: path.join(app.getPath('documents'), safeName),
    filters: [{ name: 'JSON 备份文件', extensions: ['json'] }]
  }
  const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return { ok: false, canceled: true }

  const target = result.filePath
  const tmpPath = `${target}.tmp`
  try {
    await fs.writeFile(tmpPath, content, 'utf-8')
    try {
      await fs.rename(tmpPath, target)
    } catch {
      await fs.unlink(tmpPath).catch(() => {})
      await fs.writeFile(target, content, 'utf-8')
    }
    return { ok: true, filePath: target }
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => {})
    return { ok: false, error: error instanceof Error ? error.message : '写入备份文件失败' }
  }
}

export async function importBackupJsonFile(
  win: BrowserWindow | null
): Promise<{ ok: boolean; fileName?: string; content?: string; canceled?: boolean; error?: string }> {
  const options = {
    title: '选择象限 JSON 备份文件',
    properties: ['openFile' as const],
    filters: [{ name: 'JSON 备份文件', extensions: ['json'] }]
  }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return { ok: false, canceled: true }

  const chosen = result.filePaths[0]
  try {
    const stat = await fs.stat(chosen)
    if (stat.size > MAX_BACKUP_BYTES) {
      return { ok: false, error: '备份文件超过 20 MB，已拒绝导入。' }
    }
    const content = await fs.readFile(chosen, 'utf-8')
    return { ok: true, fileName: path.basename(chosen), content }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '读取备份文件失败' }
  }
}

export async function openAllowedExternalUrl(url: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof url !== 'string' || !isAllowedReleaseUrl(url)) {
    return { ok: false, error: '不允许打开该链接' }
  }
  try {
    await shell.openExternal(url)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '无法打开外部链接' }
  }
}

export async function checkStudentReleaseUpdate(currentVersion: string): Promise<UpdateCheckResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS)
  try {
    const res = await net.fetch(STUDENT_LATEST_RELEASE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Quadrant-App/${currentVersion}`
      },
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
      currentVersion,
      hasUpdate: compareVersions(currentVersion, release.version) < 0,
      release
    }
  } catch {
    return { ok: false, error: '无法连接 GitHub，请检查网络或代理后重试，也可手动打开发布页。' }
  } finally {
    clearTimeout(timer)
  }
}

export async function downloadReleaseAsset(
  win: BrowserWindow | null,
  url: string,
  fileName: string,
  onProgress: (progress: UpdateDownloadProgress) => void
): Promise<UpdateDownloadResult> {
  if (typeof url !== 'string' || !isAllowedReleaseUrl(url)) {
    return { ok: false, error: '不允许从该地址下载更新' }
  }
  if (activeDownload !== null) {
    return { ok: false, error: '已有下载任务正在进行' }
  }

  const safeName = path.basename(fileName || 'Quadrant-update.exe')
  const options = {
    title: '保存更新安装包',
    defaultPath: path.join(app.getPath('downloads'), safeName)
  }
  const choice = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
  if (choice.canceled || !choice.filePath) {
    return { ok: false, canceled: true }
  }

  const filePath = choice.filePath
  const tempPath = `${filePath}.download`
  const controller = new AbortController()
  activeDownload = { controller, tempPath }

  let handle: fs.FileHandle | null = null
  let downloaded = 0
  let total = 0
  let lastReportAt = 0

  try {
    const res = await net.fetch(url, {
      redirect: 'follow',
      headers: {
        'User-Agent': `Quadrant-App/${app.getVersion()}`
      },
      signal: controller.signal
    })
    if (!res.ok || !res.body) {
      const errorMsg = `下载失败（HTTP ${res.status}）`
      onProgress({ status: 'error', downloaded: 0, total: 0, percent: null, error: errorMsg })
      return { ok: false, error: errorMsg }
    }

    const contentLength = Number(res.headers.get('content-length') ?? 0)
    total = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0
    onProgress({ status: 'downloading', downloaded: 0, total, percent: total > 0 ? 0 : null })

    handle = await fs.open(tempPath, 'w')
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.byteLength === 0) continue
      await handle.write(value)
      downloaded += value.byteLength
      const now = Date.now()
      if (now - lastReportAt >= PROGRESS_THROTTLE_MS) {
        lastReportAt = now
        onProgress({
          status: 'downloading',
          downloaded,
          total,
          percent: total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null
        })
      }
    }

    await handle.close()
    handle = null
    await fs.rename(tempPath, filePath)
    downloadedFiles.add(filePath)
    onProgress({
      status: 'done',
      downloaded,
      total: total || downloaded,
      percent: 100,
      filePath
    })
    return { ok: true, filePath }
  } catch (error) {
    if (handle) {
      await handle.close().catch(() => {})
      handle = null
    }
    await fs.unlink(tempPath).catch(() => {})
    if (controller.signal.aborted) {
      onProgress({ status: 'canceled', downloaded, total, percent: null })
      return { ok: false, canceled: true }
    }
    const message = error instanceof Error ? error.message : '下载更新失败，请检查网络或代理后重试。'
    onProgress({ status: 'error', downloaded, total, percent: null, error: message })
    return { ok: false, error: message }
  } finally {
    if (handle) await handle.close().catch(() => {})
    activeDownload = null
  }
}

export function cancelReleaseDownload(): void {
  if (activeDownload) activeDownload.controller.abort()
}

export async function openUpdateFile(filePath: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof filePath !== 'string' || !downloadedFiles.has(filePath)) {
    return { ok: false, error: '无效的安装包路径' }
  }
  try {
    await fs.access(filePath)
  } catch {
    return { ok: false, error: '安装包不存在或已被移动' }
  }
  const err = await shell.openPath(filePath)
  return err ? { ok: false, error: err } : { ok: true }
}

export async function showUpdateFileInFolder(filePath: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof filePath !== 'string' || !downloadedFiles.has(filePath)) {
    return { ok: false, error: '无效的安装包路径' }
  }
  try {
    await fs.access(filePath)
  } catch {
    return { ok: false, error: '安装包不存在或已被移动' }
  }
  shell.showItemInFolder(filePath)
  return { ok: true }
}
