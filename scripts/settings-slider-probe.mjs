// Local probe page only. No user profile, remote login or native notification delivery.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'msedge' })
const url = (process.env.PROBE_URL || 'http://127.0.0.1:5199') + '/probe.html?sidebar=1&page='
try {
  for (const [platform, width, height] of [['desktop', 1120, 760], ['web', 390, 844], ['android', 360, 740], ['reduced', 360, 740]]) {
    if (process.env.PLATFORM_ONLY && process.env.PLATFORM_ONLY !== platform) continue
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600,
      colorScheme: platform === 'web' ? 'light' : 'dark', reducedMotion: platform === 'reduced' ? 'reduce' : 'no-preference' })
    page.setDefaultNavigationTimeout(35000)
    page.setDefaultTimeout(10000)
    const origin = new URL(url).origin
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    const errors = []
    page.on('pageerror', error => { errors.push(error.message); console.error(error.message.slice(0, 180)) })
    const button = name => page.getByRole('button', { name, exact: true })
    const slider = name => page.getByRole('slider', { name, exact: true })
    async function checkSelection(selector) {
      const region = page.locator(selector)
      await region.evaluate(async el => {
        // The highlight is a pseudo-element. Include it even when switching
        // rapidly reverses the transition that was previously running.
        await new Promise(requestAnimationFrame)
        const transitions = el.getAnimations({ subtree: true }).filter(a => a.transitionProperty === 'transform')
        await Promise.all(transitions.map(animation => animation.finished.catch(() => {})))
        await new Promise(requestAnimationFrame)
      })
      const delta = await region.evaluate(el => {
        const indicator = getComputedStyle(el, '::before')
        const matrix = new DOMMatrix(indicator.transform)
        const first = el.querySelector('button')
        const current = el.querySelector('button[aria-pressed=true],button[aria-current]')
        return Math.max(Math.abs(current.offsetLeft - first.offsetLeft - matrix.e),
          Math.abs(current.offsetTop - first.offsetTop - matrix.f))
      })
      assert.ok(delta < 1.1, selector + ' selection offset ' + delta)
    }
    const shot = async name => {
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + platform + '-' + name + '.png' })
    }
    await page.goto(url + 'mine')
    await page.evaluate(async android => {
      await import('/src/styles/page-glass.css')
      document.documentElement.setAttribute('data-web-glass', '')
      document.documentElement.setAttribute('data-page-glass', '')
      if (android) {
        window.Capacitor.isNativePlatform = () => true
        window.Capacitor.getPlatform = () => 'android'
      }
    }, platform === 'android' || platform === 'reduced')
    if (platform === 'desktop') {
      const toggle = page.getByRole('switch', { name: '金钱系统' })
      for (const enabled of [true, false]) {
        await toggle.click()
        const steps = await toggle.locator('.mine-switch-knob').evaluate(async knob => {
          const samples = []
          do {
            await new Promise(requestAnimationFrame)
            samples.push(new DOMMatrix(getComputedStyle(knob).transform).e)
          } while (knob.getAnimations().some(animation => animation.playState === 'running'))
          return samples
        })
        assert.ok(steps.every((x, i) => x >= 0 && x <= 20 && (!i || (enabled ? x >= steps[i-1] : x <= steps[i-1]))))
        assert.equal(steps.at(-1), enabled ? 20 : 0)
      }
    }
    await button('设置').click()
    await page.waitForTimeout(700)
    await shot('open')
    if (platform === 'web') await button('显示设置').click()
    if (platform === 'desktop' && process.env.WALLPAPER) {
      await page.locator('.wallpaper-library input').setInputFiles(process.env.WALLPAPER)
      await page.locator('.wallpaper-library [aria-pressed=true]:nth-child(5)').waitFor()
    } else await button('潮汐').click()
    for (const mode of ['居中', '拉伸', '覆盖']) await button(mode).click()
    await checkSelection('.settings-fields .settings-segments')
    await slider('水平位置').press('ArrowRight')
    await shot('wallpaper')
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quadrant-wallpaper-layout-v1')).x), 1)
    await button('液态玻璃').click()
    await page.waitForTimeout(300)
    await checkSelection('.settings-tabs')
    await button('Prominent').click()
    await checkSelection('.glass-modes')
    await button('Standard').click()
    await checkSelection('.glass-modes')
    await shot('glass')
    const geometry = await page.locator('.settings-frame').evaluate(frame => {
      const r = frame.getBoundingClientRect()
      const pane = frame.querySelector('.settings-pane')
      return { x: r.x, y: r.y, w: r.width, h: r.height, overflow: pane.scrollWidth - pane.clientWidth, dual: !!frame.querySelector('nav') }
    })
    console.log(platform, geometry)
    assert.equal(geometry.dual, platform !== 'web')
    assert.ok(geometry.x >= 0 && geometry.y >= 0 && geometry.x + geometry.w <= width + 1 && geometry.y + geometry.h <= height + 1)
    assert.ok(geometry.overflow <= 1)
    assert.ok(await page.locator('.settings-fields').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    const n = slider('位移强度')
    const rail = page.locator('.settings-slider .value-slider').first()
    await rail.scrollIntoViewIfNeeded()
    const box = await rail.boundingBox()
    assert.ok(box.height >= 44)
    const y = box.y + box.height / 2
    const x = ratio => box.x + box.width * ratio
    await page.mouse.click(x(.25), y)
    assert.ok(Math.abs(Number(await n.getAttribute('aria-valuenow')) - 50) <= 1)
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('quadrant-glass-v1')).displacementScale)
    const initial = await saved()
    const snapshot = () => rail.evaluate(el => {
      const rect = name => el.querySelector(name).getBoundingClientRect()
      const center = name => rect(name).x + rect(name).width / 2
      return {
        hit: center('.value-thumb'), fill: rect('.value-fill').right,
        tip: center('.value-tip'), text: el.querySelector('.value-tip').textContent,
        visual: center('.value-knob'), width: rect('.value-knob').width, height: rect('.value-knob').height
      }
    })
    await page.waitForTimeout(300)
    await page.mouse.down()
    await page.waitForTimeout(170)
    const held = await snapshot()
    assert.ok(platform === 'reduced' ? held.width === 22 : held.width > held.height && held.height > 22)
    const offsets = []
    for (const ratio of [.3, .75, .32, .95, .1, 0, 1, .97]) {
      await page.mouse.move(x(ratio), y, { steps: 4 })
      const now = Number(await n.getAttribute('aria-valuenow'))
      assert.ok(Math.abs(now - ratio * 200) <= 1, String(now))
      const state = await snapshot()
      assert.ok(Math.abs(state.hit - x(ratio)) < 2 && Math.abs(state.hit - state.fill) < 1)
      assert.ok(state.visual >= x(0) - .1 && state.visual <= x(1) + .1)
      assert.equal(state.text, String(now))
      const expectedTip = Math.min(x(1) - 28, Math.max(x(0) + 28, state.visual))
      assert.ok(Math.abs(state.tip - expectedTip) < 1, JSON.stringify(state))
      offsets.push(state.visual - state.hit)
    }
    if (platform === 'reduced') assert.ok(offsets.every(n => Math.abs(n) < .1))
    else assert.ok(Math.min(...offsets) < -1 && Math.max(...offsets) > 1)
    assert.equal(await saved(), initial)
    await page.mouse.up()
    await page.mouse.move(2, 2)
    await page.waitForTimeout(330)
    const settled = await snapshot()
    assert.ok(Math.abs(settled.visual - settled.hit) < .25 && Math.abs(settled.width - 22) < .25)
    assert.ok(Math.abs(await saved() - 194) <= 1)
    if (platform === 'desktop') {
      const cdp = await page.context().newCDPSession(page)
      for (const [type, ratio] of [['mousePressed', .7], ['mouseMoved', .4], ['mouseReleased', .4]]) {
        await cdp.send('Input.dispatchMouseEvent', {
          type, x: x(ratio), y, pointerType: 'pen', button: 'left', buttons: type === 'mouseReleased' ? 0 : 1
        })
      }
      assert.ok(Math.abs(await saved() - 80) <= 1)
    }
    await n.press('End')
    assert.equal(await saved(), 200)
    await n.press('Home')
    await n.press('ArrowRight')
    assert.equal(await saved(), 1)
    const blur = slider('模糊量')
    await blur.press('Home')
    await blur.press('ArrowRight')
    assert.equal(await blur.getAttribute('aria-valuenow'), '0.01')
    if (width < 600) {
      const cdp = await page.context().newCDPSession(page)
      async function swipe(from, to, rise) {
        const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
          type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }]
        })
        await send('touchStart', x(from), y)
        for (let i = 1; i <= 9; i++) await send('touchMove', x(from + (to - from) * i / 9), y - rise * i / 9)
        await send('touchEnd')
        await page.waitForTimeout(350)
      }
      await swipe(.15, .8, 2)
      const dragged = await saved()
      assert.ok(Math.abs(dragged - 160) <= 1, String(dragged))
      await swipe(.32, .32, 120)
      assert.equal(await saved(), dragged)
      assert.equal(Number(await n.getAttribute('aria-valuenow')), dragged)
      assert.ok(await page.locator('.settings-fields').evaluate(el => el.scrollTop > 0))
    }
    await button('降级').click()
    await page.waitForTimeout(350)
    await checkSelection('[aria-label=渲染引擎]')
    assert.equal(await n.getAttribute('aria-disabled'), 'true')
    await shot('bottom')
    await button('自动').click()
    await button('恢复默认').click()
    assert.equal(await saved(), 118)
    for (const tab of ['同步状态', '通知设置', '关于象限']) {
      if (platform === 'web') await button('返回设置').click()
      await button(tab).click()
      await page.getByRole('region', { name: tab }).waitFor()
      if (platform !== 'web') await checkSelection('.settings-nav')
      if (tab === '通知设置') await shot('notifications')
    }
    await button('完成').click()
    await page.locator('.settings-frame').waitFor({ state: 'detached' })
    await page.goto(url + 'review')
    await page.evaluate(async () => (await import('/src/lib/desktopWallpaper.ts')).restoreDesktopWallpaper())
    assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-desktop-wallpaper')), true)
    const completion = slider('计划完成度')
    await completion.waitFor()
    await page.waitForTimeout(450)
    const track = await page.locator('.review-slider-row .value-slider').first().boundingBox()
    assert.ok(track.height >= 44)
    const px = track.x + track.width * .6
    const py = track.y + track.height / 2
    if (width < 600) await page.touchscreen.tap(px, py)
    else await page.mouse.click(px, py)
    assert.equal(await completion.getAttribute('aria-valuenow'), '6')
    await completion.press('ArrowRight')
    assert.equal(await completion.getAttribute('aria-valuetext'), '70%')
    await slider('计划完成质量').press('End')
    await slider('压力指数').press('ArrowRight')
    await button('保存草稿').click()
    assert.deepEqual(await page.evaluate(async () => (await import('/src/state/appStore.ts')).useAppStore.getState().reviewDraft),
      { completion: 7, quality: 10, stress: 1, text: '' })
    await page.waitForTimeout(300)
    await shot('review')
    assert.deepEqual(errors, [])
    console.log(platform, 'PASS')
    await page.close()
  }
} finally { await browser.close() }
