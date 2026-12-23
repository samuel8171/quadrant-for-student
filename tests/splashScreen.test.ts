import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const splashSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/SplashScreen.tsx'), 'utf8')
const demoSrc = readFileSync(resolve(process.cwd(), 'src/renderer/src/components/SplashScreenDemo.tsx'), 'utf8')

describe('SplashScreen implementation constraints', () => {
  it('imports strictly from motion/react and never framer-motion', () => {
    expect(splashSrc).toContain("from 'motion/react'")
    expect(splashSrc).not.toContain('framer-motion')
    expect(demoSrc).toContain("from 'motion/react'")
    expect(demoSrc).not.toContain('framer-motion')
  })

  it('uses SVG clipPath + motion.circle stepped ripples without blur or turbulence filters', () => {
    expect(splashSrc).toContain('<clipPath')
    expect(splashSrc).toContain('<motion.circle')
    expect(splashSrc).not.toContain('feGaussianBlur')
    expect(splashSrc).not.toContain('feTurbulence')
    expect(splashSrc).not.toContain('feDisplacementMap')
  })

  it('exposes the full SplashScreenProps contract and cleans up timers in StrictMode', () => {
    for (const prop of [
      'onComplete?: () => void',
      'expandTile?: SplashTilePosition',
      'backgroundColor?: string',
      'targetBackgroundColor?: string',
      'iconSize?: number',
      'rippleSpeed?: number',
      'holdDuration?: number'
    ]) {
      expect(splashSrc).toContain(prop)
    }
    expect(splashSrc).toContain("expandTile = 'bottom-left'")
    expect(splashSrc).toContain("backgroundColor = '#181A1F'")
    expect(splashSrc).toContain("targetBackgroundColor = '#0F1115'")
    expect(splashSrc).toContain('window.clearTimeout(timer)')
    expect(splashSrc).toContain('stiffness: 260')
    expect(splashSrc).toContain('damping: 24')
    expect(splashSrc).toContain('mass: 0.9')
    expect(splashSrc).toContain('3.2 / safeSpeed')
    expect(splashSrc).toContain('data-splash-sheen')
    expect(splashSrc).toContain('0.68 / safeSpeed')
    expect(splashSrc).toContain('0.32 / safeSpeed')
    expect(splashSrc).toContain('iconStyle?: AppIconStyle')
    expect(splashSrc).toContain("iconStyle = 'modern'")
    expect(splashSrc).toContain("tile.isMainDiagonal ? 'classic-primary' : 'classic-secondary'")
    expect(splashSrc).toContain('MODERN_CENTER_NORM')
    expect(splashSrc).toContain('data-tile-material={tileMaterial}')
    expect(splashSrc).not.toContain('classic-glass')
    expect(splashSrc).not.toContain('classic-meniscus')
    expect(demoSrc).toContain('splash-style-btn-')
  })

  it('renders a debug replay wrapper with expandTile, rippleSpeed, and theme controls', () => {
    expect(demoSrc).toContain('重播动画')
    expect(demoSrc).toContain('expandTile')
    expect(demoSrc).toContain('rippleSpeed')
    expect(demoSrc).toContain('backgroundColor')
    expect(demoSrc).toContain('targetBackgroundColor')
    expect(demoSrc).toContain('<AnimatePresence>')
  })
})
