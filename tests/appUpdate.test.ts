import { describe, expect, it } from 'vitest'
import {
  STUDENT_RELEASES_URL,
  compareVersions,
  formatByteSize,
  isAllowedReleaseUrl,
  parseGitHubRelease,
  pickPlatformAsset
} from '../src/shared/appUpdate'

describe('appUpdate helpers', () => {
  it('compares semantic and release versions correctly', () => {
    expect(compareVersions('1.9.4', 'v1.9.4')).toBe(0)
    expect(compareVersions('1.9.4', '1.9.5')).toBe(-1)
    expect(compareVersions('1.9.4', '1.10.0')).toBe(-1)
    expect(compareVersions('1.9.02', '1.9.3')).toBe(-1)
    expect(compareVersions('1.9.5-rc.1', '1.9.5')).toBe(-1)
    expect(compareVersions('1.9.5', '1.9.5-rc.1')).toBe(1)
    expect(compareVersions('1.9.5-rc.2', '1.9.5-rc.1')).toBe(1)
  })

  it('validates allowed GitHub release URLs strictly', () => {
    expect(isAllowedReleaseUrl('https://github.com/samuel8171/quadrant-for-student/releases')).toBe(true)
    expect(isAllowedReleaseUrl('https://api.github.com/repos/samuel8171/quadrant-for-student/releases/latest')).toBe(true)
    expect(isAllowedReleaseUrl('https://release-assets.githubusercontent.com/app.exe')).toBe(true)
    expect(isAllowedReleaseUrl('https://objects.githubusercontent.com/app.apk')).toBe(true)
    expect(isAllowedReleaseUrl('http://github.com/samuel8171/quadrant-for-student/releases')).toBe(false)
    expect(isAllowedReleaseUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedReleaseUrl('file:///C:/Windows/cmd.exe')).toBe(false)
    expect(isAllowedReleaseUrl('https://github.com.evil.com/app.exe')).toBe(false)
  })

  it('parses GitHub release payloads and filters untrusted asset URLs', () => {
    const release = parseGitHubRelease({
      tag_name: 'v1.9.5',
      name: 'v1.9.5 学生离线版',
      body: '1. 新增 JSON 导入导出\n2. 修复弹窗死锁',
      published_at: '2026-12-22T10:00:00Z',
      html_url: 'https://github.com/samuel8171/quadrant-for-student/releases/tag/v1.9.5',
      assets: [
        {
          name: 'Quadrant-1.9.5-win-x64.exe',
          size: 103_410_010,
          browser_download_url: 'https://github.com/samuel8171/quadrant-for-student/releases/download/v1.9.5/Quadrant-1.9.5-win-x64.exe'
        },
        {
          name: 'Quadrant-1.9.5-android.apk',
          size: 8_084_802,
          browser_download_url: 'https://github.com/samuel8171/quadrant-for-student/releases/download/v1.9.5/Quadrant-1.9.5-android.apk'
        },
        {
          name: 'evil-win-x64.exe',
          size: 123,
          browser_download_url: 'https://evil.example/evil-win-x64.exe'
        }
      ]
    })

    expect(release).not.toBeNull()
    expect(release!.version).toBe('1.9.5')
    expect(release!.windowsAsset?.name).toBe('Quadrant-1.9.5-win-x64.exe')
    expect(release!.androidAsset?.name).toBe('Quadrant-1.9.5-android.apk')
    expect(pickPlatformAsset(release!, 'windows')?.name).toBe('Quadrant-1.9.5-win-x64.exe')
    expect(pickPlatformAsset(release!, 'android')?.name).toBe('Quadrant-1.9.5-android.apk')
    expect(pickPlatformAsset(release!, 'web')?.name).toBe('Quadrant-1.9.5-win-x64.exe')

    const fallbackUrl = parseGitHubRelease({
      tag_name: 'v1.9.6',
      html_url: 'https://evil.example/release'
    })
    expect(fallbackUrl?.releaseUrl).toBe(STUDENT_RELEASES_URL)
    expect(parseGitHubRelease({})).toBeNull()
  })

  it('formats byte sizes readably', () => {
    expect(formatByteSize(0)).toBe('0 B')
    expect(formatByteSize(512)).toBe('512 B')
    expect(formatByteSize(2048)).toBe('2.0 KB')
    expect(formatByteSize(5 * 1024 * 1024)).toBe('5.0 MB')
    expect(formatByteSize(1.5 * 1024 * 1024 * 1024)).toBe('1.50 GB')
  })
})
