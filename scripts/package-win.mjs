#!/usr/bin/env node
/**
 * Windows portable 打包包装脚本。
 *
 * - 无证书环境变量时：保持 `signAndEditExecutable: false` 安全打包（避免本地缺少
 *   winCodeSign / 符号链接权限导致构建失败）。
 * - 检测到签名凭据（CSC_LINK + CSC_KEY_PASSWORD 或 WIN_SIGN_ENABLED=1）或显式指定
 *   WIN_EDIT_EXECUTABLE=1 时：自动传入 `--config.win.signAndEditExecutable=true`。
 * - 打包完成后输出 `dist/象限-${version}.exe.sha256` 校验文件。
 *
 * 用法：
 *   node scripts/package-win.mjs
 *   node scripts/package-win.mjs --dry-run
 */

import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const dryRun = process.argv.includes('--dry-run')

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const version = pkg.version
if (typeof version !== 'string' || !version) {
  console.error('无法从 package.json 读取版本号')
  process.exit(1)
}

const hasSigningCert =
  Boolean(process.env.CSC_LINK && process.env.CSC_KEY_PASSWORD) ||
  process.env.WIN_SIGN_ENABLED === '1'
const editExecutable = hasSigningCert || process.env.WIN_EDIT_EXECUTABLE === '1'

const artifactName = `象限-${version}.exe`
const stagingDir = path.join('tmp', `dist-${version}`)
const stagedExe = path.join(ROOT, stagingDir, artifactName)
const distDir = path.join(ROOT, 'dist')
const targetExe = path.join(distDir, artifactName)
const shaFile = `${targetExe}.sha256`

const electronViteBin = path.join(ROOT, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js')
const electronBuilderCli = path.join(ROOT, 'node_modules', 'electron-builder', 'cli.js')

const builderArgs = [
  electronBuilderCli,
  '--win',
  'portable',
  `--config.directories.output=${stagingDir}`,
  ...(editExecutable ? ['--config.win.signAndEditExecutable=true'] : [])
]

console.log(`[package-win] version=${version}`)
console.log(
  `[package-win] mode=${hasSigningCert ? 'signed' : editExecutable ? 'edit-only' : 'unsigned-local'}`
)
console.log(`[package-win] signAndEditExecutable=${editExecutable}`)
console.log(`[package-win] staging=${stagingDir}`)
console.log(`[package-win] output=${path.relative(ROOT, targetExe)}`)
console.log(`[package-win] sha256=${path.relative(ROOT, shaFile)}`)

if (dryRun) {
  console.log('[package-win] dry-run 完成，未执行构建。')
  process.exit(0)
}

if (!hasSigningCert) {
  console.log(
    '[package-win] 未检测到代码签名环境变量（CSC_LINK / CSC_KEY_PASSWORD），使用本地无签名模式打包。'
  )
}

function runNode(args, label) {
  console.log(`[package-win] 执行：${label}`)
  const res = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' })
  if (res.status !== 0) {
    process.exit(res.status ?? 1)
  }
}

runNode([electronViteBin, 'build'], 'electron-vite build')
runNode(builderArgs, 'electron-builder --win portable')

if (!fs.existsSync(stagedExe)) {
  console.error(`[package-win] 未找到暂存产物：${stagedExe}`)
  process.exit(1)
}

fs.mkdirSync(distDir, { recursive: true })
fs.copyFileSync(stagedExe, targetExe)

const hash = crypto.createHash('sha256')
hash.update(fs.readFileSync(targetExe))
const digest = hash.digest('hex')
fs.writeFileSync(shaFile, `${digest} *${artifactName}\n`, 'utf8')

console.log(`[package-win] 已输出：${path.relative(ROOT, targetExe)}`)
console.log(`[package-win] SHA-256：${digest}`)
console.log(`[package-win] 校验文件：${path.relative(ROOT, shaFile)}`)
