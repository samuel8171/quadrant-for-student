import { promises as fs } from 'node:fs'
import path from 'node:path'

export type ReviewPathResult =
  | { ok: true; resolvedPath: string }
  | { ok: false; error: string }

function normalizeForPlatform(filePath: string, platform: NodeJS.Platform): string {
  return platform === 'win32' ? filePath.toLowerCase() : filePath
}

function isDirectChildFile(
  baseDir: string,
  targetPath: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  const rel = path.relative(baseDir, targetPath)
  if (!rel || rel === '.' || rel === '..') return false
  if (rel.startsWith('..') || path.isAbsolute(rel)) return false
  if (rel.includes('/') || rel.includes('\\')) return false
  return normalizeForPlatform(path.dirname(targetPath), platform) === normalizeForPlatform(baseDir, platform)
}

/**
 * 校验待打开的复盘文件路径是否严格位于 `baseDir` 直系子级且为真实的 `.docx` 普通文件。
 * 通过 `fs.realpath` 二次校验防止符号链接或目录联接逃逸出复盘目录。
 */
export async function resolveSafeReviewPath(
  filePath: unknown,
  baseDir: string
): Promise<ReviewPathResult> {
  if (typeof filePath !== 'string' || !filePath.trim() || filePath.includes('\0')) {
    return { ok: false, error: '无效的复盘文件路径' }
  }
  if (!filePath.toLowerCase().endsWith('.docx')) {
    return { ok: false, error: '仅允许打开 .docx 复盘文件' }
  }

  const resolvedBase = path.resolve(baseDir)
  const resolvedTarget = path.resolve(filePath)
  if (!isDirectChildFile(resolvedBase, resolvedTarget)) {
    return { ok: false, error: '不允许打开复盘目录之外的文件' }
  }

  let realBase: string
  let realTarget: string
  try {
    realBase = await fs.realpath(resolvedBase)
    realTarget = await fs.realpath(resolvedTarget)
  } catch {
    return { ok: false, error: '文件不存在或已被移动' }
  }

  if (!isDirectChildFile(realBase, realTarget) || !realTarget.toLowerCase().endsWith('.docx')) {
    return { ok: false, error: '不允许打开复盘目录之外的文件' }
  }

  let stat
  try {
    stat = await fs.stat(realTarget)
  } catch {
    return { ok: false, error: '文件不存在或已被移动' }
  }
  if (!stat.isFile()) {
    return { ok: false, error: '无效的复盘文件路径' }
  }

  return { ok: true, resolvedPath: realTarget }
}
