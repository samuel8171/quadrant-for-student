import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import AppIcon from './AppIcon'
import type { AppIconStyle } from '../lib/iconSettings'
import SplashScreen from './SplashScreen'

const THEME_PRESETS = [
  { id: 'dark', label: '深色主界面', target: '#0F1115' },
  { id: 'oled', label: '极夜黑', target: '#050608' },
  { id: 'light', label: '浅色主界面', target: '#F5F3EF' }
] as const

const SCREEN_PRESETS = [
  { id: 'full', label: '当前窗口', w: 0, h: 0 },
  { id: 'phone-tall', label: '手机 20:9', w: 390, h: 844 },
  { id: 'phone-land', label: '手机横屏', w: 844, h: 390 },
  { id: 'tablet', label: '平板 4:3', w: 768, h: 576 },
  { id: 'ultrawide', label: '带鱼屏 21:9', w: 1050, h: 450 }
] as const

const SPEED_OPTIONS = [0.5, 1, 1.5] as const

export default function SplashScreenDemo(): JSX.Element {
  const [showSplash, setShowSplash] = useState(true)
  const [replayKey, setReplayKey] = useState(0)
  const [panelOpen, setPanelOpen] = useState(true)
  const [iconStyle, setIconStyle] = useState<AppIconStyle>('modern')
  const [rippleSpeed, setRippleSpeed] = useState(1)
  const [targetBackgroundColor, setTargetBackgroundColor] = useState('#0F1115')
  const [screenPresetId, setScreenPresetId] = useState<(typeof SCREEN_PRESETS)[number]['id']>('full')

  const screenPreset = SCREEN_PRESETS.find((p) => p.id === screenPresetId) ?? SCREEN_PRESETS[0]
  const isSimulated = screenPreset.id !== 'full'

  const isLightTarget = targetBackgroundColor.toLowerCase() === '#f5f3ef'
    || targetBackgroundColor.toLowerCase().startsWith('#f')
    || targetBackgroundColor.toLowerCase().startsWith('#e')

  const replay = (nextStyle?: AppIconStyle): void => {
    if (nextStyle) setIconStyle(nextStyle)
    setReplayKey((k) => k + 1)
    setShowSplash(true)
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: targetBackgroundColor,
        color: isLightTarget ? '#1c2330' : '#edf2f8',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        transition: 'background-color 220ms ease',
        display: 'grid',
        gridTemplateColumns: '220px minmax(0, 1fr)'
      }}
    >
      {/* Mock sidebar */}
      <aside
        style={{
          padding: 18,
          borderRight: `1px solid ${isLightTarget ? 'rgba(20,28,42,0.09)' : 'rgba(255,255,255,0.08)'}`,
          backgroundColor: isLightTarget ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.025)',
          display: 'flex',
          flexDirection: 'column',
          gap: 14
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '2px 4px' }}>
          <AppIcon className="brand-logo" size={24} variant={iconStyle} />
          <strong style={{ fontSize: 16, fontWeight: 700 }}>象限</strong>
        </div>
        {['目标', '四象限', '周计划', '周日复盘', '我的'].map((label, idx) => (
          <div
            key={label}
            style={{
              padding: '9px 12px',
              borderRadius: 10,
              fontSize: 14,
              backgroundColor: idx === 1
                ? (isLightTarget ? 'rgba(10,79,214,0.12)' : 'rgba(77,163,255,0.16)')
                : 'transparent',
              color: idx === 1
                ? (isLightTarget ? '#0a4fd6' : '#8ec6ff')
                : (isLightTarget ? 'rgba(28,35,48,0.68)' : 'rgba(237,242,248,0.65)'),
              fontWeight: idx === 1 ? 600 : 400
            }}
          >
            {label}
          </div>
        ))}
      </aside>

      {/* Mock main workspace */}
      <main style={{ padding: 28, display: 'grid', gap: 18, alignContent: 'start' }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>四象限（模拟主界面）</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, opacity: 0.65 }}>
              用于验收「现代波纹 / 经典图标」两套 Lottie 开屏动画在全屏幕尺寸下的自适应幕布效果
            </p>
          </div>
          <button
            type="button"
            onClick={() => replay()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              borderRadius: 10,
              border: '1px solid rgba(77,163,255,0.45)',
              backgroundColor: 'rgba(77,163,255,0.18)',
              color: isLightTarget ? '#0a4fd6' : '#dbeeff',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            重播开屏动画
          </button>
        </header>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
          {[
            { title: '重要且紧急', color: '#E06C4A', items: ['明晚交高数作业', '完成大物实验报告'] },
            { title: '重要不紧急', color: '#D4A843', items: ['背英语六级高频词', '做一套六级真题'] },
            { title: '紧急不重要', color: '#47B5A6', items: ['回复社团通知', '取快递'] },
            { title: '不紧急不重要', color: '#8C7FE0', items: ['整理电脑桌面'] }
          ].map((quad) => (
            <section
              key={quad.title}
              style={{
                padding: 16,
                minHeight: 170,
                borderRadius: 16,
                border: `1px solid ${quad.color}66`,
                backgroundColor: `${quad.color}18`,
                display: 'grid',
                gap: 10,
                alignContent: 'start'
              }}
            >
              <strong style={{ fontSize: 14, color: quad.color }}>{quad.title}</strong>
              {quad.items.map((item) => (
                <div
                  key={item}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    backgroundColor: isLightTarget ? 'rgba(255,255,255,0.78)' : 'rgba(24,28,36,0.76)',
                    border: `1px solid ${isLightTarget ? 'rgba(20,28,42,0.08)' : 'rgba(255,255,255,0.09)'}`,
                    fontSize: 13
                  }}
                >
                  {item}
                </div>
              ))}
            </section>
          ))}
        </div>
      </main>

      {/* SplashScreen overlay: full viewport or simulated device frame */}
      {isSimulated ? (
        showSplash && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1390,
              display: 'grid',
              placeItems: 'center',
              backgroundColor: 'rgba(4, 6, 10, 0.72)',
              backdropFilter: 'blur(10px)'
            }}
          >
            <div
              style={{
                position: 'relative',
                width: `min(${screenPreset.w}px, 92vw)`,
                height: `min(${screenPreset.h}px, 86vh)`,
                borderRadius: 24,
                overflow: 'hidden',
                border: '1px solid rgba(255,255,255,0.18)',
                boxShadow: '0 24px 70px rgba(0,0,0,0.65)'
              }}
            >
              <AnimatePresence>
                <SplashScreen
                  key={`${replayKey}-${screenPreset.id}`}
                  contained
                  iconStyle={iconStyle}
                  targetBackgroundColor={targetBackgroundColor}
                  rippleSpeed={rippleSpeed}
                  onComplete={() => setShowSplash(false)}
                />
              </AnimatePresence>
            </div>
          </div>
        )
      ) : (
        <AnimatePresence>
          {showSplash && (
            <SplashScreen
              key={replayKey}
              iconStyle={iconStyle}
              targetBackgroundColor={targetBackgroundColor}
              rippleSpeed={rippleSpeed}
              onComplete={() => setShowSplash(false)}
            />
          )}
        </AnimatePresence>
      )}

      {/* Collapsible floating debug bar */}
      <div
        style={{
          position: 'fixed',
          right: 16,
          bottom: 16,
          zIndex: 1500,
          display: 'grid',
          justifyItems: 'end',
          gap: 8,
          color: '#eef2f7',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif'
        }}
      >
        {panelOpen && (
          <div
            data-testid="splash-debug-panel"
            style={{
              width: 280,
              padding: 14,
              borderRadius: 16,
              backgroundColor: 'rgba(20, 24, 32, 0.88)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              backdropFilter: 'blur(18px)',
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.42)',
              display: 'grid',
              gap: 11,
              fontSize: 12
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 13 }}>Lottie 开屏调试</strong>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 600,
                  backgroundColor: showSplash ? 'rgba(63,193,255,0.20)' : 'rgba(56,193,114,0.20)',
                  color: showSplash ? '#7ad7ff' : '#6ae09a'
                }}
              >
                {showSplash ? '播放中' : '已进入主界面'}
              </span>
            </div>

            <button
              type="button"
              data-testid="splash-replay-btn"
              onClick={() => replay()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                height: 32,
                borderRadius: 10,
                border: 0,
                backgroundColor: '#197BFF',
                color: '#fff',
                fontWeight: 600,
                fontSize: 12.5,
                cursor: 'pointer'
              }}
            >
              <RotateCcw size={13} aria-hidden="true" />
              重播动画
            </button>

            <div style={{ display: 'grid', gap: 5 }}>
              <span style={{ opacity: 0.72 }}>开屏风格 (iconStyle)</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {([
                  { id: 'modern', label: '现代波纹' },
                  { id: 'classic', label: '经典图标' }
                ] as const).map((opt) => {
                  const active = iconStyle === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`splash-style-btn-${opt.id}`}
                      onClick={() => replay(opt.id)}
                      style={{
                        height: 28,
                        borderRadius: 8,
                        border: `1px solid ${active ? '#3FC1FF' : 'rgba(255,255,255,0.14)'}`,
                        backgroundColor: active ? 'rgba(63,193,255,0.22)' : 'rgba(255,255,255,0.06)',
                        color: active ? '#dff6ff' : 'rgba(238,242,247,0.82)',
                        fontSize: 12,
                        cursor: 'pointer'
                      }}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 5 }}>
              <span style={{ opacity: 0.72 }}>屏幕尺寸模拟</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {SCREEN_PRESETS.map((preset) => {
                  const active = screenPresetId === preset.id
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setScreenPresetId(preset.id)
                        setReplayKey((k) => k + 1)
                        setShowSplash(true)
                      }}
                      style={{
                        height: 25,
                        padding: '0 8px',
                        borderRadius: 7,
                        border: `1px solid ${active ? '#3FC1FF' : 'rgba(255,255,255,0.14)'}`,
                        backgroundColor: active ? 'rgba(63,193,255,0.22)' : 'rgba(255,255,255,0.06)',
                        color: active ? '#dff6ff' : '#eef2f7',
                        fontSize: 11,
                        cursor: 'pointer'
                      }}
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 5 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.78 }}>
                <span>播放倍速 (rippleSpeed)</span>
                <span>{rippleSpeed.toFixed(1)}×</span>
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                {SPEED_OPTIONS.map((sp) => {
                  const active = Math.abs(rippleSpeed - sp) < 0.01
                  return (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setRippleSpeed(sp)}
                      style={{
                        height: 26,
                        borderRadius: 7,
                        border: `1px solid ${active ? '#3FC1FF' : 'rgba(255,255,255,0.14)'}`,
                        backgroundColor: active ? 'rgba(63,193,255,0.22)' : 'rgba(255,255,255,0.06)',
                        color: active ? '#dff6ff' : '#eef2f7',
                        fontSize: 11.5,
                        cursor: 'pointer'
                      }}
                    >
                      {sp}×
                    </button>
                  )
                })}
              </div>
              <input
                type="range"
                min={0.4}
                max={2.0}
                step={0.1}
                value={rippleSpeed}
                onChange={(e) => setRippleSpeed(Number(e.target.value))}
              />
            </div>

            <div style={{ display: 'grid', gap: 5 }}>
              <span style={{ opacity: 0.72 }}>主界面底色预设</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setTargetBackgroundColor(preset.target)}
                    style={{
                      flex: 1,
                      height: 26,
                      borderRadius: 7,
                      border: `1px solid ${targetBackgroundColor === preset.target ? '#3FC1FF' : 'rgba(255,255,255,0.14)'}`,
                      backgroundColor: 'rgba(255,255,255,0.06)',
                      color: '#eef2f7',
                      fontSize: 11,
                      cursor: 'pointer'
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setPanelOpen((v) => !v)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 36,
            padding: '0 13px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.16)',
            backgroundColor: 'rgba(20, 24, 32, 0.86)',
            color: '#eef2f7',
            backdropFilter: 'blur(14px)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.36)',
            fontSize: 12.5,
            fontWeight: 500,
            cursor: 'pointer'
          }}
        >
          {panelOpen ? <X size={14} aria-hidden="true" /> : <SlidersHorizontal size={14} aria-hidden="true" />}
          {panelOpen ? '收起调试' : '动画调试'}
        </button>
      </div>
    </div>
  )
}
