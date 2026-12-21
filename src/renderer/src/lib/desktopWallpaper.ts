const LEGACY_KEY = 'quadrant-experimental-wallpaper-v1'
const SETTINGS_KEY = 'quadrant-wallpaper-layout-v1'
const JPEG_PREFIX = 'data:image/jpeg;base64,'
const IMAGE_URL_PATTERN = /^(?:data:image\/|blob:)/
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_FILE_BYTES = 20 * 1024 * 1024

export interface Wallpaper {
  id: string
  name: string
  image: string
  thumb?: string
  frosted?: string
  width: number
  height: number
}

interface StoredWallpaper extends Wallpaper {
  blob?: Blob
}

export interface WallpaperLayout {
  id: string
  fit: 'center' | 'stretch' | 'cover'
  zoom: number
  x: number
  y: number
}

export const DEFAULT_LAYOUT: WallpaperLayout = { id: '', fit: 'cover', zoom: 100, x: 0, y: 0 }
export const BACKGROUNDS: Wallpaper[] = [
  { id: '', name: '默认', image: '' },
  { id: 'dawn', name: '晨曦', image: 'radial-gradient(ellipse at 28% 80%, #ffbc91, #885082 58%, #252441)' },
  { id: 'ocean', name: '潮汐', image: 'radial-gradient(ellipse at 72% 5%, #6bd7c1, #19739b 55%, #082738)' },
  { id: 'night', name: '暮色', image: 'radial-gradient(ellipse at 20% 10%, #5657b9, #331c51 60%, #0c132b)' },
  { id: 'cloud', name: '晴云', image: 'radial-gradient(ellipse at 18% 15%, #c5e0ff, #e8eefb 52%, #f7f2ec)' },
  { id: 'apricot', name: '晨杏', image: 'radial-gradient(ellipse at 82% 20%, #ffd8bc, #f4e2dc 52%, #eef1f7)' },
  { id: 'mist', name: '青岚', image: 'radial-gradient(ellipse at 25% 82%, #bcebe2, #d8eaf6 56%, #f2f4f8)' }
].map(item => ({ ...item, width: 1920, height: 1080 }))

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
}

export function readLayout(): WallpaperLayout {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null')
    if (!raw) return { ...DEFAULT_LAYOUT, id: localStorage.getItem(LEGACY_KEY) ? 'legacy' : '' }
    return {
      id: typeof raw.id === 'string' ? raw.id : '',
      fit: ['center', 'stretch', 'cover'].includes(raw.fit) ? raw.fit : 'cover',
      zoom: clamp(raw.zoom, 50, 250, 100), x: clamp(raw.x, -50, 50, 0), y: clamp(raw.y, -50, 50, 0)
    }
  } catch { return DEFAULT_LAYOUT }
}

// Use the rendered body/root box so iOS standalone (where innerHeight can be shorter than 100lvh)
// sizes cover/center wallpapers against the full-screen canvas without leaving a bottom gap.
export function wallpaperViewport(): [number, number] {
  if (typeof window === 'undefined') return [1, 1]
  const rootRect = typeof document !== 'undefined' ? document.documentElement?.getBoundingClientRect() : undefined
  const bodyRect = typeof document !== 'undefined' ? document.body?.getBoundingClientRect() : undefined
  const width = Math.max(1, bodyRect?.width || 0, rootRect?.width || 0, window.innerWidth || 0)
  const height = Math.max(1, bodyRect?.height || 0, rootRect?.height || 0, window.innerHeight || 0)
  return [width, height]
}

// Use the same viewport-relative dimensions for the background, dashboard texture and thumbnail.
export function wallpaperSize(image: Wallpaper, layout: WallpaperLayout, width: number, height: number): string {
  const factor = layout.zoom / 100
  if (layout.fit === 'stretch') return `${layout.zoom}% ${layout.zoom}%`
  const scale = layout.fit === 'cover' ? Math.max(width / image.width, height / image.height) : 1
  return `${image.width * scale * factor * 100 / width}% ${image.height * scale * factor * 100 / height}%`
}

export function texture(image: string): string {
  return IMAGE_URL_PATTERN.test(image) ? `url(${JSON.stringify(image)})` : image || 'none'
}

const blobUrls = new Map<string, string>()

function resolveWallpaper(record: StoredWallpaper): Wallpaper {
  if (!record.blob) return record
  let url = blobUrls.get(record.id)
  if (!url) {
    url = URL.createObjectURL(record.blob)
    blobUrls.set(record.id, url)
  }
  return {
    id: record.id,
    name: record.name,
    image: url,
    thumb: record.thumb,
    frosted: record.frosted,
    width: record.width,
    height: record.height
  }
}

