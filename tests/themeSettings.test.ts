import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  LIGHT_STYLES,
  resolveTheme,
  sanitizeTheme,
  THEME_DEFAULTS,
  THEME_MODES
} from '../src/renderer/src/lib/themeSettings'
import { REVIEW_GREEN_RED_LIGHT, REVIEW_RED_GREEN_LIGHT } from '../src/renderer/src/lib/reviewRules'
import {
  GLASS_DEFAULTS,
  glassFrostScale,
  glassOpacityScale,
  glassSpecularScale,
  sanitize
} from '../src/renderer/src/lib/glassSettings'

const lightCss = readFileSync(resolve(process.cwd(), 'src/renderer/src/styles/theme-light.css'), 'utf8')

describe('themeSettings', () => {
  it('defaults to following system with the blended light style', () => {
    expect(THEME_DEFAULTS).toEqual({ mode: 'system', lightStyle: 'blend' })
    expect(THEME_MODES.map((m) => m.value)).toEqual(['system', 'light', 'dark'])
    expect(LIGHT_STYLES.map((s) => s.value)).toEqual(['blend', 'paper', 'frost', 'liquid'])
  })

  it('sanitizes invalid or missing stored preferences safely', () => {
    expect(sanitizeTheme(null)).toEqual(THEME_DEFAULTS)
    expect(sanitizeTheme(undefined)).toEqual(THEME_DEFAULTS)
    expect(sanitizeTheme({ mode: 'invalid' as never, lightStyle: 'neon' as never })).toEqual(THEME_DEFAULTS)
    expect(sanitizeTheme({ mode: 'light', lightStyle: 'paper' })).toEqual({ mode: 'light', lightStyle: 'paper' })
    expect(sanitizeTheme({ mode: 'light', lightStyle: 'liquid' })).toEqual({ mode: 'light', lightStyle: 'liquid' })
    expect(sanitizeTheme({ mode: 'dark', lightStyle: 'frost' })).toEqual({ mode: 'dark', lightStyle: 'frost' })
  })

  it('resolves system preference and explicit overrides', () => {
    expect(resolveTheme('system', true)).toBe('light')
    expect(resolveTheme('system', false)).toBe('dark')
    expect(resolveTheme('light', false)).toBe('light')
    expect(resolveTheme('dark', true)).toBe('dark')
  })
})

describe('light theme stylesheet invariants', () => {
  it('defines tokens for all four light styles (blend default, paper, frost, liquid)', () => {
    expect(lightCss).toMatch(/html\[data-theme='light'\]\s*\{/)
    expect(lightCss).toMatch(/html\[data-theme='light'\]\[data-light-style='paper'\]\s*\{/)
    expect(lightCss).toMatch(/html\[data-theme='light'\]\[data-light-style='frost'\]\s*\{/)
    expect(lightCss).toMatch(/html\[data-theme='light'\]\[data-light-style='liquid'\]\s*\{/)
  })

  it('computes monotonic global glass opacity, frost and specular scales anchored at defaults', () => {
    expect(glassOpacityScale(GLASS_DEFAULTS.panelTransparency)).toBe(1)
    expect(glassOpacityScale(0)).toBeGreaterThan(1.5)
    expect(glassOpacityScale(100)).toBeLessThan(0.2)
    expect(glassFrostScale(GLASS_DEFAULTS.panelFrost)).toBe(1)
    expect(glassFrostScale(0)).toBeLessThan(0.15)
    expect(glassFrostScale(100)).toBeGreaterThan(1.5)
    expect(glassSpecularScale(GLASS_DEFAULTS.panelSpecular)).toBe(1)
    expect(glassSpecularScale(0)).toBe(0)
    expect(glassSpecularScale(100)).toBeGreaterThan(1.5)
    expect(sanitize({ panelTransparency: 140, panelFrost: -10, panelSpecular: 80 })).toMatchObject({
      panelTransparency: 100,
      panelFrost: 0,
      panelSpecular: 80
    })
  })

  it('covers both desktop sidebar and mobile dock navigation overrides', () => {
    expect(lightCss).toMatch(/html\[data-theme='light'\]\s+\.sidebar\s+\.nav-indicator/)
    expect(lightCss).toMatch(/@media\s*\(max-width:\s*767px\)[\s\S]*html\[data-theme='light'\]\s+\.nav-item\.active/)
  })

  it('does not add forbidden z-index or position:fixed on .gs-layer hosts', () => {
    const gsLayerBlocks = lightCss.match(/\.gs-layer[^{]*\{[^}]*\}/g) ?? []
    for (const block of gsLayerBlocks) {
      expect(block).not.toMatch(/\bz-index\s*:/)
      expect(block).not.toMatch(/position\s*:\s*fixed/)
    }
  })

  it('keeps frosted wallpaper multi-layer backgrounds valid CSS (never puts color var before image layer)', () => {
    expect(lightCss).not.toMatch(/var\(--page-glass-background\)\s*,/)
  })

  it('provides 10-step light review palettes in opposite orders', () => {
    expect(REVIEW_GREEN_RED_LIGHT).toHaveLength(10)
    expect(REVIEW_RED_GREEN_LIGHT).toEqual([...REVIEW_GREEN_RED_LIGHT].reverse())
  })
})
