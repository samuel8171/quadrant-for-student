import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  UNTRUSTED_IPC_ERROR,
  createIpcGuard,
  isTrustedIpcEvent,
  isTrustedRendererUrl,
  type IpcEventLike,
  type IpcRegistrar
} from '../src/main/ipcSecurity'

const WIN_ENTRY = 'D:\\Samuel\\Vibe Coding\\out\\renderer\\index.html'
const WIN_ENTRY_URL = 'file:///D:/Samuel/Vibe%20Coding/out/renderer/index.html'
const WIN_ENTRY_LOWER_DRIVE_URL = 'file:///d:/samuel/vibe%20coding/out/renderer/index.html'

function makeMockIpc() {
  const handles = new Map<string, (event: IpcEventLike, ...args: any[]) => unknown>()
  const listeners = new Map<string, (event: IpcEventLike, ...args: any[]) => void>()
  const registrar: IpcRegistrar = {
    handle: (channel, listener) => {
      handles.set(channel, listener)
    },
    on: (channel, listener) => {
      listeners.set(channel, listener)
    }
  }
  return { handles, listeners, registrar }
}

describe('ipcSecurity', () => {
  describe('isTrustedRendererUrl', () => {
    it('accepts exact production file:// entry path including Windows casing and spaces', () => {
      expect(
        isTrustedRendererUrl(WIN_ENTRY_URL, { rendererEntryPath: WIN_ENTRY, platform: 'win32' })
      ).toBe(true)
      expect(
        isTrustedRendererUrl(WIN_ENTRY_LOWER_DRIVE_URL, {
          rendererEntryPath: WIN_ENTRY,
          platform: 'win32'
        })
      ).toBe(true)
    })

    it('rejects other file:// paths, non-file protocols, malformed or missing URLs', () => {
      expect(
        isTrustedRendererUrl('file:///D:/Samuel/Vibe%20Coding/out/renderer/other.html', {
          rendererEntryPath: WIN_ENTRY,
          platform: 'win32'
        })
      ).toBe(false)
      expect(
        isTrustedRendererUrl('https://evil.example/index.html', {
          rendererEntryPath: WIN_ENTRY,
          platform: 'win32'
        })
      ).toBe(false)
      expect(
        isTrustedRendererUrl('javascript:alert(1)', {
          rendererEntryPath: WIN_ENTRY,
          platform: 'win32'
        })
      ).toBe(false)
      expect(isTrustedRendererUrl('', { rendererEntryPath: WIN_ENTRY, platform: 'win32' })).toBe(false)
      expect(isTrustedRendererUrl(undefined, { rendererEntryPath: WIN_ENTRY, platform: 'win32' })).toBe(false)
      expect(isTrustedRendererUrl('not a url', { rendererEntryPath: WIN_ENTRY, platform: 'win32' })).toBe(false)
      expect(isTrustedRendererUrl(WIN_ENTRY_URL, { platform: 'win32' })).toBe(false)
    })

    it('enforces exact origin match when rendererUrl is configured in dev mode', () => {
      const opts = { rendererUrl: 'http://localhost:5173' }
      expect(isTrustedRendererUrl('http://localhost:5173/index.html', opts)).toBe(true)
      expect(isTrustedRendererUrl('http://localhost:5173/', opts)).toBe(true)
      expect(isTrustedRendererUrl('http://localhost:5174/index.html', opts)).toBe(false)
      expect(isTrustedRendererUrl('https://localhost:5173/index.html', opts)).toBe(false)
      expect(isTrustedRendererUrl('http://evil.localhost:5173/index.html', opts)).toBe(false)
      expect(isTrustedRendererUrl(WIN_ENTRY_URL, opts)).toBe(false)
    })
  })

  describe('isTrustedIpcEvent', () => {
    const opts = { rendererEntryPath: WIN_ENTRY, platform: 'win32' as const }

    it('allows top-level mainFrame with trusted URL', () => {
      const mainFrame = { parent: null, url: WIN_ENTRY_URL }
      expect(isTrustedIpcEvent({ senderFrame: mainFrame, sender: { mainFrame } }, opts)).toBe(true)
    })

    it('rejects subframes, missing senderFrame, and mismatched mainFrame', () => {
      const subframe = { parent: { parent: null }, url: WIN_ENTRY_URL }
      expect(isTrustedIpcEvent({ senderFrame: subframe, sender: { mainFrame: {} } }, opts)).toBe(false)
      expect(isTrustedIpcEvent({ senderFrame: null, sender: { mainFrame: {} } }, opts)).toBe(false)
      expect(isTrustedIpcEvent(undefined, opts)).toBe(false)

      const fakeTop = { parent: null, url: WIN_ENTRY_URL }
      const realMain = { parent: null, url: WIN_ENTRY_URL }
      expect(isTrustedIpcEvent({ senderFrame: fakeTop, sender: { mainFrame: realMain } }, opts)).toBe(false)
    })
  })

  describe('createIpcGuard', () => {
    const opts = { rendererEntryPath: WIN_ENTRY, platform: 'win32' as const }
    const trustedMain = { parent: null, url: WIN_ENTRY_URL }
    const trustedEvent: IpcEventLike = { senderFrame: trustedMain, sender: { mainFrame: trustedMain } }
    const untrustedEvent: IpcEventLike = {
      senderFrame: { parent: trustedMain, url: 'https://evil.example' },
      sender: { mainFrame: trustedMain }
    }

    it('guards handleResult and returns standard rejection object', async () => {
      const { handles, registrar } = makeMockIpc()
      const guard = createIpcGuard(registrar, opts)
      const handler = vi.fn(async (_event: IpcEventLike, name: string) => ({ ok: true, name }))
      guard.handleResult('review:open', handler)

      const listener = handles.get('review:open')!
      expect(listener(untrustedEvent, 'a.docx')).toEqual({
        ok: false,
        error: UNTRUSTED_IPC_ERROR
      })
      expect(handler).not.toHaveBeenCalled()

      await expect(listener(trustedEvent, 'a.docx')).resolves.toEqual({ ok: true, name: 'a.docx' })
      expect(handler).toHaveBeenCalledTimes(1)
    })

    it('guards handleStrict and throws on untrusted sender', async () => {
      const { handles, registrar } = makeMockIpc()
      const guard = createIpcGuard(registrar, opts)
      const handler = vi.fn(() => 'secret-data')
      guard.handleStrict('data:load', handler)

      const listener = handles.get('data:load')!
      expect(() => listener(untrustedEvent)).toThrow(UNTRUSTED_IPC_ERROR)
      expect(handler).not.toHaveBeenCalled()
      expect(listener(trustedEvent)).toBe('secret-data')
    })

    it('guards handleOrDefault and returns fallback on untrusted sender', () => {
      const { handles, registrar } = makeMockIpc()
      const guard = createIpcGuard(registrar, opts)
      const handler = vi.fn(() => true)
      guard.handleOrDefault('window:is-maximized', false, handler)

      const listener = handles.get('window:is-maximized')!
      expect(listener(untrustedEvent)).toBe(false)
      expect(handler).not.toHaveBeenCalled()
      expect(listener(trustedEvent)).toBe(true)
    })

    it('guards onTrusted and ignores untrusted sender', () => {
      const { listeners, registrar } = makeMockIpc()
      const guard = createIpcGuard(registrar, opts)
      const handler = vi.fn()
      guard.onTrusted('window:control', handler)

      const listener = listeners.get('window:control')!
      listener(untrustedEvent, 'close')
      expect(handler).not.toHaveBeenCalled()

      listener(trustedEvent, 'close')
      expect(handler).toHaveBeenCalledTimes(1)
    })
  })

  it('registers all IPC channels in src/main/index.ts through createIpcGuard', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/main/index.ts'), 'utf8')
    expect(source).toContain('createIpcGuard(ipcMain')
    expect(source).not.toMatch(/\bipcMain\.handle\s*\(/)
    expect(source).not.toMatch(/\bipcMain\.on\s*\(/)
  })
})
