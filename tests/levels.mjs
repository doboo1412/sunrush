#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { launchBrowser } from './chrome.mjs'
import { levels as catalog } from '../src/levels.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, 'test-results', 'levels')
const levels = Array.from({ length: 11 }, (_, id) => id)
const option = id => `#level-card button[data-level="${id}"]`
const report = { courses: [], records: {}, touch: [], errors: [] }
const server = await createServer({
  root,
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  logLevel: 'error',
})
let browser, page, url, records
try {
  await mkdir(output, { recursive: true })
  await server.listen()
  const base = server.resolvedUrls?.local?.[0] ?? server.resolvedUrls?.network?.[0]
  url = new URL('?review=1', base).href
  const session = await launchBrowser()
  browser = session.browser
  report.browser = session.name
  await desktop()
  await mobile('portrait', 390, 844)
  await mobile('landscape', 844, 390)
  assert.deepEqual(report.errors, [], 'browser and resource errors')
  report.status = 'passed'
} catch (error) {
  report.status = 'failed'
  report.failure = error.stack
  if (page) await shot('failure').catch(() => {})
  throw error
} finally {
  await browser?.close()
  await server.close()
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
}

async function open(width, height, touch = false) {
  // New pages have isolated storage. Keep desktop records in the report even
  // if a later mobile check fails.
  records = touch ? {} : report.records
  page = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch,
  })
  page.setDefaultTimeout(15_000)
  page.on('pageerror', error => report.errors.push(error.message))
  page.on('console', msg => {
    if (msg.type() === 'error') report.errors.push(msg.text().slice(0, 300))
  })
  page.on('requestfailed', req => report.errors.push(req.url().slice(0, 160)))
  page.on('response', res => {
    if (res.status() >= 400) report.errors.push(`${res.status()} ${res.url().slice(0, 160)}`)
  })
  await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 })
  await ready(0)
}

function shot(name) {
  return page.screenshot({ path: path.join(output, name + '.jpg'), quality: 94, scale: 'css' })
}

async function ready(id) {
  await page.waitForFunction(() => window.review?.stats?.frames >= 10)
  await title(id)
}

async function title(id) {
  await page.waitForFunction(level => review.stats.state === 'title' && +review.track.id === level, id)
  assert.ok(await page.locator('#title-card').isVisible(), `level ${id} title`)
  assert.equal(await page.locator('#level-card').isVisible(), false)
  assert.equal(await page.evaluate(() => review.p.time), 0, 'title resets race clock')
  const expected = records[id]
  assert.equal(await page.locator('#best').isVisible(), !!expected, `record visibility on level ${id}`)
  if (expected) assert.ok((await page.locator('#best').innerText()).includes(expected), `record on level ${id}`)
}

async function press(selector, touch = false) {
  const button = page.locator(selector)
  if (!touch) return button.click()
  const bounds = await button.boundingBox()
  assert.ok(bounds, `${selector} has a touch target`)
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2
  const hit = await page.evaluate(({ x, y, selector }) =>
    document.elementFromPoint(x, y)?.closest('button')?.matches(selector), { x, y, selector })
  assert.ok(hit, `${selector} is reachable at ${x},${y}`)
  await page.touchscreen.tap(x, y)
}

async function picker(touch = false) {
  await press('#choose', touch)
  await page.waitForFunction(() => {
    const card = getComputedStyle(document.querySelector('#level-card'))
    return card.visibility === 'visible' && Number(card.opacity) > .99
  })
  const choices = await page.locator('#level-card button[data-level]').evaluateAll(buttons =>
    buttons.map(button => ({ id: Number(button.dataset.level), label: button.innerText })))
  assert.deepEqual(choices.map(c => c.id).sort((a, b) => a - b), levels,
    'picker contains the original course and ten new levels')
  for (const { id, label } of choices) {
    assert.ok(label.includes(catalog[id].name), `level ${id} label matches its route`)
  }
}

async function running(id) {
  await page.waitForFunction(level => review.stats.state === 'race' && +review.track.id === level &&
    review.p.time > .68 && review.p.speed > 0 && review.p.s > 0, id)
  const run = await page.evaluate(() => {
    const { p, track, race, world } = review
    const renderer = world.renderer
    return {
      id: +track.id, name: track.level.name, metres: Math.round(track.finish),
      rings: p.items.filter(i => i.type === 'ring').length,
      samePlayer: p === race.p, time: p.time, hits: p.hits, rendered: renderer.info.render.triangles,
      ready: !p.done && renderer.domElement === document.querySelector('#scene') && !renderer.getContext().isContextLost(),
    }
  })
  assert.equal(run.name, catalog[id].name, `loaded route for level ${id}`)
  assert.ok(run.samePlayer && run.ready && run.rendered > 0, `live player and rendered scene on level ${id}`)
  assert.ok(run.time < 5 && run.metres > 0 && run.rings > 0 && run.hits === 0, `fresh start on level ${id}`)
  return run
}

