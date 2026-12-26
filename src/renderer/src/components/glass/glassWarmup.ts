import { useGlassStore } from '../../lib/glassSettings'
import { useMotionSettingsStore } from '../../lib/motionSettings'
import { useSplashSettingsStore } from '../../lib/splashSettings'

const SVG_NS = 'http://www.w3.org/2000/svg'
// Minimal 2x2 PNG so the GPU compiles the exact 12-stage SVG filter pipeline on startup idle.
const TINY_MAP =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGNg+M/AAAQAAgAB8gM1AAAAAElFTkSuQmCC'

let warmed = false

function buildWarmupSvg(fastId: string, fullId: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.cssText = 'position:absolute;width:16px;height:16px;pointer-events:none'
  const defs = document.createElementNS(SVG_NS, 'defs')

  const el = (tag: string, attrs: Record<string, string>): SVGElement => {
    const node = document.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
    return node
  }

  const fastFilter = el('filter', {
    id: fastId, x: '0%', y: '0%', width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB'
  })
  fastFilter.append(
    el('feImage', { x: '0', y: '0', width: '100%', height: '100%', result: 'DM', href: TINY_MAP, preserveAspectRatio: 'xMidYMid slice' }),
    el('feDisplacementMap', { in: 'SourceGraphic', in2: 'DM', scale: '-135', xChannelSelector: 'R', yChannelSelector: 'B' })
  )

  const fullFilter = el('filter', {
    id: fullId, x: '0%', y: '0%', width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB'
  })
  fullFilter.append(
    el('feImage', { x: '0', y: '0', width: '100%', height: '100%', result: 'DM', href: TINY_MAP, preserveAspectRatio: 'xMidYMid slice' }),
    el('feDisplacementMap', { in: 'SourceGraphic', in2: 'DM', scale: '-118', xChannelSelector: 'R', yChannelSelector: 'B', result: 'RD' }),
    el('feColorMatrix', { in: 'RD', type: 'matrix', values: '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0', result: 'R' }),
    el('feDisplacementMap', { in: 'SourceGraphic', in2: 'DM', scale: '-135', xChannelSelector: 'R', yChannelSelector: 'B', result: 'GD' }),
    el('feColorMatrix', { in: 'GD', type: 'matrix', values: '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0', result: 'G' }),
    el('feDisplacementMap', { in: 'SourceGraphic', in2: 'DM', scale: '-153', xChannelSelector: 'R', yChannelSelector: 'B', result: 'BD' }),
    el('feColorMatrix', { in: 'BD', type: 'matrix', values: '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0', result: 'B' }),
    el('feBlend', { in: 'G', in2: 'B', mode: 'screen', result: 'GB' }),
    el('feBlend', { in: 'R', in2: 'GB', mode: 'screen' })
  )

  defs.append(fastFilter, fullFilter)
  svg.append(defs)
  return svg
}

/**
 * 在首屏空闲期预热 Chromium / ANGLE D3D11 的 SVG 折射 + backdrop-filter 管线，
 * 避免用户首次弹出右键菜单或弹窗时发生约 160–230ms 的着色器编译冻结。
 */
export function scheduleGlassPipelineWarmup(): () => void {
  if (warmed || typeof document === 'undefined') return () => {}
  if (useMotionSettingsStore.getState().mode !== 'full') return () => {}
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return () => {}
  }
  const { engine, displacementScale } = useGlassStore.getState()
  if (engine !== 'chromium' || displacementScale <= 0) return () => {}

  let cancelled = false
  let frameA = 0
  let frameB = 0
  let frameC = 0
  let idle = 0
  let timer = 0
  let delayTimer = 0
  let unsubscribe: (() => void) | null = null
  let host: HTMLDivElement | null = null

  const run = (): void => {
    if (cancelled || warmed || !document.body) return
    warmed = true
    const fastId = '__gs-pipeline-warmup-fast'
    const fullId = '__gs-pipeline-warmup-full'
    host = document.createElement('div')
    host.setAttribute('aria-hidden', 'true')
    // Must stay above the opaque body background (not z-index:-1) so Viz does not
    // occlusion-cull it before ANGLE/D3D11 compiles both 2-stage and 9-stage SVG filter shaders.
    host.style.cssText =
      'position:fixed;left:0;top:0;width:8px;height:4px;opacity:0.01;pointer-events:none;z-index:99999;contain:strict;'
    const plateFast = document.createElement('div')
    plateFast.style.cssText =
      `position:absolute;left:0;top:0;width:4px;height:4px;backdrop-filter:blur(16.8px) saturate(140%);filter:url("#${fastId}");clip-path:inset(0 round 2px);`
    const plateFull = document.createElement('div')
    plateFull.style.cssText =
      `position:absolute;left:4px;top:0;width:4px;height:4px;backdrop-filter:blur(16.8px) saturate(140%);filter:url("#${fullId}");clip-path:inset(0 round 2px);`
    host.append(buildWarmupSvg(fastId, fullId), plateFast, plateFull)
    document.body.append(host)

    frameA = requestAnimationFrame(() => {
      frameB = requestAnimationFrame(() => {
        frameC = requestAnimationFrame(() => {
          host?.remove()
          host = null
        })
      })
    })
  }

  const scheduleRun = (): void => {
    if (cancelled || warmed) return
    if (typeof requestIdleCallback === 'function') {
      idle = requestIdleCallback(run, { timeout: 800 })
    } else {
      timer = window.setTimeout(run, 250)
    }
  }

  // Never compile the 12-stage SVG filter shader while the Lottie splash screen is playing.
  if (useSplashSettingsStore.getState().playing) {
    unsubscribe = useSplashSettingsStore.subscribe((state) => {
      if (!state.playing) {
        unsubscribe?.()
        unsubscribe = null
        delayTimer = window.setTimeout(scheduleRun, 320)
      }
    })
  } else {
    scheduleRun()
  }

  return () => {
    cancelled = true
    unsubscribe?.()
    unsubscribe = null
    if (delayTimer) window.clearTimeout(delayTimer)
    if (idle && typeof cancelIdleCallback === 'function') cancelIdleCallback(idle)
    if (timer) window.clearTimeout(timer)
    cancelAnimationFrame(frameA)
    cancelAnimationFrame(frameB)
    cancelAnimationFrame(frameC)
    host?.remove()
    host = null
  }
}
