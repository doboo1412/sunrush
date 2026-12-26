#!/usr/bin/env node
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { launchBrowser } from './chrome.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({
  root,
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  logLevel: 'error',
})
let browser
try {
  await server.listen()
  const base = server.resolvedUrls?.local?.[0] ?? server.resolvedUrls?.network?.[0]
  const session = await launchBrowser()
  browser = session.browser

  async function tap(page, locator) {
    const box = await locator.boundingBox()
    assert.ok(box, 'touch target should have a visible bounding box')
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  }

  function point(box, id, offset = 0) {
    return { x: box.x + box.width / 2 + offset, y: box.y + box.height / 2, id }
  }

  async function checkOrientation(name, width, height) {
    const errors = []
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.goto(`${base}?review=1`, { waitUntil: 'networkidle' })
    await page.waitForFunction(() => window.review?.stats?.frames >= 10)

    assert.equal(await page.locator('#title-card').isVisible(), true, `${name}: title is visible`)
    const layout = await page.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      touchDisplay: getComputedStyle(document.querySelector('#touch')).display,
      start: (() => {
        const r = document.querySelector('#start').getBoundingClientRect()
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      })(),
    }))
    assert.ok(layout.scrollWidth <= layout.width + 1, `${name}: no horizontal overflow`)
    assert.ok(layout.start.left >= 0 && layout.start.top >= 0 && layout.start.right <= width && layout.start.bottom <= height,
      `${name}: start button fits viewport`)
    assert.equal(layout.touchDisplay, 'none', `${name}: touch controls hidden on title`)

    await tap(page, page.locator('#start'))
    await page.waitForFunction(() => review.stats.state === 'race')
    assert.equal(await page.locator('#touch').evaluate(el => getComputedStyle(el).display), 'flex', `${name}: touch controls visible in race`)
    const joystick = page.locator('#steering-pad')
    const joystickBox = await joystick.boundingBox()
    assert.ok(joystickBox && joystickBox.width >= 120 && joystickBox.height >= 120,
      `${name}: virtual steering pad is large enough`)
    const boostBox = await page.locator('[data-key="ShiftLeft"]').boundingBox()
    const jumpBox = await page.locator('[data-key="Space"]').boundingBox()
    assert.equal(await page.locator('#touch button').count(), 2, `${name}: only action buttons remain`)
    for (const control of [joystickBox, boostBox, jumpBox]) {
      assert.ok(control.width >= 50 && control.height >= 50, `${name}: touch targets are large enough`)
      assert.ok(control.x >= 0 && control.y >= 0 && control.x + control.width <= width && control.y + control.height <= height,
        `${name}: touch target fits viewport`)
    }
    assert.ok(joystickBox.x + joystickBox.width < boostBox.x && boostBox.x + boostBox.width < jumpBox.x,
      `${name}: touch targets do not overlap`)
    for (const [upper, lower] of [['.score', '.meter'], ['#tools', '.speed']]) {
      const top = await page.locator(upper).boundingBox()
      const hud = await page.locator(lower).boundingBox()
      assert.ok(hud.y > top.y + top.height && hud.y + hud.height < joystickBox.y,
        `${name}: ${lower} fits between upper HUD and controls`)
    }

    // Send concurrent fingers through one session so Chrome owns pointer capture and release.
    const client = await context.newCDPSession(page)
    const touch = (type, ...touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
    const stick = offset => point(joystickBox, 1, offset)
    const boost = point(boostBox, 2)
    const jump = point(jumpBox, 3)
    const initial = await page.evaluate(() => ({ x: review.p.x, charge: review.p.charge }))
    await touch('touchStart', stick(2), boost)
    await page.waitForFunction(charge => review.p.boost && review.p.charge < charge, initial.charge, { timeout: 1500 })
    const boosting = await page.evaluate(() => ({ steer: review.p.steer, charge: review.p.charge }))
    assert.equal(boosting.steer, 0, `${name}: small center offsets do not steer`)
    await touch('touchMove', stick(16), boost)
    await page.waitForTimeout(180)
    const steered = await page.evaluate(() => ({ x: review.p.x, steer: review.p.steer, boost: review.p.boost }))
    assert.ok(steered.steer > .2 && steered.steer < .65, `${name}: partial travel gives analog steering`)
    assert.equal(steered.boost, true, `${name}: simultaneous steering and boost`)
    assert.ok(steered.x > initial.x + .12, `${name}: right touch changes lane position`)
    await touch('touchEnd', boost)
    await touch('touchMove', stick(joystickBox.width))
    await page.waitForFunction(() => !review.p.boost && review.p.steer > .95, null, { timeout: 1500 })
    const thumb = await page.locator('#steering-thumb').boundingBox()
    assert.ok(thumb.x + thumb.width <= joystickBox.x + joystickBox.width,
      `${name}: captured drag beyond pad stops at rim`)
    await touch('touchEnd')
    assert.equal(await joystick.evaluate(el => el.classList.contains('active')), false,
      `${name}: released joystick clears active state`)
    await page.waitForFunction(() => Math.abs(review.p.steer) < .05, null, { timeout: 1500 })
    const centered = await page.locator('#steering-thumb').boundingBox()
    assert.ok(Math.abs(point(centered, 1).x - stick(0).x) < 1, `${name}: released thumb returns to center`)

    const beforeLeft = await page.evaluate(() => review.p.x)
    await touch('touchStart', stick(0))
    await touch('touchMove', stick(-26))
    await touch('touchStart', stick(-26), jump)
    await touch('touchEnd', jump)
    await page.waitForFunction(() => review.p.y > 1 && review.p.steer < -.45, null, { timeout: 1500 })
    const airborne = await page.evaluate(() => ({ y: review.p.y, steer: review.p.steer, x: review.p.x }))
    assert.ok(airborne.x < beforeLeft - .12, `${name}: left touch changes lane position during jump`)
    await touch('touchStart', stick(-26), jump)
    await page.waitForFunction(() => review.p.dashed, null, { timeout: 1500 })
    await touch('touchCancel')
    await page.waitForFunction(() => Math.abs(review.p.steer) < .05, null, { timeout: 1500 })
    assert.equal(await page.locator('#touch .active, #touch .pressed').count(), 0, `${name}: cancel clears both fingers`)

    await touch('touchStart', stick(-26), boost)
    await page.waitForFunction(() => review.p.boost && review.p.steer < -.4, null, { timeout: 1500 })
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    assert.equal(await page.locator('#touch .active, #touch .pressed').count(), 0, `${name}: focus loss clears input`)
    await touch('touchEnd')
    await tap(page, page.locator('#resume'))
    await page.waitForFunction(() => !review.p.boost && Math.abs(review.p.steer) < .05, null, { timeout: 1500 })

    const pause = page.locator('#pause')
    const pauseFinger = point(await pause.boundingBox(), 4)
    await touch('touchStart', stick(25))
    await touch('touchStart', stick(25), pauseFinger)
    await touch('touchEnd', pauseFinger)
    await page.waitForFunction(() => review.stats.state === 'pause', null, { timeout: 1500 })
    assert.equal(await joystick.evaluate(el => el.classList.contains('active')), false,
      `${name}: second finger can pause and clear held steering`)
    await touch('touchEnd')
    await client.detach()
    const pausedTime = await page.evaluate(() => review.p.time)
    await page.waitForTimeout(180)
    assert.equal(await page.evaluate(() => review.p.time), pausedTime, `${name}: pause freezes race clock`)
    assert.equal(await page.locator('#pause-card').isVisible(), true, `${name}: pause card is visible`)
    const pauseButtons = await page.locator('#pause-card button').evaluateAll(elements => elements.map(el => {
      const r = el.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    }))
    assert.ok(pauseButtons.length >= 3, `${name}: pause actions are present`)
    for (const button of pauseButtons) {
      assert.ok(button.left >= 0 && button.top >= 0 && button.right <= width && button.bottom <= height,
        `${name}: pause action fits viewport`)
    }

    const mute = page.locator('#mute')
    await tap(page, mute)
    assert.equal(await mute.getAttribute('aria-pressed'), 'true', `${name}: mute toggles on`)
    await tap(page, mute)
    assert.equal(await mute.getAttribute('aria-pressed'), 'false', `${name}: mute toggles off`)

    await tap(page, page.locator('#resume'))
    await page.waitForFunction(() => review.stats.state === 'race')
    await tap(page, pause)
    await page.waitForFunction(() => review.stats.state === 'pause')
    await tap(page, page.locator('#pause-card .menu'))
    await page.waitForFunction(() => review.stats.state === 'title')
    assert.equal(await page.locator('#title-card').isVisible(), true, `${name}: return home shows title`)
    assert.deepEqual(errors, [], `${name}: no page or console errors`)
    await context.close()
    return { name, layout, initial, steered, airborne, boosting }
  }

  const orientations = [
    await checkOrientation('portrait', 390, 844),
    await checkOrientation('landscape', 844, 390),
    await checkOrientation('small portrait', 320, 568),
    await checkOrientation('small landscape', 568, 320),
  ]
  console.log(JSON.stringify({ status: 'passed', browser: session.name, orientations }, null, 2))
} finally {
  if (browser) await browser.close()
  await server.close()
}
