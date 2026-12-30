import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import {
  BACKGROUNDS, DEFAULT_LAYOUT, importWallpaper, loadBackgrounds, readLayout, saveLayout,
  showWallpaper, texture, wallpaperSize, wallpaperViewport, type Wallpaper, type WallpaperLayout
} from '../lib/desktopWallpaper'
import { ElasticTabs } from './dawn/ElasticTabs'
import ValueSlider from './ValueSlider'

const controls = [
  { key: 'zoom', label: '缩放', min: 50, max: 250 },
  { key: 'x', label: '水平位置', min: -50, max: 50 },
  { key: 'y', label: '垂直位置', min: -50, max: 50 }
] as const

export default function DesktopWallpaperPicker(): JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const [images, setImages] = useState(BACKGROUNDS)
  const [layout, setLayout] = useState(readLayout)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [viewport, setViewport] = useState<[number, number]>(wallpaperViewport)
  const current = images.find(item => item.id === layout.id) ?? images[0]
  const preview = useMemo(() => texture(current.image), [current])
  useEffect(() => {
    let mounted = true
    void loadBackgrounds().then(items => { if (mounted) setImages(items) })
    const resize = (): void => setViewport(wallpaperViewport())
    window.addEventListener('resize', resize)
    window.visualViewport?.addEventListener('resize', resize)
    return () => {
      mounted = false
      window.removeEventListener('resize', resize)
      window.visualViewport?.removeEventListener('resize', resize)
    }
  }, [])

  function apply(next: WallpaperLayout, save = true, item: Wallpaper = current): void {
    try {
      if (save) saveLayout(next)
      showWallpaper(item, next)
      setLayout(next)
      setError('')
    } catch { setError('无法保存背景设置') }
  }
  const select = (item: Wallpaper): void => apply({ ...DEFAULT_LAYOUT, id: item.id }, true, item)
  async function upload(file: File): Promise<void> {
    setBusy(true)
    try {
      const item = await importWallpaper(file)
      setImages(list => [...list, item])
      select(item)
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法保存背景图片')
    } finally { setBusy(false) }
  }

  return <>
    <div className="wallpaper-stage" role="img" aria-label="背景实时预览">
      <div className="wallpaper-sample" style={{ aspectRatio: viewport[0] / viewport[1] }}>
        <div style={{
          backgroundImage: preview,
          backgroundSize: wallpaperSize(current, layout, viewport[0], viewport[1]),
          backgroundPosition: `calc(50% + ${layout.x}cqw) calc(50% + ${layout.y}cqh)`
        }} />
      </div>
    </div>
    <div className="settings-fields settings-scroll">
      <h4>背景库</h4>
      <div className="wallpaper-library">
        {images.map(item => <button key={item.id} type="button" aria-label={item.name} title={item.name}
          aria-pressed={current.id === item.id} disabled={busy} onClick={() => select(item)}
          style={{ backgroundImage: texture(item.thumb ?? item.frosted ?? item.image) }}>{!item.id && '默认'}</button>)}
        <button type="button" disabled={busy} aria-label="选择图片" onClick={() => input.current?.click()}>
          <ImagePlus size={19} />
        </button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void upload(file)
          }} />
      </div>
      {error && <p role="alert">{error}</p>}
      <h4>显示选项</h4>
      <ElasticTabs
        size="sm"
        fullWidth
        semantics="pressed"
        ariaLabel="背景填充模式"
        value={layout.fit}
        onChange={(fit) => apply({ ...layout, fit })}
        items={[
          { value: 'center', label: '居中', disabled: !current.id },
          { value: 'stretch', label: '拉伸', disabled: !current.id },
          { value: 'cover', label: '覆盖', disabled: !current.id }
        ]}
      />
      {controls.map(({ key, label, min, max }) => <div className="settings-slider" key={key}>
        <div>{label}<span>{layout[key]}%</span></div>
        <ValueSlider label={label} value={layout[key]} min={min} max={max} step={1} format={n => `${n}%`}
          disabled={!current.id} onChange={n => apply({ ...layout, [key]: n }, false)}
          onCommit={n => apply({ ...layout, [key]: n })} />
      </div>)}
      <button type="button" className="settings-reset" onClick={() => select(current)}>重置位置和缩放</button>
    </div>
  </>
}
