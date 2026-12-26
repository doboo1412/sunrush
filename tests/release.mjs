// Check the built game through its public controls, with no dev-only state access.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { launchBrowser } from './chrome.mjs'
import { preview } from 'vite'

const results = {}
const { browser } = await launchBrowser()
let server
try {
  await mkdir('test-results', {recursive:true})
  server = await preview({ preview:{ host:'127.0.0.1', port:0 }, logLevel:'error' })
  await check('preview', server.resolvedUrls.local[0], false)
  await check('offline', new URL('../dist/Sunrush.html',import.meta.url).href, true)
  await writeFile('test-results/release.json', JSON.stringify(results, null, 2) + '\n')
} finally {
  await browser.close()
  await server?.close()
}

async function check(name, url, offline) {
  const page = await browser.newPage({ viewport:{width:1512,height:982}, deviceScaleFactor:2, offline })
  page.setDefaultTimeout(12_000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type()==='error') errors.push(msg.text().slice(0,250)) })
  page.on('requestfailed', r => errors.push(r.url().slice(0,160)))
  page.on('response', r => { if (r.status()>=400) errors.push(r.url().slice(0,160)) })
  if (offline) page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  await page.addInitScript(() => {
    const stats = window.soundStats = {decoded:0, loops:0, shots:0}
    const decode = BaseAudioContext.prototype.decodeAudioData
    BaseAudioContext.prototype.decodeAudioData = function (...args) {
      return decode.apply(this,args).then(buffer => {
        if (buffer.duration>0) stats.decoded++
        return buffer
      })
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer && this.context.state==='running') stats[this.loop?'loops':'shots']++
      return start.apply(this,args)
    }
  })
  await page.goto(url,{waitUntil:'networkidle', timeout:30_000})
  const info = await page.evaluate(async () => {
    await document.fonts.ready
    const gl = document.querySelector('#scene').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      debug: Boolean(window.review),
      title:document.querySelector('h1 img').naturalWidth,
      fonts:[...document.fonts].filter(f => f.status==='loaded').map(f=>f.family),
      renderer:gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      width:gl.drawingBufferWidth, height:gl.drawingBufferHeight
    }
  })
  assert.deepEqual(errors,[])
  assert.ok(info.title>0 && info.width>0 && info.height>0 && !info.debug)
  assert.deepEqual(info.fonts.sort(),['Racing','Smile'])
  const shot = tag => page.screenshot({path:'test-results/'+name+'-'+tag+'.jpg', quality:94, scale:'css'})
  await shot('title')
  await page.locator('#start').click()
  await page.keyboard.down('w')
  await page.keyboard.down('Shift')
  await page.waitForFunction(()=>window.soundStats.decoded===10 && window.soundStats.shots>=3)
  await page.waitForFunction(()=>Number(document.querySelector('#rings').textContent)>=7)
  await shot('coast')
  const audio = await page.evaluate(()=>window.soundStats)
  assert.equal(audio.loops,2)
  await page.keyboard.press('m')
  assert.equal(await page.locator('#mute').getAttribute('aria-pressed'),'true')
  await page.keyboard.press('m')
  results[name] = {info,audio}
  if (offline) {
    await page.keyboard.press('r')
    const sample = await page.evaluate(()=>new Promise(resolve=>{
      const times=[], slow=[]
      let previous
      function tick(now){
        if (previous!=null) {
          times.push(now-previous)
          if(now-previous>34) slow.push({time:document.querySelector('#time').textContent, ms:now-previous})
        }
        previous=now
        if(document.querySelector('#game').dataset.mode==='finish' || times.length>25000 || now>130000) {
          times.sort((a,b)=>a-b)
          resolve({ frames:times.length, averageFps:1000*times.length/times.reduce((a,b)=>a+b,0),
            p95FrameMs:times[Math.floor(times.length*.95)],p99FrameMs:times[Math.floor(times.length*.99)],
            maxFrameMs:times.at(-1),over34ms:slow.length,slow:slow.slice(0,10),
            best:Number(localStorage.getItem('sunrush:coast:best')), time:document.querySelector('#finish-time').textContent,
            hits:document.querySelector('#finish-hits').textContent })
          return
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }))
    assert.ok(sample.best>0 && sample.time.length>0)
    await page.reload({waitUntil:'networkidle'})
    assert.ok((await page.locator('#best').innerText()).includes(sample.time),'record survives offline reload')
    results[name].straightRun = sample
  }
  if (!offline) {
    await page.locator('#pause').click()
    await page.locator('#pause-card .menu').click()
  }
  // The production and portable versions must both support a course switch,
  // persist it across reloads, and leave the original time on its own course.
  await page.locator('#choose').click()
  await page.locator('#courses button[data-level="10"]').click()
  assert.equal(await page.locator('#course-name').innerText(),'晴湾大奖赛')
  assert.equal(await page.locator('#best').isVisible(),false)
  await page.reload({waitUntil:'networkidle'})
  assert.equal(await page.locator('#course-distance').innerText(),'3.66 KM')
  await page.locator('#start').click()
  await page.waitForFunction(()=>Number(document.querySelector('#rings').textContent)>=7)
  await shot('grand-prix')
  results[name].grandPrix = await page.locator('#course-name').textContent()
  assert.deepEqual(errors,[])
  console.log(name,results[name])
  await page.close()
}
