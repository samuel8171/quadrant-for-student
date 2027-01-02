import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { useReducedMotion } from 'motion/react'
import { Bell, ChevronLeft, ChevronRight, Coins, GraduationCap, HardDriveDownload, Info, Monitor, Settings } from 'lucide-react'
import { useModalClosing } from '../hooks/useModalClosing'
import { isDesktopRuntime } from '../lib/platformApi'
import { isAndroidDevice } from '../lib/androidRuntime'
import { MOBILE_BREAKPOINT } from '../lib/responsiveLayout'
import {
  GLASS_DEFAULTS,
  GLASS_MODES,
  GLASS_SLIDERS,
  GLOBAL_GLASS_SLIDERS,
  effectiveBlurPx,
  glassFrostScale,
  glassOpacityScale,
  glassSpecularScale,
  useGlassStore,
  type GlassSettings
} from '../lib/glassSettings'
import DesktopWallpaperPicker from './DesktopWallpaperPicker'
import MoneySettingsPanel from './MoneySettingsPanel'
import ThemeSettingsPanel from './ThemeSettingsPanel'
import { NotificationSettings, About, BackupSettings } from './DeviceSettings'
import TutorialSettings from './tutorial/TutorialSettings'
import { ElasticTabs } from './dawn/ElasticTabs'
import GlassModal from './glass/GlassModal'
import GlassSurface from './glass/GlassSurface'
import ValueSlider from './ValueSlider'
import '../styles/glass-settings.css'

const sections = [
  { id: 'display', label: '显示设置', Icon: Monitor },
  { id: 'money', label: '金钱系统', Icon: Coins },
  { id: 'backup', label: '数据备份', Icon: HardDriveDownload },
  { id: 'notifications', label: '通知设置', Icon: Bell },
  { id: 'tutorial', label: '新手教程', Icon: GraduationCap },
  { id: 'about', label: '关于象限', Icon: Info }
] as const
export type SettingsSection = typeof sections[number]['id']

function movePreview(event: PointerEvent<HTMLDivElement>): void {
  const preview = event.currentTarget
  const bounds = preview.getBoundingClientRect()
  preview.style.setProperty('--gs-preview-x', String((event.clientX - bounds.left) * 2 / bounds.width - 1))
  preview.style.setProperty('--gs-preview-y', String((event.clientY - bounds.top) * 2 / bounds.height - 1))
}

function centerPreview(event: PointerEvent<HTMLDivElement>): void {
  event.currentTarget.style.removeProperty('--gs-preview-x')
  event.currentTarget.style.removeProperty('--gs-preview-y')
}

function GlobalGlassControls(): JSX.Element {
  const settings = useGlassStore()
  const [draft, setDraft] = useState<Partial<GlassSettings>>({})
  const values = { ...settings, ...draft }
  const opacityScale = glassOpacityScale(values.panelTransparency)
  const frostScale = glassFrostScale(values.panelFrost)
  const specularScale = glassSpecularScale(values.panelSpecular)

  return <>
    <div
      className="glass-preview global-glass-preview"
      role="img"
      aria-label="全局玻璃透明度实时预览"
      style={{
        '--glass-opacity-scale': String(opacityScale),
        '--glass-frost-scale': String(frostScale),
        '--glass-specular-scale': String(specularScale),
        '--gs-blur': `${effectiveBlurPx(values.blurAmount)}px`,
        '--gs-sat': `${values.saturation}%`
      } as CSSProperties}
    >
      <div className="global-glass-sample-card">
        <strong>页面卡片</strong>
        <span>目标 · 周计划 · 仪表盘</span>
      </div>
      <div className="global-glass-sample-float">
        <GlassSurface
          preview={draft}
          center={{ top: '50%', left: '50%' }}
          contentWidth="96px"
          padding="10px 10px"
          cornerRadius={Math.min(values.cornerRadius, 22)}
          layerClassName="gs-layer--preview"
        >
          <span className="glass-preview-chip">液态浮层</span>
        </GlassSurface>
      </div>
    </div>
    <div className="settings-fields settings-scroll">
      <p className="global-glass-note">
        统一作用于所有页面面板、侧栏、底栏与液态玻璃浮层（无论是否使用液态玻璃组件）。
      </p>
      {GLOBAL_GLASS_SLIDERS.map(({ key, label, min, max, step, suffix, hint }) => {
        const format = (n: number): string => `${n}${suffix}`
        return <div className="settings-slider" key={key}>
          <div>{label}<span>{format(values[key])}</span></div>
          <ValueSlider
            label={label}
            value={values[key]}
            min={min}
            max={max}
            step={step}
            format={format}
            onChange={(n) => setDraft(n === settings[key] ? {} : { [key]: n })}
            onCommit={(n) => { setDraft({}); settings.set({ [key]: n }) }}
          />
          <p className="settings-slider-hint">{hint}</p>
        </div>
      })}
      <button
        type="button"
        className="settings-reset"
        onClick={() => settings.set({
          panelTransparency: GLASS_DEFAULTS.panelTransparency,
          panelFrost: GLASS_DEFAULTS.panelFrost,
          panelSpecular: GLASS_DEFAULTS.panelSpecular
        })}
      >恢复默认</button>
    </div>
  </>
}

