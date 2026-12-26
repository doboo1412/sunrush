#!/usr/bin/env node
import assert from 'node:assert/strict'
import { width } from '../src/track.js'
import { launchBrowser } from './chrome.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const defaultRoot = path.resolve(scriptDir, '..')
const options = parseArgs(process.argv.slice(2))

if (options.help) {
  printHelp()
  process.exit(0)
}

const level = Number(process.env.SUNRUSH_LEVEL ?? 0)
if (!Number.isInteger(level) || level < 0 || level > 10) {
  throw new Error('SUNRUSH_LEVEL must be an integer from 0 to 10')
}
const bestKey = level ? `sunrush:level:${level}:best` : 'sunrush:coast:best'
const projectRoot = path.resolve(options.root ?? process.env.BROWSER_TEST_ROOT ?? defaultRoot)
const defaultReport = level ? `test-results/browser-report-level-${level}.json` : 'test-results/browser-report.json'
const outputPath = path.resolve(projectRoot, options.out ?? process.env.BROWSER_TEST_OUT ?? defaultReport)
const screenshotPath = outputPath.replace(/\.json$/i, '') + '-title.png'
const startedAt = new Date().toISOString()
const report = {
  startedAt,
  level,
  root: projectRoot,
  url: null,
  browser: null,
  viewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
  screenshot: screenshotPath,
  checks: {},
  errors: { page: [], console: [], failedRequests: [], badResponses: [], optionalResponses: [] },
}

let server
let browser
let page
let fatal

