import { useCallback, useEffect, type RefObject } from 'react'
import {
  AXIS_GAP_PX,
  QUADRANT_META,
  QUADRANT_ORDER,
  boundsForEvents,
  worldToScreenX,
  worldToScreenY,
  type ViewState,
  type WorldBounds
} from '../../lib/quadrantMath'
import type { DragState, PreviewState, ViewportSize } from './quadrantGeometry'
import { CANVAS_RADII, LIGHT_QUADRANT_HEX } from './quadrantPalette'

interface UseQuadrantCanvasDrawParams {
  canvasRef: RefObject<HTMLCanvasElement>
  dragRef: RefObject<DragState | null>
  view: ViewState
  size: ViewportSize
  bounds: WorldBounds
  dragPreview: PreviewState | null
  theme: 'light' | 'dark'
  lightStyle: string
}

export function useQuadrantCanvasDraw({
  canvasRef,
  dragRef,
  view,
  size,
  bounds,
  dragPreview,
  theme,
  lightStyle
}: UseQuadrantCanvasDrawParams): (overrideView?: ViewState, overridePreview?: PreviewState | null) => void {
  const draw = useCallback(
    (overrideView?: ViewState, overridePreview?: PreviewState | null) => {
      const canvas = canvasRef.current
      if (!canvas || size.width === 0) return
      const activeView = overrideView ?? view
      const activePreview = overridePreview !== undefined ? overridePreview : dragPreview
      const dpr = window.devicePixelRatio || 1
      const pixelWidth = Math.round(size.width * dpr)
      const pixelHeight = Math.round(size.height * dpr)
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size.width, size.height)

      const drawingBounds = activePreview
        ? boundsForEvents(
            [{ x: activePreview.x, y: activePreview.y, width: dragRef.current?.card.display.width ?? 6 }],
            bounds
          )
        : bounds
      const left = worldToScreenX(drawingBounds.minX, activeView)
      const right = worldToScreenX(drawingBounds.maxX, activeView)
      const top = worldToScreenY(drawingBounds.maxY, activeView)
      const bottom = worldToScreenY(drawingBounds.minY, activeView)
      const gap = Math.min(AXIS_GAP_PX * activeView.zoom, AXIS_GAP_PX)
      ctx.lineWidth = 1.5
      const light = theme === 'light'
      const liquid = light && lightStyle === 'liquid'
      for (const q of QUADRANT_ORDER) {
        const { color: darkColor, corner } = QUADRANT_META[q]
        const color = light ? LIGHT_QUADRANT_HEX[q] : darkColor
        const west = corner.endsWith('left')
        const north = corner.startsWith('top')
        const x0 = Math.max(0, west ? left : activeView.panX + gap)
        const x1 = Math.min(size.width, west ? activeView.panX - gap : right)
        const y0 = Math.max(0, north ? top : activeView.panY + gap)
        const y1 = Math.min(size.height, north ? activeView.panY - gap : bottom)
        if (x1 <= x0 || y1 <= y0) continue
        const innerCornerVisible = (west ? x1 < size.width : x0 > 0) && (north ? y1 < size.height : y0 > 0)
        ctx.beginPath()
        ctx.roundRect(x0, y0, x1 - x0, y1 - y0, innerCornerVisible ? CANVAS_RADII[q] : 0)
        ctx.fillStyle = color + (liquid ? '29' : light ? '1C' : '2B')
        ctx.fill()
        ctx.strokeStyle = color + (liquid ? 'BF' : light ? '73' : 'E6')
        ctx.stroke()
      }

      const { panX, panY } = activeView
      const east = Math.min(right, size.width)
      const north = Math.max(top, 0)
      ctx.strokeStyle = liquid ? '#55647a' : light ? '#9c968b' : '#555555'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(left, panY)
      ctx.lineTo(east, panY)
      ctx.moveTo(panX, north)
      ctx.lineTo(panX, bottom)
      ctx.stroke()

      ctx.fillStyle = ctx.strokeStyle
      ctx.beginPath()
      ctx.moveTo(east - 8, panY - 4)
      ctx.lineTo(east - 1, panY)
      ctx.lineTo(east - 8, panY + 4)
      ctx.closePath()
      ctx.moveTo(panX - 4, north + 8)
      ctx.lineTo(panX, north + 1)
      ctx.lineTo(panX + 4, north + 8)
      ctx.closePath()
      ctx.fill()
    },
    [canvasRef, dragRef, view, size, bounds, dragPreview, theme, lightStyle]
  )

  useEffect(() => {
    draw()
  }, [draw])

  return draw
}