function GlassControls({ remember, from }: {
  remember: (controlName: string) => void
  from?: GlassSettings['forceEngine']
}): JSX.Element {
  const settings = useGlassStore()
  const [draft, setDraft] = useState<Partial<GlassSettings>>({})
  const values = { ...settings, ...draft }
  const reduced = useReducedMotion()
  const fallback = settings.engine === 'fallback'
  const travel = fallback || reduced ? 0 : values.elasticity * 20

  return <>
    <div className="glass-preview" role="img" aria-label="液态玻璃实时预览"
      style={{
        '--gs-preview-travel': `${travel}px`, '--gs-radius': `${values.cornerRadius}px`,
        '--gs-blur': `${effectiveBlurPx(values.blurAmount)}px`, '--gs-sat': `${values.saturation}%`
      } as CSSProperties}
      onPointerMove={movePreview} onPointerLeave={centerPreview} onPointerCancel={centerPreview}>
      <GlassSurface preview={draft} center={{
        top: 'calc(50% + var(--gs-preview-y, 0) * var(--gs-preview-travel, 0px))',
        left: 'calc(50% + var(--gs-preview-x, 0) * var(--gs-preview-travel, 0px))'
      }} contentWidth="100px" padding="14px 12px" layerClassName="gs-layer--preview">
        <span className="glass-preview-chip">实时预览</span>
      </GlassSurface>
    </div>
    <div className="settings-fields settings-scroll">
      <h4>折射模式</h4>
      <ElasticTabs
        className="settings-elastic-tabs glass-modes"
        size="sm"
        fullWidth
        semantics="pressed"
        ariaLabel="折射模式"
        value={settings.mode}
        onChange={(nextMode) => settings.set({ mode: nextMode })}
        items={GLASS_MODES.map((mode) => ({
          value: mode.value,
          label: mode.label,
          disabled: fallback
        }))}
      />
      {GLASS_SLIDERS.map(({ key, label, min, max, step, suffix, chromiumOnly }) => {
        const format = (n: number): string => key === 'blurAmount' ? `${effectiveBlurPx(n).toFixed(1)}px` : `${n}${suffix}`
        return <div className="settings-slider" key={key}>
          <div>{label}<span>{format(values[key])}</span></div>
          <ValueSlider label={label} value={values[key]} min={min} max={max} step={step} format={format}
            disabled={Boolean((fallback && chromiumOnly) || (reduced && key === 'elasticity'))}
            onChange={n => setDraft(n === settings[key] ? {} : { [key]: n })}
            onCommit={n => { setDraft({}); settings.set({ [key]: n }) }} />
        </div>
      })}
      <h4>渲染引擎</h4>
      <div data-from={from}>
        <ElasticTabs
          className="settings-elastic-tabs"
          size="sm"
          fullWidth
          semantics="pressed"
          ariaLabel="渲染引擎"
          value={settings.forceEngine}
          onChange={(name) => {
            if (settings.forceEngine === name) return
            remember(name)
            settings.set({ forceEngine: name })
          }}
          items={[
            { value: 'auto' as const, label: '自动', dataGlassControl: 'auto' },
            { value: 'chromium' as const, label: '全效果', dataGlassControl: 'chromium' },
            { value: 'fallback' as const, label: '降级', dataGlassControl: 'fallback' }
          ]}
        />
      </div>
      <button type="button" className="settings-reset" data-glass-control="reset" onClick={() => {
        if (settings.forceEngine !== 'auto') remember('reset')
        settings.reset()
      }}>恢复默认</button>
    </div>
  </>
}

