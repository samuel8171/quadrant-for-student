import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const UNTRUSTED_IPC_ERROR = '拒绝跨框架调用'

export interface SenderFrameLike {
  parent: unknown | null
  url?: string
}

export interface IpcEventLike {
  senderFrame?: SenderFrameLike | null
  sender?: { mainFrame?: unknown }
}

export interface TrustedSenderOptions {
  rendererEntryPath?: string
  rendererUrl?: string
  platform?: NodeJS.Platform
}

export interface IpcRegistrar<
  TInvokeEvent extends IpcEventLike = IpcEventLike,
  TEvent extends IpcEventLike = IpcEventLike
> {
  handle(channel: string, listener: (event: TInvokeEvent, ...args: any[]) => unknown): unknown
  on(channel: string, listener: (event: TEvent, ...args: any[]) => void): unknown
}

function normalizeForPlatform(filePath: string, platform: NodeJS.Platform): string {
  const pathImpl = platform === 'win32' ? path.win32 : path.posix
  const resolved = pathImpl.resolve(filePath)
  return platform === 'win32' ? resolved.toLowerCase() : resolved
}

function fileUrlToPlatformPath(parsed: URL, platform: NodeJS.Platform): string {
  if (platform === 'win32') {
    if (/%(?:2f|5c|00)/i.test(parsed.pathname)) {
      throw new Error('invalid file url path')
    }
    const decoded = decodeURIComponent(parsed.pathname)
    if (decoded.includes('\0')) {
      throw new Error('invalid file url path')
    }
    if (parsed.hostname) return `//${parsed.hostname}${decoded}`
    return decoded.replace(/^\/([a-zA-Z]:\/)/, '$1')
  }
  return fileURLToPath(parsed)
}

/**
 * 校验 IPC 调用来源帧的 URL 是否属于受信任的渲染入口：
 * - 开发态（提供 `rendererUrl`）：仅允许与开发服务器同源的 http/https 页面；
 * - 生产态：仅允许精确匹配本地 `rendererEntryPath` 的 `file://` 页面。
 */
export function isTrustedRendererUrl(
  frameUrl: string | undefined,
  options?: TrustedSenderOptions
): boolean {
  if (typeof frameUrl !== 'string' || !frameUrl) return false

  let parsed: URL
  try {
    parsed = new URL(frameUrl)
  } catch {
    return false
  }

  if (options?.rendererUrl) {
    let allowed: URL
    try {
      allowed = new URL(options.rendererUrl)
    } catch {
      return false
    }
    if (allowed.protocol !== 'http:' && allowed.protocol !== 'https:') return false
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    return parsed.origin === allowed.origin
  }

  if (parsed.protocol !== 'file:') return false
  if (!options?.rendererEntryPath) return false

  const platform = options.platform ?? process.platform
  let actualPath: string
  try {
    actualPath = fileUrlToPlatformPath(parsed, platform)
  } catch {
    return false
  }

  return normalizeForPlatform(actualPath, platform) === normalizeForPlatform(options.rendererEntryPath, platform)
}

/**
 * 校验 IPC 事件是否来自受信任的顶层主框架（排除 iframe、已销毁帧与非受信任 URL）。
 */
export function isTrustedIpcEvent(
  event: IpcEventLike | null | undefined,
  options?: TrustedSenderOptions
): boolean {
  const frame = event?.senderFrame
  if (frame == null || frame.parent !== null) return false
  if (event?.sender && event.sender.mainFrame !== undefined && frame !== event.sender.mainFrame) {
    return false
  }
  return isTrustedRendererUrl(frame.url, options)
}

/**
 * 创建统一的主进程 IPC 安全注册器，强制所有通道在进入处理器前通过调用源校验。
 */
export function createIpcGuard<
  TInvokeEvent extends IpcEventLike = IpcEventLike,
  TEvent extends IpcEventLike = IpcEventLike
>(ipcMain: IpcRegistrar<TInvokeEvent, TEvent>, options?: TrustedSenderOptions) {
  const isTrusted = (event: IpcEventLike | null | undefined): boolean =>
    isTrustedIpcEvent(event, options)

  return {
    isTrusted,

    handleResult<TArgs extends unknown[], TResult extends { ok: boolean; error?: string }>(
      channel: string,
      handler: (event: TInvokeEvent, ...args: TArgs) => TResult | Promise<TResult>
    ): void {
      ipcMain.handle(channel, (event: TInvokeEvent, ...args: TArgs) => {
        if (!isTrusted(event)) {
          return { ok: false, error: UNTRUSTED_IPC_ERROR }
        }
        return handler(event, ...args)
      })
    },

    handleStrict<TArgs extends unknown[], TResult>(
      channel: string,
      handler: (event: TInvokeEvent, ...args: TArgs) => TResult | Promise<TResult>
    ): void {
      ipcMain.handle(channel, (event: TInvokeEvent, ...args: TArgs) => {
        if (!isTrusted(event)) {
          throw new Error(UNTRUSTED_IPC_ERROR)
        }
        return handler(event, ...args)
      })
    },

    handleOrDefault<TArgs extends unknown[], TResult>(
      channel: string,
      fallback: TResult,
      handler: (event: TInvokeEvent, ...args: TArgs) => TResult | Promise<TResult>
    ): void {
      ipcMain.handle(channel, (event: TInvokeEvent, ...args: TArgs) => {
        if (!isTrusted(event)) {
          return fallback
        }
        return handler(event, ...args)
      })
    },

    onTrusted<TArgs extends unknown[]>(
      channel: string,
      handler: (event: TEvent, ...args: TArgs) => void
    ): void {
      ipcMain.on(channel, (event: TEvent, ...args: TArgs) => {
        if (!isTrusted(event)) return
        handler(event, ...args)
      })
    }
  }
}