let active: Wallpaper | undefined
export function showWallpaper(item: Wallpaper, layout: WallpaperLayout): void {
  const root = document.documentElement
  if (active?.id !== item.id || active?.image !== item.image) {
    root.toggleAttribute('data-page-glass', !!item.image || root.hasAttribute('data-web-glass'))
    root.toggleAttribute('data-desktop-wallpaper', !!item.image)
    root.toggleAttribute('data-desktop-wallpaper-frosted', !!item.frosted)
    root.style.setProperty('--desktop-wallpaper', texture(item.image))
    root.style.setProperty('--desktop-wallpaper-frosted', texture(item.frosted ?? ''))
    active = item
  }
  const [width, height] = wallpaperViewport()
  root.style.setProperty('--wallpaper-size', wallpaperSize(item, layout, width, height))
  root.style.setProperty('--wallpaper-position', `calc(50% + ${layout.x}vw) calc(50% + ${layout.y}vh)`)
}

export function saveLayout(layout: WallpaperLayout): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(layout))
}

// Image data lives in IndexedDB. Position changes only write a small preferences record.
async function library<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('quadrant-wallpapers', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('images', { keyPath: 'id' })
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('images', mode)
      const request = run(transaction.objectStore('images'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally { db.close() }
}

async function legacyWallpaper(): Promise<Wallpaper | undefined> {
  const raw = localStorage.getItem(LEGACY_KEY)
  if (!raw) return
  const saved = raw.startsWith(JPEG_PREFIX) ? { image: raw } : JSON.parse(raw)
  if (!saved?.image?.startsWith(JPEG_PREFIX)) return
  const image = new Image()
  image.src = saved.image
  await image.decode()
  return { id: 'legacy', name: '原有背景', image: saved.image,
    frosted: saved.frosted?.startsWith(JPEG_PREFIX) ? saved.frosted : undefined,
    width: image.naturalWidth, height: image.naturalHeight }
}

export async function loadBackgrounds(): Promise<Wallpaper[]> {
  const [legacy, items] = await Promise.all([
    legacyWallpaper().catch(() => undefined),
    library<StoredWallpaper[]>('readonly', store => store.getAll()).catch(() => [])
  ])
  return [...BACKGROUNDS, ...(legacy ? [legacy] : []), ...items.map(resolveWallpaper)]
}

export async function restoreDesktopWallpaper(): Promise<void> {
  const layout = readLayout()
  if (!layout.id) return
  const stored = BACKGROUNDS.find(bg => bg.id === layout.id) ?? await (
    layout.id === 'legacy' ? legacyWallpaper() : library<StoredWallpaper>('readonly', store => store.get(layout.id))
  ).catch(() => undefined)
  const item = stored ? resolveWallpaper(stored) : undefined
  if (item && readLayout().id === item.id) showWallpaper(item, layout)
}

if (typeof window !== 'undefined') {
  const syncActiveWallpaper = (): void => {
    if (active) showWallpaper(active, readLayout())
  }
  window.addEventListener('resize', syncActiveWallpaper)
  window.visualViewport?.addEventListener('resize', syncActiveWallpaper)
  if (typeof ResizeObserver === 'function' && typeof document !== 'undefined') {
    const observeBody = (): void => {
      if (!document.body) return
      const observer = new ResizeObserver(syncActiveWallpaper)
      observer.observe(document.body)
    }
    if (document.body) observeBody()
    else window.addEventListener('DOMContentLoaded', observeBody, { once: true })
  }
}

function wallpaperTexture(bitmap: ImageBitmap, maxEdge: number, blur: number): string {
  const ratio = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('图片无法处理，请重试。')
  context.fillStyle = document.documentElement.dataset.theme === 'light' ? '#f5f3ef' : '#0f1115'
  context.fillRect(0, 0, canvas.width, canvas.height)
  if (blur) context.filter = `blur(${blur}px)`
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.85)
}

// Keep the original HD file strictly in local browser IndexedDB (never uploaded to cloud sync).
export async function importWallpaper(file: File): Promise<Wallpaper> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('请选择 JPG、PNG 或 WebP 图片。')
  if (file.size > MAX_FILE_BYTES) throw new Error('请选择 20 MB 以内的图片。')
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('图片无法读取，请换一张。') })
  try {
    const record: StoredWallpaper = {
      id: crypto.randomUUID(),
      name: file.name,
      image: '',
      blob: file,
      thumb: wallpaperTexture(bitmap, 320, 0),
      frosted: wallpaperTexture(bitmap, 320, 2),
      width: Math.max(1, bitmap.width),
      height: Math.max(1, bitmap.height)
    }
    await library('readwrite', store => store.add(record))
    return resolveWallpaper(record)
  } finally { bitmap.close() }
}
