import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AppData, QuadrantApi, UpdateDownloadProgress } from '../shared/types'
import type { WindowControlsApi } from '../shared/windowControls'

const api: QuadrantApi = {
  loadSnapshot: () => ipcRenderer.invoke('data:snapshot'),
  loadData: (): Promise<AppData> => ipcRenderer.invoke('data:load'),
  saveData: (data: AppData): Promise<void> => ipcRenderer.invoke('data:save', data),
  saveReview: (payload) => ipcRenderer.invoke('review:save', payload),
  listReviews: () => ipcRenderer.invoke('review:list'),
  openReview: (filePath) => ipcRenderer.invoke('review:open', filePath),
  exportBackupJson: (fileName, content) => ipcRenderer.invoke('backup:export', fileName, content),
  importBackupJson: () => ipcRenderer.invoke('backup:import'),
  openExternalUrl: (url) => ipcRenderer.invoke('shell:open-external', url),
  checkAppUpdate: () => ipcRenderer.invoke('update:check'),
  downloadAppUpdate: (url, fileName) => ipcRenderer.invoke('update:download', url, fileName),
  cancelAppUpdateDownload: () => ipcRenderer.invoke('update:cancel'),
  onAppUpdateProgress: (listener) => {
    const handler = (_event: IpcRendererEvent, progress: UpdateDownloadProgress): void => listener(progress)
    ipcRenderer.on('update:progress', handler)
    return () => ipcRenderer.removeListener('update:progress', handler)
  },
  openDownloadedUpdate: (filePath) => ipcRenderer.invoke('update:open', filePath),
  showDownloadedUpdateInFolder: (filePath) => ipcRenderer.invoke('update:show-in-folder', filePath)
}

/**
 * 照片实体接口。**故意与 `QuadrantApi` 分开**：
 * 前者是"业务数据"（会被整份 JSON 进 localStorage / upsert 到云端），
 * 照片是二进制实体，两条通道的生命周期与失败语义完全不同，
 * 混在一个接口里以后很容易被误当成可序列化数据。
 */
const photos = {
  savePhoto: (id: string, dataUrl: string): Promise<void> => ipcRenderer.invoke('photo:save', id, dataUrl),
  loadPhoto: (id: string): Promise<string | null> => ipcRenderer.invoke('photo:load', id),
  deletePhoto: (id: string): Promise<void> => ipcRenderer.invoke('photo:delete', id)
}

contextBridge.exposeInMainWorld('quadrantApi', api)
contextBridge.exposeInMainWorld('quadrantPhotos', photos)

if (process.platform === 'win32') {
  const windowControls: WindowControlsApi = {
    run: (control) => ipcRenderer.send('window:control', control),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    onMaximizedChange: (listener) => {
      const onState = (_event: IpcRendererEvent, maximized: boolean): void => listener(maximized)
      ipcRenderer.on('window:maximized', onState)
      return () => ipcRenderer.removeListener('window:maximized', onState)
    },
    setTheme: (mode, background) => ipcRenderer.send('window:theme', mode, background),
    setIcon: (style) => ipcRenderer.send('window:icon', style)
  }
  contextBridge.exposeInMainWorld('quadrantWindow', windowControls)
}