async function pauseAndReturn(id, touch = false) {
  await press('#pause', touch)
  await page.waitForFunction(() => review.stats.state === 'pause')
  const time = await page.evaluate(() => review.p.time)
  await page.waitForTimeout(120)
  assert.equal(await page.evaluate(() => review.p.time), time, 'paused clock stays frozen')
  await press('#pause-card .menu', touch)
  await title(id)
}

// Skip the middle of the run. The game itself must cross the line and save the record.
async function finish(id, seconds) {
  await page.evaluate(time => {
    Object.assign(review.p, { s: review.track.finish - 5, speed: 42, time })
  }, seconds)
  await page.waitForFunction(() => review.stats.state === 'finish' && review.p.done)
  const clock = await page.locator('#finish-time').innerText()
  assert.match(clock, /^\d{2}:\d{2}\.\d{2}$/)
  assert.match(await page.locator('#record').innerText(), /新纪录/, `first record on level ${id}`)
  const total = await page.evaluate(() => review.p.items.filter(i => i.type === 'ring').length)
  assert.equal(Number((await page.locator('#finish-rings').innerText()).split('/')[1]), total)
  records[id] = clock
}

async function desktop() {
  await open(1440, 900)
  for (const id of [...levels.slice(1), 0]) {
    await picker()
    if (id === 1) await shot('picker')
    await press(option(id))
    await title(id)
    await press('#start')
    report.courses.push(await running(id))
    await shot('start-' + String(id).padStart(2, '0'))
    if (id === 1) {
      await finish(1, 48)
      await press('#next')
      await running(2)
      // A slower run on another course must still set its first record.
      await finish(2, 65)
      assert.notEqual(records[1], records[2])
      await press('#finish-card .menu')
      await title(2)
      await page.reload({ waitUntil: 'networkidle' })
      await ready(2)
      await picker()
      await shot('picker-records')
      await press(option(1))
      await title(1)
    } else {
      await pauseAndReturn(id)
    }
  }
  await page.close()
}

// Use actual touch movement to reveal clipped choices. Locator clicks would
// scroll on our behalf and pass even when touch-action prevents a swipe.
async function reveal(id) {
  const client = await page.context().newCDPSession(page)
  try {
    for (let attempt = 0; attempt <= 8; attempt++) {
      const swipe = await page.locator(option(id)).evaluate(button => {
        const box = button.getBoundingClientRect()
        const x = box.left + box.width / 2, y = box.top + box.height / 2
        if (document.elementFromPoint(x, y)?.closest('button') === button) return null
        let top = 0, bottom = innerHeight
        for (let el = button.parentElement; el; el = el.parentElement) {
          if (getComputedStyle(el).overflowY === 'visible') continue
          const r = el.getBoundingClientRect()
          top = Math.max(top, r.top)
          bottom = Math.min(bottom, r.bottom)
        }
        const low = top + (bottom - top) * .8, high = top + (bottom - top) * .2
        return y > (top + bottom) / 2 ? { x, from: low, to: high } : { x, from: high, to: low }
      })
      if (!swipe) return attempt
      const { x, from, to } = swipe
      for (let i = 0; i <= 8; i++) {
        await client.send('Input.dispatchTouchEvent', {
          type: i === 0 ? 'touchStart' : 'touchMove',
          touchPoints: [{ x, y: from + (to - from) * i / 8, id: 1 }],
        })
        await page.waitForTimeout(20)
      }
      await page.waitForTimeout(90)
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(160)
    }
    assert.fail(`level ${id} could not be reached by touch scrolling`)
  } finally {
    await client.detach()
  }
}

async function mobile(name, width, height) {
  await open(width, height, true)
  await picker(true)
  await shot('picker-' + name)
  const order = await page.locator('#level-card button[data-level]').evaluateAll(buttons =>
    buttons.map(button => +button.dataset.level))
  let swipes = 0
  for (const id of order) swipes += await reveal(id)
  await shot('picker-' + name + '-end')
  swipes += await reveal(10)
  await press(option(10), true)
  await title(10)
  await press('#start', true)
  await running(10)
  await pauseAndReturn(10, true)
  await picker(true)
  swipes += await reveal(1)
  await press(option(1), true)
  await title(1)
  report.touch.push({ name, width, height, swipes })
  await page.close()
}
