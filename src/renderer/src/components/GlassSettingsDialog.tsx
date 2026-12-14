import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { useReducedMotion } from 'motion/react'
import { Bell, ChevronLeft, ChevronRight, Info, Monitor, Settings } from 'lucide-react'
import { useModalClosing } from '../hooks/useModalClosing'
import { isDesktopRuntime } from '../lib/platformApi'
import { isAndroidRuntime } from '../lib/androidRuntime'
import { MOBILE_BREAKPOINT } from '../lib/responsiveLayout'
import { GLASS_MODES, GLASS_SLIDERS, effectiveBlurPx, useGlassStore, type GlassSettings } from '../lib/glassSettings'
import DesktopWallpaperPicker from './DesktopWallpaperPicker'
import { NotificationSettings, About } from './DeviceSettings'
import GlassModal from './glass/GlassModal'
import GlassSurface from './glass/GlassSurface'
import ValueSlider from './ValueSlider'
import '../styles/glass-settings.css'

const sections = [
  { id: 'display', label: '显示设置', Icon: Monitor },
  { id: 'notifications', label: '通知设置', Icon: Bell },
  { id: 'about', label: '关于象限', Icon: Info }
] as const
type Section = typeof sections[number]['id']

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

function GlassControls({ remember, from }: {
  remember: (button: HTMLButtonElement) => void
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
      <div className="settings-segments glass-modes" role="group" aria-label="折射模式">
        {GLASS_MODES.map(mode => <button type="button" key={mode.value}
          aria-pressed={settings.mode === mode.value} disabled={fallback}
          onClick={() => settings.set({ mode: mode.value })}>{mode.label}</button>)}
      </div>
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
      <div className="settings-segments" role="group" aria-label="渲染引擎" data-from={from}>
        {(['auto', 'chromium', 'fallback'] as const).map((name, i) =>
          <button type="button" key={name} data-glass-control={name} aria-pressed={settings.forceEngine === name}
            onClick={event => {
              if (settings.forceEngine === name) return
              remember(event.currentTarget)
              settings.set({ forceEngine: name })
            }}>{['自动', '全效果', '降级'][i]}</button>)}
      </div>
      <button type="button" className="settings-reset" data-glass-control="reset" onClick={event => {
        if (settings.forceEngine !== 'auto') remember(event.currentTarget)
        settings.reset()
      }}>恢复默认</button>
    </div>
  </>
}

export default function GlassSettingsDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const { closing, close, reopen, finish } = useModalClosing(onClose)
  const [section, setSection] = useState<Section | null>(null)
  const [glass, setGlass] = useState(false)
  const web = !isAndroidRuntime() && !isDesktopRuntime()
  const mobile = `(max-width: ${MOBILE_BREAKPOINT}px)`
  const [narrow, setNarrow] = useState(() => matchMedia(mobile).matches)
  const grouped = web && narrow
  const active = section ?? (grouped ? null : 'display')
  const index = sections.findIndex(item => item.id === active)
  const previous = useRef(index)
  const direction = index === previous.current ? '' : grouped ? 'page-enter-right'
    : index > previous.current ? 'page-switch-up' : 'page-switch-down'
  useLayoutEffect(() => { previous.current = index }, [index])
  const forceEngine = useGlassStore(s => s.forceEngine)
  const content = useRef<HTMLDivElement>(null)
  const restore = useRef<{ name?: string; scrollTop: number; from: GlassSettings['forceEngine'] }>()
  useLayoutEffect(() => {
    const query = matchMedia(mobile)
    const change = (): void => setNarrow(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [mobile])
  useLayoutEffect(() => {
    const saved = restore.current
    if (!saved || !content.current) return
    restore.current = undefined
    const fields = content.current.querySelector<HTMLElement>('.settings-fields')
    const scroller = fields && fields.scrollHeight > fields.clientHeight ? fields : content.current
    scroller.scrollTop = saved.scrollTop
    content.current.querySelector<HTMLElement>(`[data-glass-control="${saved.name}"]`)?.focus({ preventScroll: true })
  }, [forceEngine])
  const remember = (button: HTMLButtonElement): void => {
    restore.current = { name: button.dataset.glassControl, from: forceEngine,
      scrollTop: button.closest('.settings-fields')?.scrollTop || content.current?.scrollTop || 0 }
  }

  return <GlassModal closing={closing} onExitComplete={finish} onReopen={reopen} onMaskClick={close}
    className="glass-settings" contentWidth="min(800px, calc(100vw - 28px))" padding="0px">
    <div className={`settings-frame${grouped ? ' grouped' : ''}`}>
      <header className="settings-header">
        {grouped && active ? <button type="button" aria-label="返回设置" onClick={() => setSection(null)}>
          <ChevronLeft size={20} /></button> : <Settings size={20} />}
        <h3>{grouped && active ? sections.find(item => item.id === active)?.label : '设置'}</h3>
        <button type="button" className="settings-done" onClick={close}>完成</button>
      </header>
      <div className="settings-columns">
        {(!grouped || !active) && <nav aria-label="设置分类" className="settings-nav settings-scroll">
          {sections.map(({ id, label, Icon }) => <button key={id} type="button"
            aria-current={active === id ? 'page' : undefined} onClick={() => setSection(id)}>
            <Icon size={18} /><span>{label}</span>{grouped && <ChevronRight size={16} />}
          </button>)}
        </nav>}
        {active && <div className={`settings-pane settings-scroll ${direction}`} data-section={active} ref={content} key={active}
          role="region" aria-label={sections.find(item => item.id === active)?.label}>
          {active === 'display' && <>
            <div className="settings-segments settings-tabs">
              <button type="button" aria-pressed={!glass} onClick={() => setGlass(false)}>背景</button>
              <button type="button" aria-pressed={glass} onClick={() => setGlass(true)}>液态玻璃</button>
            </div>
            {glass ? <GlassControls remember={remember} from={restore.current?.from} /> : <DesktopWallpaperPicker />}
          </>}
          {active === 'notifications' && <NotificationSettings />}
          {active === 'about' && <About />}
        </div>}
      </div>
    </div>
  </GlassModal>
}