try {
  let targetUrl = options.url ?? process.env.BROWSER_TEST_URL
  if (targetUrl) {
    targetUrl = addReviewFlag(targetUrl)
  } else {
    const { createServer } = await import('vite')
    server = await createServer({
      root: projectRoot,
      server: { host: '127.0.0.1', port: 0, strictPort: false },
      logLevel: 'error',
    })
    await server.listen()
    targetUrl = addReviewFlag(server.resolvedUrls?.local?.[0] ?? server.resolvedUrls?.network?.[0])
  }

  report.url = targetUrl
  await mkdir(path.dirname(outputPath), { recursive: true })

  const session = await launchBrowser()
  browser = session.browser
  report.browser = session.name

  page = await browser.newPage({ viewport: report.viewport, deviceScaleFactor: report.viewport.deviceScaleFactor })
  page.setDefaultTimeout(10_000)
  page.on('pageerror', error => report.errors.page.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('/favicon.ico')) {
      report.errors.console.push(message.text())
    }
  })
  page.on('requestfailed', request => {
    report.errors.failedRequests.push({ url: request.url(), error: request.failure()?.errorText ?? 'unknown' })
  })
  page.on('response', response => {
    if (response.status() >= 400) {
      const destination = new URL(response.url()).pathname.endsWith('/favicon.ico')
        ? report.errors.optionalResponses
        : report.errors.badResponses
      destination.push({ status: response.status(), url: response.url() })
    }
  })

  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30_000 })
  await page.waitForFunction(() => window.review?.stats?.frames >= 10, null, { timeout: 15_000 })
  assert.equal(await page.locator('#title-card').isVisible(), true, 'title card should be visible at startup')
  if (level) {
    await page.locator('#choose').click()
    await page.locator(`#level-card button[data-level="${level}"]`).click()
    await page.waitForFunction(id => review.stats.state === 'title' && review.track.id === id, level)
  }
  assert.equal(await page.evaluate(() => review.track.id), level)
  await page.screenshot({ path: screenshotPath, fullPage: true })
  report.checks.startScreen = 'passed'

  await page.locator('#start').click()
  assert.equal(await page.locator('#touch').isVisible(), false, 'desktop races keep the keyboard-only layout')
  await page.keyboard.down('w')
  await page.keyboard.down('Shift')
  await page.waitForTimeout(360)
  const initialDrive = await page.evaluate(() => ({ state: review.stats.state, time: review.p.time, speed: review.p.speed, boost: review.p.boost }))
  assert.equal(initialDrive.state, 'race')
  assert.ok(initialDrive.time > 0.2 && initialDrive.speed > 5, 'throttle input should advance and accelerate the player')
  assert.equal(initialDrive.boost, true, 'shift input should activate boost')
  await page.keyboard.press('Space')
  await page.waitForTimeout(160)
  await page.keyboard.press('Space')
  await page.waitForTimeout(90)
  const jumpInput = await page.evaluate(() => ({ y: review.p.y, dashed: review.p.dashed }))
  assert.ok(jumpInput.y > 0.25, 'jump input should lift the player')
  assert.equal(jumpInput.dashed, true, 'second jump input in the air should trigger an air dash')
  report.checks.input = { status: 'passed', initialDrive, jumpInput }

  await page.keyboard.press('p')
  const pausedAt = await page.evaluate(() => ({ state: review.stats.state, time: review.p.time }))
  assert.equal(pausedAt.state, 'pause')
  await page.waitForTimeout(320)
  const frozenAt = await page.evaluate(() => review.p.time)
  assert.equal(frozenAt, pausedAt.time, 'race clock should stop while paused')
  const renderedBeforeResize = await page.evaluate(() => review.world.renderer.info.render.frame)
  await page.setViewportSize({ width: 1100, height: 800 })
  await page.waitForTimeout(240)
  const pausedScreenshot = screenshotPath.replace(/\.png$/i, '-paused-resize.png')
  const resizedPause = await page.evaluate(() => ({
    state: review.stats.state,
    time: review.p.time,
    width: review.world.renderer.domElement.width,
    height: review.world.renderer.domElement.height,
    renderedFrame: review.world.renderer.info.render.frame,
  }))
  await page.screenshot({ path: pausedScreenshot, fullPage: true })
  assert.equal(resizedPause.state, 'pause')
  assert.equal(resizedPause.time, pausedAt.time)
  assert.ok(resizedPause.width > 0 && resizedPause.height > 0, 'canvas should retain a drawable buffer after resizing while paused')
  assert.ok(resizedPause.renderedFrame > renderedBeforeResize, 'canvas should redraw after resizing while paused')
  report.checks.pauseResize = { status: 'passed', screenshot: pausedScreenshot, pausedAt, resizedPause }

  await page.keyboard.press('Escape')
  await page.waitForTimeout(180)
  const resumed = await page.evaluate(() => ({ state: review.stats.state, time: review.p.time }))
  assert.equal(resumed.state, 'race')
  assert.ok(resumed.time > pausedAt.time, 'race clock should resume after unpausing')
  await page.setViewportSize({ width: report.viewport.width, height: report.viewport.height })
  await page.waitForTimeout(250)
  report.gpu = await page.evaluate(() => {
    const gl = review.world.renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return { renderer: gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER), width: gl.drawingBufferWidth, height: gl.drawingBufferHeight }
  })
  await page.keyboard.press('r')
  await page.waitForFunction(() => review.stats.state === 'race' && review.p.time < 0.1, null, { timeout: 3_000 })
  await page.keyboard.up('w')
  await page.keyboard.up('Shift')
  report.checks.resumeAndRestart = { status: 'passed', resumed }

  const race = await page.evaluate(roadHalfWidth => new Promise((resolve, reject) => {
    const { p, world, track } = review
    const rings = p.items.filter(item => item.type === 'ring')
    const airborne = rings.filter(item => item.y > 1.5)
    const pads = p.items.filter(item => item.type === 'pad')
    const springs = p.items.filter(item => item.type === 'spring')
    const hurdles = p.items.filter(item => item.type === 'hit' && item.w >= roadHalfWidth)
    const intervals = []
    const keys = new Set()
    let previousTime
    let previousQuaternion
    let maxCameraTurn = 0
    let minScale = 1
    let worstScreenY = -1
    let bestScreenY = 1
    let peakScreenX = 0
    let targetX = 0
    let lastLap = -1
    const laps = []
    const started = performance.now()

    const key = (code, down) => {
      if (keys.has(code) === down) return
      if (down) keys.add(code)
      else keys.delete(code)
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    }

    function finish(value) {
      for (const code of keys) key(code, false)
      resolve(value)
    }

    function tick(now) {
      if (now - started > 120_000) {
        reject(new Error('Full race exceeded its 120 second wall-clock limit'))
        return
      }
      if (previousTime !== undefined) {
        const delta = now - previousTime
        intervals.push(delta)
        if (!p.done && previousQuaternion && delta > 0) maxCameraTurn = Math.max(maxCameraTurn, world.camera.quaternion.angleTo(previousQuaternion) / delta * 1000)
      }
      key('KeyW', true)
      key('ShiftLeft', true)
      previousTime = now
      previousQuaternion = world.camera.quaternion.clone()
      minScale = Math.min(minScale, review.stats.scale)

      const target = rings.find(item => !item.used && item.s > p.s + 4 && item.s < p.s + 80)
      // Hold the last safe lane when a barrier sits in a gap between ring trails.
      if (target) targetX = target.x
      const steeringError = targetX - p.x - 0.04 * p.dx
      key('KeyD', steeringError > 0.25)
      key('KeyA', steeringError < -0.25)
      const obstacle = hurdles.some(item => item.s > p.s && item.s - p.s < p.speed * 0.32)
      const springDash = p.spring && !p.dashed && p.y >= 1
      if (springDash || (p.y === 0 && !p.stun && obstacle)) {
        key('Space', true)
        key('Space', false)
      }

      const projection = p.done ? { x: 0, y: 0 } : track.sample(p.s).at(p.x, p.y + 1).project(world.camera)
      worstScreenY = Math.max(worstScreenY, projection.y)
      bestScreenY = Math.min(bestScreenY, projection.y)
      peakScreenX = Math.max(peakScreenX, Math.abs(projection.x))
      const currentLap = Math.floor(p.s / 500)
      if (currentLap !== lastLap) {
        lastLap = currentLap
        laps.push({ s: Math.round(p.s), time: Math.round(p.time), rings: p.rings, hits: p.hits, scale: review.stats.scale })
      }
      if (p.done) {
        intervals.sort((a, b) => a - b)
        const at = percentile => intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * percentile))]
        finish({
          level: track.id,
          name: track.level.name,
          distance: track.finish,
          duration: p.time,
          splits: p.splits,
          rings: p.rings,
          availableRings: rings.length,
          hits: p.hits,
          hitPositions: p.items.filter(item => item.type === 'hit' && item.used).map(item => item.s),
          boosts: pads.filter(item => item.used).length,
          availableBoosts: pads.length,
          springs: springs.filter(item => item.used).length,
          availableSprings: springs.length,
          airborneRings: airborne.filter(item => item.used).length,
          availableAirborneRings: airborne.length,
          frames: intervals.length,
          averageFps: intervals.length * 1000 / intervals.reduce((sum, interval) => sum + interval, 0),
          p95FrameMs: at(0.95),
          p99FrameMs: at(0.99),
          slowFramesOver34Ms: intervals.filter(interval => interval > 34).length,
          maxFrameMs: intervals.at(-1),
          minScale,
          maxCameraTurnRadiansPerSecond: maxCameraTurn,
          peakScreenX,
          worstScreenY,
          bestScreenY,
          laps,
        })
        return
      }
      requestAnimationFrame(tick)
    }

    requestAnimationFrame(tick)
  }), width)
  report.checks.fullRace = { status: 'failed', ...race }
  assert.equal(race.level, level, 'restart should keep the chosen course')
  assert.ok(race.duration > 0, 'race should finish')
  assert.equal(race.hits, 0, 'automated line should clear all obstacles')
  const minimum = level ? Math.ceil(race.availableRings * .95) : 300
  assert.ok(race.rings >= minimum, `expected at least ${minimum} of ${race.availableRings} rings, collected ${race.rings}`)
  assert.equal(race.springs, level ? race.availableSprings : 4, 'follow all aerial ring trails')
  assert.equal(race.airborneRings, level ? race.availableAirborneRings : 44, 'collect every aerial ring')
  assert.equal(race.splits.length, 2, 'pass both timing gates')
  assert.ok(race.frames > 100, 'frame sample should cover the full race')
  report.checks.fullRace.status = 'passed'

  const record = await page.evaluate(key => ({
    time: Number(localStorage.getItem(key)),
    splits: JSON.parse(localStorage.getItem(key + ':splits')),
  }), bestKey)
  assert.equal(record.time, race.duration, `save best time to ${bestKey}`)
  assert.deepEqual(record.splits, { time: race.duration, gates: race.splits }, 'save splits for the selected level')
  report.checks.record = { status: 'passed', bestKey, ...record }

  await page.waitForTimeout(300)
  await page.screenshot({path: screenshotPath.replace('-title.png','-finish.png')})
  await page.locator('#again').click()
  const restartedAfterFinish = await page.evaluate(() => ({ level: review.track.id, state: review.stats.state, time: review.p.time, progress: review.p.s }))
  assert.equal(restartedAfterFinish.level, level, 'replay should keep the chosen course')
  assert.equal(restartedAfterFinish.state, 'race')
  assert.ok(restartedAfterFinish.time < 0.1 && restartedAfterFinish.progress < 0.5, 'finish screen replay should reset the course')
  report.checks.finishAndReplay = { status: 'passed', restartedAfterFinish }

  assert.deepEqual(report.errors.page, [], 'page should not throw uncaught exceptions')
  assert.deepEqual(report.errors.failedRequests, [], 'all requested resources should load')
  assert.deepEqual(report.errors.badResponses, [], 'all required resources should return successful HTTP responses')
  assert.deepEqual(report.errors.console, [], 'browser console should be free of errors')
  report.checks.resources = 'passed'
  report.status = 'passed'
} catch (error) {
  fatal = error
  report.status = 'failed'
  report.failure = { message: error.message, stack: error.stack }
} finally {
  if (page) {
    try {
      await page.keyboard.up('w')
      await page.keyboard.up('Shift')
      await page.keyboard.up('KeyA')
      await page.keyboard.up('KeyD')
    } catch {}
  }
  if (browser) await browser.close().catch(() => {})
  if (server) await server.close().catch(() => {})
  report.finishedAt = new Date().toISOString()
  await mkdir(path.dirname(outputPath), { recursive: true }).catch(() => {})
  await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n').catch(error => {
    process.stderr.write(`Could not write browser report: ${error.message}\n`)
  })
}

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
if (fatal) process.exitCode = 1

function addReviewFlag(input) {
  const url = new URL(input)
  url.searchParams.set('review', '')
  return url.toString()
}

function parseArgs(args) {
  const parsed = {}
  for (let index = 0; index < args.length; index++) {
    const argument = args[index]
    if (argument === '--help' || argument === '-h') parsed.help = true
    else if (['--url', '--root', '--out'].includes(argument)) {
      const value = args[++index]
      if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value`)
      parsed[argument.slice(2)] = value
    } else {
      throw new Error(`Unknown option: ${argument}`)
    }
  }
  return parsed
}

function printHelp() {
  process.stdout.write(`Usage: SUNRUSH_LEVEL=10 node tests/browser.mjs [options]\n\nSUNRUSH_LEVEL selects a course from 0 to 10 and defaults to 0.\n\nOptions:\n  --url <url>   Reuse a running app and append ?review\n  --root <dir>  Project root used for a temporary Vite server\n  --out <file>  JSON report path, relative to the project root by default\n  --help        Show this help\n\nEnvironment equivalents: BROWSER_TEST_URL, BROWSER_TEST_ROOT, BROWSER_TEST_OUT\n`)
}
