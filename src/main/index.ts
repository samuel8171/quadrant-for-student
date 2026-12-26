import { app, BrowserWindow, ipcMain, Menu, nativeImage, nativeTheme, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { AppData, ReviewExport } from '../shared/types'
import { flushPendingWrites, loadData, loadSnapshot, saveData } from './dataStore'
import { createIpcGuard, isTrustedIpcEvent, type TrustedSenderOptions } from './ipcSecurity'
import { listReviews, openReview, saveReview } from './review'
import { deletePhoto, loadPhoto, savePhoto } from './photoStore'
import {
  cancelReleaseDownload,
  checkStudentReleaseUpdate,
  downloadReleaseAsset,
  exportBackupJsonFile,
  importBackupJsonFile,
  openAllowedExternalUrl,
  openUpdateFile,
  showUpdateFileInFolder
} from './updater'

/** 退出前等待最后一批写入的上限；超过则直接退出，不能卡住用户关窗口。 */
const QUIT_FLUSH_TIMEOUT_MS = 3000
const customTitleBar = process.platform === 'win32'

const ipcSenderOptions: TrustedSenderOptions = {
  rendererEntryPath: path.join(__dirname, '../renderer/index.html'),
  rendererUrl: process.env['ELECTRON_RENDERER_URL']
}

function windowForControls(event: IpcMainEvent | IpcMainInvokeEvent): BrowserWindow | null {
  if (!isTrustedIpcEvent(event, ipcSenderOptions)) return null
  return BrowserWindow.fromWebContents(event.sender)
}

function resolveWindowIcon(style: 'modern' | 'classic' = 'modern'): string | undefined {
  const candidates = style === 'classic'
    ? [
        path.join(__dirname, '../renderer/icons/icon-classic-512.png'),
        path.join(__dirname, '../../src/renderer/public/icons/icon-classic-512.png')
      ]
    : [
        path.join(__dirname, '../renderer/icons/icon-512.png'),
        path.join(__dirname, '../../build/icon.png')
      ]
  return candidates.find((p) => fs.existsSync(p))
}

function createWindow(): void {
  const windowIcon = resolveWindowIcon()
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    title: '象限',
    ...(windowIcon ? { icon: windowIcon } : {}),
    frame: !customTitleBar,
    backgroundColor: '#0F1115',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (customTitleBar) {
    const reportWindowState = (): void => {
      win.webContents.send('window:maximized', win.isMaximized())
    }
    win.on('maximize', reportWindowState)
    win.on('unmaximize', reportWindowState)
    win.on('restore', reportWindowState)
  }

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  const ipc = createIpcGuard(ipcMain, ipcSenderOptions)
  if (customTitleBar) {
    ipc.handleOrDefault('window:is-maximized', false, (event) => windowForControls(event)?.isMaximized() ?? false)
    ipc.onTrusted('window:control', (event, control: unknown) => {
      const window = windowForControls(event)
      if (!window) return

      switch (control) {
        case 'minimize':
          window.minimize()
          break
        case 'toggle-maximize':
          if (window.isMaximized()) window.unmaximize()
          else window.maximize()
          break
        case 'close':
          window.close()
          break
      }
    })
    ipc.onTrusted('window:theme', (event, mode: unknown, background: unknown) => {
      const window = windowForControls(event)
      if (!window || (mode !== 'system' && mode !== 'light' && mode !== 'dark')) return
      nativeTheme.themeSource = mode
      if (typeof background === 'string' && /^#[0-9a-f]{6}$/i.test(background)) window.setBackgroundColor(background)
    })
    ipc.onTrusted('window:icon', (event, style: unknown) => {
      const window = windowForControls(event)
      if (!window || (style !== 'modern' && style !== 'classic')) return
      const iconPath = resolveWindowIcon(style)
      if (iconPath) window.setIcon(nativeImage.createFromPath(iconPath))
    })
  }
  ipc.handleStrict('data:snapshot', () => loadSnapshot())
  ipc.handleStrict('data:load', () => loadData())
  ipc.handleStrict('data:save', (_event, data: AppData) => saveData(data))
  ipc.handleStrict('review:save', (_event, payload: ReviewExport) => saveReview(payload))
  ipc.handleStrict('review:list', () => listReviews())
  ipc.handleResult('review:open', (_event, filePath: string) => openReview(filePath))
  ipc.handleStrict('photo:save', (_event, id: string, dataUrl: string) => savePhoto(id, dataUrl))
  ipc.handleStrict('photo:load', (_event, id: string) => loadPhoto(id))
  ipc.handleStrict('photo:delete', (_event, id: string) => deletePhoto(id))
  ipc.handleResult('backup:export', (event, fileName: string, content: string) =>
    exportBackupJsonFile(windowForControls(event), fileName, content)
  )
  ipc.handleResult('backup:import', (event) =>
    importBackupJsonFile(windowForControls(event))
  )
  ipc.handleResult('shell:open-external', (_event, url: string) =>
    openAllowedExternalUrl(url)
  )
  ipc.handleResult('update:check', () =>
    checkStudentReleaseUpdate(app.getVersion())
  )
  ipc.handleResult('update:download', (event, url: string, fileName: string) =>
    downloadReleaseAsset(windowForControls(event), url, fileName, (progress) => {
      if (!event.sender.isDestroyed()) event.sender.send('update:progress', progress)
    })
  )
  ipc.handleOrDefault('update:cancel', undefined, () => {
    cancelReleaseDownload()
  })
  ipc.handleResult('update:open', (_event, filePath: string) =>
    openUpdateFile(filePath)
  )
  ipc.handleResult('update:show-in-folder', (_event, filePath: string) =>
    showUpdateFileInFolder(filePath)
  )
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

let quitting = false
app.on('before-quit', (event) => {
  if (quitting) return
  // 窗口销毁时渲染进程可能刚发出最后一次 `data:save`，这里等它落盘再退。
  // 只拦一次，超时放行，避免写入异常时关不掉窗口。
  event.preventDefault()
  quitting = true
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, QUIT_FLUSH_TIMEOUT_MS))
  void Promise.race([flushPendingWrites(), timeout]).finally(() => app.quit())
})
