export const STUDENT_REPO_URL = 'https://github.com/samuel8171/quadrant-for-student'
export const STUDENT_RELEASES_URL = 'https://github.com/samuel8171/quadrant-for-student/releases'
export const STUDENT_LATEST_RELEASE_API = 'https://api.github.com/repos/samuel8171/quadrant-for-student/releases/latest'

const ALLOWED_RELEASE_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com'
])

export interface UpdateAsset {
  name: string
  url: string
  size: number
  platform: 'windows' | 'android' | 'other'
}

export interface ReleaseInfo {
  version: string
  tagName: string
  name: string
  notes: string
  publishedAt: string | null
  releaseUrl: string
  windowsAsset: UpdateAsset | null
  androidAsset: UpdateAsset | null
}

export type UpdateCheckResult =
  | {
      ok: true
      currentVersion: string
      hasUpdate: boolean
      release: ReleaseInfo
    }
  | {
      ok: false
      error: string
    }

export interface UpdateDownloadProgress {
  status: 'downloading' | 'done' | 'canceled' | 'error'
  downloaded: number
  total: number
  percent: number | null
  filePath?: string
  error?: string
}

export interface UpdateDownloadResult {
  ok: boolean
  filePath?: string
  canceled?: boolean
  error?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isAllowedReleaseUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:' && ALLOWED_RELEASE_HOSTS.has(parsed.hostname.toLowerCase())
  } catch {
    return false
  }
}

function splitVersion(raw: string): { core: number[]; prerelease: string[] } {
  const cleaned = raw.trim().replace(/^v/i, '').split('+')[0] ?? ''
  const dashIndex = cleaned.indexOf('-')
  const corePart = dashIndex >= 0 ? cleaned.slice(0, dashIndex) : cleaned
  const prePart = dashIndex >= 0 ? cleaned.slice(dashIndex + 1) : ''
  const core = corePart
    .split('.')
    .filter((segment) => segment.length > 0)
    .map((segment) => {
      const parsed = parseInt(segment, 10)
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
    })
  const prerelease = prePart
    .split('.')
    .filter((token) => token.length > 0)
  return { core, prerelease }
}

export function compareVersions(a: string, b: string): number {
  const left = splitVersion(a)
  const right = splitVersion(b)
  const maxCore = Math.max(left.core.length, right.core.length)
  for (let i = 0; i < maxCore; i += 1) {
    const lv = left.core[i] ?? 0
    const rv = right.core[i] ?? 0
    if (lv < rv) return -1
    if (lv > rv) return 1
  }

  const leftHasPre = left.prerelease.length > 0
  const rightHasPre = right.prerelease.length > 0
  if (!leftHasPre && !rightHasPre) return 0
  if (!leftHasPre) return 1
  if (!rightHasPre) return -1

  const maxPre = Math.max(left.prerelease.length, right.prerelease.length)
  for (let i = 0; i < maxPre; i += 1) {
    const lt = left.prerelease[i]
    const rt = right.prerelease[i]
    if (lt === undefined) return -1
    if (rt === undefined) return 1
    const lNum = /^\d+$/.test(lt)
    const rNum = /^\d+$/.test(rt)
    if (lNum && rNum) {
      const ln = parseInt(lt, 10)
      const rn = parseInt(rt, 10)
      if (ln < rn) return -1
      if (ln > rn) return 1
      continue
    }
    if (lt < rt) return -1
    if (lt > rt) return 1
  }
  return 0
}

function classifyAsset(name: string): UpdateAsset['platform'] {
  const lower = name.toLowerCase()
  if (lower.endsWith('.exe')) return 'windows'
  if (lower.endsWith('.apk')) return 'android'
  return 'other'
}

export function parseGitHubRelease(payload: unknown): ReleaseInfo | null {
  if (!isRecord(payload)) return null
  if (typeof payload.tag_name !== 'string' || !payload.tag_name.trim()) return null

  const tagName = payload.tag_name.trim()
  const version = tagName.replace(/^v/i, '').trim()
  if (!version) return null

  const releaseUrl =
    typeof payload.html_url === 'string' && isAllowedReleaseUrl(payload.html_url)
      ? payload.html_url
      : STUDENT_RELEASES_URL

  const name = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : tagName
  const notes = typeof payload.body === 'string' ? payload.body.trim() : ''
  const publishedAt =
    typeof payload.published_at === 'string' && payload.published_at.trim()
      ? payload.published_at.trim()
      : null

  const windowsCandidates: UpdateAsset[] = []
  const androidCandidates: UpdateAsset[] = []

  if (Array.isArray(payload.assets)) {
    for (const rawAsset of payload.assets) {
      if (!isRecord(rawAsset)) continue
      if (typeof rawAsset.name !== 'string' || typeof rawAsset.browser_download_url !== 'string') continue
      if (!isAllowedReleaseUrl(rawAsset.browser_download_url)) continue
      const assetName = rawAsset.name.trim()
      if (!assetName) continue
      const size = typeof rawAsset.size === 'number' && Number.isFinite(rawAsset.size) && rawAsset.size >= 0 ? rawAsset.size : 0
      const platform = classifyAsset(assetName)
      const asset: UpdateAsset = {
        name: assetName,
        url: rawAsset.browser_download_url,
        size,
        platform
      }
      if (platform === 'windows') windowsCandidates.push(asset)
      else if (platform === 'android') androidCandidates.push(asset)
    }
  }

  const windowsAsset =
    windowsCandidates.find((item) => /win|x64/i.test(item.name)) ??
    windowsCandidates[0] ??
    null
  const androidAsset =
    androidCandidates.find((item) => /android/i.test(item.name)) ??
    androidCandidates[0] ??
    null

  return {
    version,
    tagName,
    name,
    notes,
    publishedAt,
    releaseUrl,
    windowsAsset,
    androidAsset
  }
}

export function pickPlatformAsset(
  release: ReleaseInfo,
  platform: 'windows' | 'android' | 'web'
): UpdateAsset | null {
  if (platform === 'windows') return release.windowsAsset
  if (platform === 'android') return release.androidAsset
  return release.windowsAsset ?? release.androidAsset
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb.toFixed(1)} MB`
  const gb = mb / 1024
  return `${gb.toFixed(2)} GB`
}
