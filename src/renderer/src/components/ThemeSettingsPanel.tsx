import { useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence } from 'motion/react'
import { Play } from 'lucide-react'
import { ICON_STYLES, useIconStore } from '../lib/iconSettings'
import { MOTION_MODES, useMotionSettingsStore } from '../lib/motionSettings'
import { useSplashSettingsStore } from '../lib/splashSettings'
import { LIGHT_STYLES, THEME_MODES, useThemeStore } from '../lib/themeSettings'
import AppIcon from './AppIcon'
import { ElasticTabs } from './dawn/ElasticTabs'
import SplashScreen from './SplashScreen'

/**
 * 「显示设置 → 主题」。主题、图标风格与开屏动画开关均为设备级偏好，切换即时生效，
 * 并支持在设置页直接预览对应风格的开屏动画。
 */
export default function ThemeSettingsPanel(): JSX.Element {
  const { mode, lightStyle, resolved, set } = useThemeStore()
  const iconStyle = useIconStore((s) => s.style)
  const setIconStyle = useIconStore((s) => s.setStyle)
  const resetIconStyle = useIconStore((s) => s.reset)
  const splashEnabled = useSplashSettingsStore((s) => s.enabled)
  const setSplashEnabled = useSplashSettingsStore((s) => s.setEnabled)
  const resetSplashEnabled = useSplashSettingsStore((s) => s.reset)
  const motionMode = useMotionSettingsStore((s) => s.mode)
  const setMotionMode = useMotionSettingsStore((s) => s.setMode)
  const resetMotionMode = useMotionSettingsStore((s) => s.reset)
  const [previewSplash, setPreviewSplash] = useState(false)

  return <div className="settings-fields settings-scroll theme-settings">
    <h4>外观</h4>
    <ElasticTabs
      className="settings-elastic-tabs"
      size="md"
      fullWidth
      semantics="pressed"
      ariaLabel="外观"
      value={mode}
      onChange={(nextMode) => set({ mode: nextMode })}
      items={THEME_MODES.map((item) => ({
        value: item.value,
        label: item.label
      }))}
    />
    <p className="theme-settings-status" aria-live="polite">
      {mode === 'system' ? `系统当前为${resolved === 'light' ? '浅色' : '深色'}，正在使用${resolved === 'light' ? '浅色' : '深色'}主题。` :
        `已固定为${resolved === 'light' ? '浅色' : '深色'}主题。`}
    </p>

    <h4>浅色风格</h4>
    <div className="theme-style-grid" role="group" aria-label="浅色风格">
      {LIGHT_STYLES.map(item => <button type="button" key={item.value} className="theme-style-card"
        aria-pressed={lightStyle === item.value} onClick={() => set({ lightStyle: item.value })}>
        <span className={`theme-swatch theme-swatch--${item.value}`} aria-hidden="true">
          <i className="theme-swatch-side" />
          <i className="theme-swatch-card" />
          <i className="theme-swatch-card theme-swatch-card--accent" />
        </span>
        <strong>{item.label}</strong>
        <small>{item.hint}</small>
      </button>)}
    </div>
    {resolved === 'dark' && <p>浅色风格在使用浅色主题时生效。</p>}

    <h4>软件图标</h4>
    <div className="icon-style-grid" role="group" aria-label="软件图标">
      {ICON_STYLES.map((item) => (
        <button
          type="button"
          key={item.value}
          data-icon-option={item.value}
          className="icon-style-card"
          aria-pressed={iconStyle === item.value}
          onClick={() => setIconStyle(item.value)}
        >
          <span className="icon-style-preview">
            <AppIcon variant={item.value} size={36} />
          </span>
          <span className="icon-style-copy">
            <strong>{item.label}</strong>
            <small>{item.hint}</small>
          </span>
        </button>
      ))}
    </div>

    <h4>界面动画</h4>
    <ElasticTabs
      className="settings-elastic-tabs"
      size="md"
      fullWidth
      semantics="pressed"
      ariaLabel="界面动画"
      value={motionMode}
      onChange={setMotionMode}
      items={MOTION_MODES.map((item) => ({
        value: item.value,
        label: item.label,
        dataTestId: `motion-mode-btn-${item.value}`
      }))}
    />
    <p className="theme-settings-status" aria-live="polite">
      {MOTION_MODES.find((item) => item.value === motionMode)?.hint}
    </p>

    <h4>开屏动画</h4>
    <div className="settings-list theme-splash-toggle-list">
      <div className="theme-settings-toggle-row">
        <div className="theme-settings-toggle-copy">
          <strong>启动时播放开屏动画</strong>
          <small>{splashEnabled ? '每次启动自动播放当前图标风格的开屏动画' : '已关闭，下次启动将直接进入主界面'}</small>
        </div>
        <button
          type="button"
          role="switch"
          data-testid="splash-enabled-switch"
          aria-checked={splashEnabled}
          aria-label="开屏动画开关"
          className={`mine-switch${splashEnabled ? ' on' : ''}`}
          onClick={() => setSplashEnabled(!splashEnabled)}
        >
          <span className="mine-switch-knob" />
        </button>
      </div>
    </div>

    <div className="theme-settings-actions">
      <button
        type="button"
        data-testid="preview-splash-btn"
        className="settings-reset settings-btn-inline"
        onClick={() => setPreviewSplash(true)}
      >
        <Play size={14} aria-hidden="true" />
        预览开屏动画
      </button>
      <button
        type="button"
        className="settings-reset"
        onClick={() => {
          set({ mode: 'system', lightStyle: 'blend' })
          resetIconStyle()
          resetSplashEnabled()
          resetMotionMode()
        }}
      >
        恢复默认
      </button>
    </div>

    {typeof document !== 'undefined' && createPortal(
      <AnimatePresence>
        {previewSplash && (
          <SplashScreen
            key="settings-splash-preview"
            iconStyle={iconStyle}
            targetBackgroundColor={resolved === 'light' ? '#F5F3EF' : '#0F1115'}
            onComplete={() => setPreviewSplash(false)}
          />
        )}
      </AnimatePresence>,
      document.body
    )}
  </div>
}
