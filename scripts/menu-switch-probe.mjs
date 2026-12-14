// Run with vite.web.config.ts. Uses only an isolated probe page.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'msedge' })
try {
  const compact = process.env.MENU_COMPACT === '1'
  const blank = compact ? [56, 235] : [850, 500]
  const page = await browser.newPage({
    viewport: compact ? { width: 390, height: 392 } : { width: 1120, height: 760 },
    deviceScaleFactor: Number(process.env.DPR || 1)
  })
  if (process.env.ENGINE) await page.addInitScript(forceEngine => {
    localStorage.setItem('quadrant-glass-v1', JSON.stringify({ forceEngine }))
  }, process.env.ENGINE)
  await page.goto((process.env.PROBE_URL || 'http://127.0.0.1:5199') + '/probe.html?page=quadrant&sidebar=1')
  await page.waitForFunction(() => window.__probeStore)
  if (process.env.WALLPAPER) {
    const input = await page.evaluateHandle(() => {
      const picker = document.createElement('input')
      picker.type = 'file'
      return picker
    })
    await input.asElement().setInputFiles(process.env.WALLPAPER)
    await input.evaluate(async picker => {
      await import('/src/styles/page-glass.css')
      const wallpaper = await import('/src/lib/desktopWallpaper.ts')
      const item = await wallpaper.importWallpaper(picker.files[0])
      wallpaper.showWallpaper(item, { ...wallpaper.DEFAULT_LAYOUT, id: item.id })
    })
  }
  await page.evaluate(() => window.__probeStore.addEventWithPhotos('menu fixture', []))
  await page.getByText('menu fixture').first().waitFor()
  await page.addStyleTag({ content: '.event-layer {transform:none!important} .event-card {left:100px!important;top:90px!important}' })
  const b = await page.locator('.event-card').first().boundingBox()
  const menu = page.locator('.gs-layer--menu')
  await page.evaluate(() => {
    window.gaps = []
    function sample() {
      const layer = document.querySelector('.gs-layer--menu')
      const face = layer?.querySelector('.gs-panel,.gs-fallback')
      const plate = layer?.querySelector('.gs-plate')
      if (face && plate && +getComputedStyle(layer.querySelector('.gs-anim')).opacity > .04) {
        const r = face.getBoundingClientRect()
        const gaps = [...layer.querySelectorAll('.gs-plate,.gs-tint,.gs-anim > :is(span,div.pointer-events-none)')].map(el => {
          const box = el.getBoundingClientRect()
          return Math.max(...['top','left','right','bottom'].map(edge => Math.abs(r[edge] - box[edge])))
        })
        window.gaps.push(Math.max(...gaps))
      }
      requestAnimationFrame(sample)
    }
    sample()
  })
  for (const expected of [1, 7, 1, 8]) {
    if (expected === 8) {
      await page.evaluate(async () => (await import('/src/state/appStore.ts')).useAppStore.getState().setMoneyEnabled(true))
    }
    const long = expected > 1
    await page.mouse.click(...(long ? [b.x + 20, b.y + b.height / 2] : blank), { button: 'right' })
    await page.waitForTimeout(650)
    const sizes = await menu.evaluate(el => {
      const box = n => {
        const { x, y, width, height } = n.getBoundingClientRect()
        return [x, y, width, height].map(Math.round)
      }
      return {
        rows: el.querySelectorAll('[role=menuitem]').length,
        panel: box(el.querySelector('.gs-panel,.gs-fallback')),
        layers: [...el.querySelectorAll('.gs-plate,.gs-tint,.gs-anim > :is(span,div.pointer-events-none)')].map(box)
      }
    })
    console.log(sizes.rows, sizes.panel)
    assert.equal(sizes.rows, expected)
    assert.ok(sizes.layers.length >= (process.env.ENGINE === 'fallback' ? 1 : 3) &&
      sizes.layers.every(rect => rect.every((v,i) => Math.abs(v - sizes.panel[i]) <= 2)))
  }
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' })
  await page.mouse.click(...blank, { button: 'right' })
  await page.waitForTimeout(75)
  await page.mouse.click(b.x + 20, b.y + b.height / 2, { button: 'right' })
  await page.waitForTimeout(450)
  const gaps = await page.evaluate(() => window.gaps)
  console.log('visible frames', gaps.length, 'maximum edge gap', Math.max(...gaps))
  assert.ok(gaps.length > 0 && Math.max(...gaps) <= 1.5)
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/menu-switched.png' })
  // Test blur on the page behind each third of the long menu, independently of the text and tint.
  await menu.evaluate(el => {
    const stripes = document.createElement('div')
    stripes.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(#111 0 5px,#eee 5px 10px)'
    // The short-screen menu also overlaps the dock. Put the reference just below the plate.
    stripes.style.zIndex = String(Number(getComputedStyle(el.querySelector('.gs-plate')).zIndex) - 1)
    el.before(stripes)
  })
  await page.addStyleTag({ content: '.gs-layer--menu .gs-content { visibility:hidden!important }' })
  const clip = await menu.locator('.gs-plate').boundingBox()
  async function contrast() {
    const image = await page.screenshot({ clip, scale: 'css', path: process.env.SHOTS && process.env.SHOTS + '/menu-' + (++index) + '.png' })
    return page.evaluate(async data => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]))
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      return [[50, 4], [50, bitmap.height / 2 - 20], [50, bitmap.height - 44],
        [5, bitmap.height / 2 - 20], [bitmap.width - 34, bitmap.height / 2 - 20]].map(([x, y]) => {
        const pixels = ctx.getImageData(x, Math.round(y), 18, 40).data
        const values = pixels.filter((_, i) => i % 4 === 1)
        const avg = values.reduce((sum, n) => sum + n, 0) / values.length
        return Math.sqrt(values.reduce((sum, n) => sum + (n - avg) ** 2, 0) / values.length)
      })
    }, image.toString('base64'))
  }
  let index = 0
  const on = await contrast()
  await page.addStyleTag({ content: '.gs-layer--menu :is(.gs-plate,.gs-tint){display:none!important;filter:none!important;backdrop-filter:none!important}' })
  await page.waitForTimeout(150)
  const off = await contrast()
  const retention = on.map((std, i) => std / off[i])
  console.log('top, middle, bottom, left, right', retention)
  assert.ok(off.every(n => n > 80) && retention.every(n => n < .3))
} finally {
  await browser.close()
}
