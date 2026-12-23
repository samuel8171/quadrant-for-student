import { Capacitor, registerPlugin } from '@capacitor/core'

const TABLET_SMALLEST_WIDTH_DP = 600

const AndroidDevice = registerPlugin<{
  getSmallestWidth(): Promise<{ smallestWidthDp: number }>
  exportBackupJson?(options: { fileName: string; content: string }): Promise<{ ok: boolean; location?: string }>
  downloadUpdateApk?(options: { url: string; fileName: string }): Promise<{ ok: boolean; fileName?: string }>
  openExternalUrl?(options: { url: string }): Promise<{ ok: boolean }>
}>('QuadrantDevice')

export function isAndroidRuntime(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export async function isAndroidTablet(fallbackWidthDp: number): Promise<boolean> {
  if (!isAndroidRuntime()) return false
  try {
    const { smallestWidthDp } = await AndroidDevice.getSmallestWidth()
    if (Number.isFinite(smallestWidthDp) && smallestWidthDp > 0) {
      return smallestWidthDp >= TABLET_SMALLEST_WIDTH_DP
    }
  } catch {
    // The display size still lets the renderer start if the plugin is unavailable.
  }
  return fallbackWidthDp >= TABLET_SMALLEST_WIDTH_DP
}

export async function exportAndroidBackupJson(
  fileName: string,
  content: string
): Promise<{ ok: boolean; location?: string; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.exportBackupJson) {
    return { ok: false, error: '当前环境不支持原生导出' }
  }
  try {
    return await AndroidDevice.exportBackupJson({ fileName, content })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '原生导出失败' }
  }
}

export async function downloadAndroidUpdateApk(
  url: string,
  fileName: string
): Promise<{ ok: boolean; fileName?: string; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.downloadUpdateApk) {
    return { ok: false, error: '当前环境不支持原生下载' }
  }
  try {
    return await AndroidDevice.downloadUpdateApk({ url, fileName })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '启动下载失败' }
  }
}

export async function openAndroidExternalUrl(
  url: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isAndroidRuntime() || !AndroidDevice.openExternalUrl) {
    return { ok: false, error: '当前环境不支持原生打开链接' }
  }
  try {
    return await AndroidDevice.openExternalUrl({ url })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '打开链接失败' }
  }
}
