import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import DesktopTitleBar from './components/DesktopTitleBar'
import ErrorBoundary from './components/ErrorBoundary'
import { installGlassTriggerCapture } from './components/glass/glassTrigger'
import { scheduleGlassPipelineWarmup } from './components/glass/glassWarmup'
import { isAndroidDevice, isAndroidRuntime, isAndroidTablet } from './lib/androidRuntime'
import { restoreDesktopWallpaper } from './lib/desktopWallpaper'
import { startGlassScrollbars } from './lib/glassScrollbars'
import { isDesktopRuntime } from './lib/platformApi'
import { startIconStyle } from './lib/iconSettings'
import { startTheme } from './lib/themeSettings'
import './styles/theme.css'
import './components/dawn/dawn.css'
import './components/dawn/dawn-gestures.css'
import './components/now/now.css'
import './components/notes/notes.css'
import './styles/page-glass.css'
import './styles/theme-light.css'
import './components/dawn/dawn-light.css'
import './styles/responsive-buttons.css'

startTheme()
startIconStyle()

/*
 * PWA standalone 检测：在 React 挂载前同步打标，避免首帧用错高度再跳一次。
 *
 * 为什么 CSS 的 @media (display-mode: standalone) 之外还要这一手：
 * WebKit 对 display-mode 的支持历史上有过与实际状态不一致的记录
 * （尤其是从旧版本升级上来的安装实例），而 navigator.standalone 是
 * iOS 上更可靠的判据。两者取或，CSS 侧对应 html[data-standalone='true']。
 */
const isStandalone =
  window.matchMedia('(display-mode: standalone)').matches ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone === true

if (isStandalone) {
  document.documentElement.dataset.standalone = 'true'
}

const electron = isDesktopRuntime()

function mountRenderer(desktopAppearance: boolean): void {
  if (!electron && isAndroidDevice()) document.documentElement.setAttribute('data-android', '')
  if (desktopAppearance && !electron) document.documentElement.setAttribute('data-android-tablet', '')
  void restoreDesktopWallpaper()
  if (!desktopAppearance) {
    document.documentElement.setAttribute('data-web-glass', '')
    document.documentElement.setAttribute('data-page-glass', '')
  }

  const windowControls = window.quadrantWindow
  if (windowControls) document.documentElement.setAttribute('data-desktop-titlebar', '')

  startGlassScrollbars()
  const stopGlassTriggerCapture = installGlassTriggerCapture()
  const stopGlassWarmup = scheduleGlassPipelineWarmup()
  import.meta.hot?.dispose(() => {
    stopGlassTriggerCapture()
    stopGlassWarmup()
  })
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      {windowControls && <DesktopTitleBar controls={windowControls} />}
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  )
}

if (!electron && isAndroidRuntime()) {
  void isAndroidTablet(Math.min(window.screen.width, window.screen.height)).then(mountRenderer)
} else {
  mountRenderer(electron)
}
