import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const workflow = readFileSync(
  resolve(process.cwd(), '.github/workflows/build-android-apk.yml'),
  'utf8'
)
const appGradle = readFileSync(resolve(process.cwd(), 'android/app/build.gradle'), 'utf8')
const builderYml = readFileSync(resolve(process.cwd(), 'electron-builder.yml'), 'utf8')

describe('release build configuration', () => {
  it('builds a formal release APK with signature and non-debuggable checks', () => {
    expect(workflow).toContain('./gradlew assembleRelease')
    expect(workflow).not.toContain('./gradlew assembleDebug')
    expect(workflow).toContain('android/app/build/outputs/apk/release/app-release.apk')
    expect(workflow).toContain('apksigner')
    expect(workflow).toContain('verify --print-certs')
    expect(workflow).toContain('application-debuggable')
  })

  it('keeps fixed signing and minifyEnabled false in Android release buildType', () => {
    const releaseBlock = appGradle.match(/release\s*\{[\s\S]*?\n\s{8}\}/)?.[0] ?? ''
    expect(releaseBlock).toContain('signingConfig signingConfigs.fixed')
    expect(releaseBlock).toContain('minifyEnabled false')
    expect(releaseBlock).toContain('proguard-android-optimize.txt')
  })

  it('keeps unsigned local Windows builds unblocked and declares asInvoker', () => {
    expect(builderYml).toContain('signAndEditExecutable: false')
    expect(builderYml).toContain('requestedExecutionLevel: asInvoker')
    expect(builderYml).toContain('copyright:')
  })

  it('runs package-win.mjs --dry-run cleanly in unsigned local mode', () => {
    const env = { ...process.env }
    delete env.CSC_LINK
    delete env.CSC_KEY_PASSWORD
    delete env.WIN_SIGN_ENABLED
    delete env.WIN_EDIT_EXECUTABLE

    const out = execFileSync(process.execPath, ['scripts/package-win.mjs', '--dry-run'], {
      cwd: process.cwd(),
      env,
      encoding: 'utf8'
    })
    expect(out).toContain('mode=unsigned-local')
    expect(out).toContain('signAndEditExecutable=false')
  })

  it('declares exact alarm, foreground specialUse service, and overlay permissions with distinct task lifecycles', () => {
    const manifest = readFileSync(
      resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
      'utf8'
    )
    expect(manifest).toContain('android.permission.SCHEDULE_EXACT_ALARM')
    expect(manifest).not.toContain('tools:node="remove"')
    expect(manifest).toContain('android.permission.POST_NOTIFICATIONS')
    expect(manifest).toContain('android.permission.FOREGROUND_SERVICE')
    expect(manifest).toContain('android.permission.FOREGROUND_SERVICE_SPECIAL_USE')
    expect(manifest).toContain('android.permission.SYSTEM_ALERT_WINDOW')
    expect(manifest).toMatch(/QuadrantResidentService[\s\S]*?android:stopWithTask="false"/)
    expect(manifest).toMatch(/QuadrantPomodoroOverlayService[\s\S]*?android:stopWithTask="true"/)
    expect(manifest).toContain('QuadrantReminderReceiver')

    const allowedRemoteTags = new Set([
      'LinearLayout',
      'RelativeLayout',
      'FrameLayout',
      'TextView',
      'ImageView',
      'ProgressBar',
      'Button',
      'Chronometer'
    ])
    for (const rel of [
      'android/app/src/main/res/layout/notification_resident_compact.xml',
      'android/app/src/main/res/layout/notification_resident_expanded.xml'
    ]) {
      const xml = readFileSync(resolve(process.cwd(), rel), 'utf8')
      const tags = [...xml.matchAll(/<([A-Za-z0-9_.]+)/g)].map((m) => m[1])
      expect(tags.length).toBeGreaterThan(0)
      for (const tag of tags) {
        expect(allowedRemoteTags.has(tag), `Disallowed RemoteViews tag <${tag}> in ${rel}`).toBe(true)
      }
    }
  })
})
