import { useGlassStore } from '../../lib/glassSettings'

const SVG_NS = 'http://www.w3.org/2000/svg'
// Minimal 2x2 PNG so the GPU compiles the exact 12-stage SVG filter pipeline on startup idle.
const TINY_MAP =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGNg+M/AAAQAAgAB8gM1AAAAAElFTkSuQmCC'

let warmed = false

function buildWarmupSvg(id: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.cssText = 'position:absolute;width:16px;height:16px;pointer-events:none'
  const defs = document.createElementNS(SVG_NS, 'defs')
  const filter = document.createElementNS(SVG_NS, 'filter')
  filter.setAttribute('id', id)
  filter.setAttribute('x', '0%')
  filter.setAttribute('y', '0%')
  filter.setAttribute('width', '100%')
  filter.setAttribute('height', '100%')
  filter.setAttribute('color-interpolation-filters', 'sRGB')

  const el = (tag: string, attrs: Record<string, string>): SVGElement => {
    const node = document.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
    return node
  }

  filter.append(
    el('feImage', { x: '0', y: '0', width: '100%', height: '100%', result: 'DM', href: TINY_MAP, preserveAspectRatio: 'xMidYMid slice' }),
    el('feColorMatrix', { in: 'DM', type: 'matrix', values: '0.3 0.3 0.3 0 0 0.3 0.3 0.3 0 0 0.3 0.3 0.3 0 0 0 0 0 1 0', result: 'EI' })
  )
  const edgeMask = el('feComponentTransfer', { in: 'EI', result: 'EM' })
  edgeMask.append(el('feFuncA', { type: 'discrete', tableValues: '0 0.15 1' }))
  filter.append(
    edgeMask,
    el('feOffset', { in: 'SourceGraphic', dx: '0', dy: '0', result: 'CO' }),
    el('feDisplacementMap', { in: 'SourceGraphic', in2: 'DM', scale: '-118', xChannelSelector: 'R', yChannelSelector: 'B', result: 'RD' }),
    el('feColorMatrix', { in: 'RD', type: 'matrix', values: '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0', result: 'RC' }),
    el('feDisplacementMap', { in: 'SourceGraphic', in2: 'DM', scale: '-135', xChannelSelector: 'R', yChannelSelector: 'B', result: 'GD' }),
    el('feColorMatrix', { in: 'GD', type: 'matrix', values: '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0', result: 'GC' }),
    el('feDisplacementMap', { in: 'SourceGraphic', in2: 'DM', scale: '-153', xChannelSelector: 'R', yChannelSelector: 'B', result: 'BD' }),
    el('feColorMatrix', { in: 'BD', type: 'matrix', values: '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0', result: 'BC' }),
    el('feBlend', { in: 'GC', in2: 'BC', mode: 'screen', result: 'GB' }),
    el('feBlend', { in: 'RC', in2: 'GB', mode: 'screen', result: 'RGB' }),
    el('feGaussianBlur', { in: 'RGB', stdDeviation: '0.2', result: 'AB' }),
    el('feComposite', { in: 'AB', in2: 'EM', operator: 'in', result: 'EA' })
  )
  const invMask = el('feComponentTransfer', { in: 'EM', result: 'IM' })
  invMask.append(el('feFuncA', { type: 'table', tableValues: '1 0' }))
  filter.append(
    invMask,
    el('feComposite', { in: 'CO', in2: 'IM', operator: 'in', result: 'CC' }),
    el('feComposite', { in: 'EA', in2: 'CC', operator: 'over' })
  )
  defs.append(filter)
  svg.append(defs)
  return svg
}

/**
 * 在首屏空闲期预热 Chromium / ANGLE D3D11 的 SVG 折射 + backdrop-filter 管线，
 * 避免用户首次弹出右键菜单或弹窗时发生约 160–230ms 的着色器编译冻结。
 */
export function scheduleGlassPipelineWarmup(): () => void {
  if (warmed || typeof document === 'undefined') return () => {}
  const { engine, displacementScale } = useGlassStore.getState()
  if (engine !== 'chromium' || displacementScale <= 0) return () => {}

  let cancelled = false
  let frameA = 0
  let frameB = 0
  let frameC = 0
  let host: HTMLDivElement | null = null

  const run = (): void => {
    if (cancelled || warmed || !document.body) return
    warmed = true
    const id = '__gs-pipeline-warmup'
    host = document.createElement('div')
    host.setAttribute('aria-hidden', 'true')
    // Must stay above the opaque body background (not z-index:-1) so Viz does not
    // occlusion-cull it before ANGLE/D3D11 compiles the 12-stage SVG filter shader.
    host.style.cssText =
      'position:fixed;left:0;top:0;width:4px;height:4px;opacity:0.01;pointer-events:none;z-index:99999;contain:strict;'
    const plate = document.createElement('div')
    plate.style.cssText =
      `position:absolute;inset:0;backdrop-filter:blur(16.8px) saturate(140%);filter:url("#${id}");clip-path:inset(0 round 2px);`
    host.append(buildWarmupSvg(id), plate)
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

  const idle = typeof requestIdleCallback === 'function'
    ? requestIdleCallback(run, { timeout: 600 })
    : 0
  const timer = idle ? 0 : window.setTimeout(run, 250)

  return () => {
    cancelled = true
    if (idle && typeof cancelIdleCallback === 'function') cancelIdleCallback(idle)
    if (timer) window.clearTimeout(timer)
    cancelAnimationFrame(frameA)
    cancelAnimationFrame(frameB)
    cancelAnimationFrame(frameC)
    host?.remove()
    host = null
  }
}
