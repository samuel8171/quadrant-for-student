import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/**
 * 读取 CSS 入口文件并按顺序递归内联相对 `@import` 局部文件，
 * 用于样式拆分后继续保持源码级正则/不变量测试等价有效。
 */
export function readCssBundle(relativeEntryPath: string): string {
  const seen = new Set<string>()

  const expand = (absPath: string): string => {
    const normalized = resolve(absPath)
    if (seen.has(normalized)) return ''
    seen.add(normalized)
    const dir = dirname(normalized)
    const content = readFileSync(normalized, 'utf8')
    return content.replace(/@import\s+['"](\.[^'"]+)['"]\s*;/g, (_match, rel: string) =>
      expand(resolve(dir, rel))
    )
  }

  return expand(resolve(process.cwd(), relativeEntryPath))
}
