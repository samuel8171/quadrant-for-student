import { LIGHT_STYLES, THEME_MODES, useThemeStore } from '../lib/themeSettings'

/**
 * 「显示设置 → 主题」。主题是设备级偏好（见 themeSettings.ts），切换即时生效，
 * 不需要「恢复默认」以外的确认步骤。
 */
export default function ThemeSettingsPanel(): JSX.Element {
  const { mode, lightStyle, resolved, set } = useThemeStore()

  return <div className="settings-fields settings-scroll theme-settings">
    <h4>外观</h4>
    <div className="settings-segments" role="group" aria-label="外观">
      {THEME_MODES.map(item => <button type="button" key={item.value} aria-pressed={mode === item.value}
        onClick={() => set({ mode: item.value })}>{item.label}</button>)}
    </div>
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
    <button type="button" className="settings-reset" onClick={() => set({ mode: 'system', lightStyle: 'blend' })}>恢复默认</button>
  </div>
}