export default function GlassSettingsDialog({
  onClose,
  initialSection
}: {
  onClose: () => void
  initialSection?: SettingsSection
}): JSX.Element {
  const { closing, close, reopen, finish } = useModalClosing(onClose)
  const [section, setSection] = useState<SettingsSection | null>(initialSection ?? null)
  const [tab, setTab] = useState<'theme' | 'background' | 'glass'>('theme')
  const [glassSubTab, setGlassSubTab] = useState<'global' | 'liquid'>('global')
  const desktop = isDesktopRuntime()
  const android = isAndroidDevice() || (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-android'))
  const mobile = `(max-width: ${MOBILE_BREAKPOINT}px)`
  const portraitMedia = '(orientation: portrait)'
  const [narrow, setNarrow] = useState(() => matchMedia(mobile).matches)
  const [portrait, setPortrait] = useState(
    () => matchMedia(portraitMedia).matches || window.innerHeight >= window.innerWidth
  )
  const grouped = !desktop && (narrow || (android && portrait))
  const active = section ?? (grouped ? null : 'display')
  const index = sections.findIndex(item => item.id === active)
  const previous = useRef(index)
  const returning = grouped && !active && previous.current >= 0
  const direction = index === previous.current ? '' : grouped ? 'page-enter-right'
    : index > previous.current ? 'page-switch-up' : 'page-switch-down'
  useLayoutEffect(() => { previous.current = index }, [index])
  const forceEngine = useGlassStore(s => s.forceEngine)
  const content = useRef<HTMLDivElement>(null)
  const restore = useRef<{ name?: string; scrollTop: number; from: GlassSettings['forceEngine'] }>()
  useLayoutEffect(() => {
    const query = matchMedia(mobile)
    const pQuery = matchMedia(portraitMedia)
    const change = (): void => {
      setNarrow(query.matches)
      setPortrait(pQuery.matches || window.innerHeight >= window.innerWidth)
    }
    change()
    query.addEventListener('change', change)
    pQuery.addEventListener('change', change)
    window.addEventListener('resize', change)
    window.addEventListener('orientationchange', change)
    return () => {
      query.removeEventListener('change', change)
      pQuery.removeEventListener('change', change)
      window.removeEventListener('resize', change)
      window.removeEventListener('orientationchange', change)
    }
  }, [mobile, portraitMedia])
  useLayoutEffect(() => {
    const saved = restore.current
    if (!saved || !content.current) return
    restore.current = undefined
    const fields = content.current.querySelector<HTMLElement>('.settings-fields')
    const scroller = fields && fields.scrollHeight > fields.clientHeight ? fields : content.current
    scroller.scrollTop = saved.scrollTop
    content.current.querySelector<HTMLElement>(`[data-glass-control="${saved.name}"]`)?.focus({ preventScroll: true })
  }, [forceEngine])
  const remember = (controlName: string): void => {
    const fields = content.current?.querySelector<HTMLElement>('.settings-fields')
    restore.current = {
      name: controlName,
      from: forceEngine,
      scrollTop: fields?.scrollTop || content.current?.scrollTop || 0
    }
  }

  return <GlassModal closing={closing} onExitComplete={finish} onReopen={reopen} onMaskClick={close} disableMobileSheet
    className="glass-settings"
    contentWidth={grouped ? 'min(620px, calc(100vw - 2 * var(--modal-edge-x, 24px)))' : 'min(800px, calc(100vw - 2 * var(--modal-edge-x, 24px)))'}
    padding="0px">
    <div className={`settings-frame${grouped ? ' grouped' : ''}`}>
      <header className="settings-header">
        {grouped && active ? <button type="button" aria-label="返回设置" onClick={() => setSection(null)}>
          <ChevronLeft size={20} /></button> : <Settings size={20} />}
        <h3>{grouped && active ? sections.find(item => item.id === active)?.label : '设置'}</h3>
        <button type="button" className="settings-done" onClick={close}>完成</button>
      </header>
      <div className="settings-columns">
        {(!grouped || !active) && <nav aria-label="设置分类" className={`settings-nav settings-scroll${returning ? ' page-enter-left' : ''}`}>
          {sections.map(({ id, label, Icon }) => <button key={id} type="button"
            aria-current={active === id ? 'page' : undefined} onClick={() => setSection(id)}>
            <Icon size={18} /><span>{label}</span>{grouped && <ChevronRight size={16} />}
          </button>)}
        </nav>}
        {active && <div className={`settings-pane settings-scroll ${direction}`} data-section={active} ref={content} key={active}
          role="region" aria-label={sections.find(item => item.id === active)?.label}>
          {active === 'display' && <>
            <ElasticTabs
              className="settings-elastic-tabs settings-tabs"
              size="md"
              fullWidth
              semantics="pressed"
              ariaLabel="显示设置页签"
              value={tab}
              onChange={setTab}
              items={[
                { value: 'theme' as const, label: '主题' },
                { value: 'background' as const, label: '背景' },
                { value: 'glass' as const, label: '液态玻璃' }
              ]}
            />
            {tab === 'theme' && <ThemeSettingsPanel />}
            {tab === 'background' && <DesktopWallpaperPicker />}
            {tab === 'glass' && <>
              <ElasticTabs
                className="settings-elastic-tabs settings-subtabs"
                size="sm"
                fullWidth
                semantics="pressed"
                ariaLabel="玻璃设置子页"
                value={glassSubTab}
                onChange={setGlassSubTab}
                items={[
                  { value: 'global' as const, label: '全局透明度' },
                  { value: 'liquid' as const, label: '液态玻璃参数' }
                ]}
              />
              {glassSubTab === 'global'
                ? <GlobalGlassControls />
                : <GlassControls remember={remember} from={restore.current?.from} />}
            </>}
          </>}
          {active === 'money' && <MoneySettingsPanel />}
          {active === 'backup' && <BackupSettings />}
          {active === 'notifications' && <NotificationSettings />}
          {active === 'tutorial' && <TutorialSettings onCloseSettings={close} />}
          {active === 'about' && <About />}
        </div>}
      </div>
    </div>
  </GlassModal>
}
