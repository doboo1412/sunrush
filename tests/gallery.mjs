// Render deterministic inspection shots with the real chase camera. No time
// trial is saved. Use browser.mjs for uninterrupted frame measurements.
import {launchBrowser} from './chrome.mjs'
import {mkdir} from 'node:fs/promises'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'})
const {browser}=await launchBrowser()
const folder='test-results/gallery'
await mkdir(folder,{recursive:true})
try{
  await server.listen()
  const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,140))})
  await page.goto(server.resolvedUrls.local[0]+'?review',{waitUntil:'networkidle'})
  const snap=name=>page.screenshot({path:folder+'/'+name+'.jpg',quality:95,scale:'css'})
  await snap('title')
  await page.addStyleTag({content:'.guide,#hud,#tools,#toast,#flash{display:none!important}'})
  await page.keyboard.press('l')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>review.track.id===2)
  await page.keyboard.press('l')
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>review.stats.state==='title')
  const shots=[[],[30,178,537,1040],[23,103,349,1300],[14,276,735,859,943,1120],[108,162,185,605,865],
    [4,32,147,207,685,956,1800,1880,2293],[24,402,857,1528],[2,126,193,346,462,738,944],[230,787,1060,1256,1568,1940],[20,218,479,1105,2580],[4,15,160,1188,2520,2539,2560,3396]]
  for(const id of [1,2,3,4,5,6,7,8,9,10,0]){
    const prefix=String(id).padStart(2,'0')
    await page.locator('#choose').click()
    await page.locator('[data-level="'+id+'"]').click()
    await page.waitForFunction(id=>review.track.id===id&&review.stats.state==='title',id)
    await page.waitForTimeout(265)
    await snap('title-'+prefix)
    if(id===0)break
    await page.locator('#start').click()
    await page.waitForTimeout(300)
    for(const s of shots[id]){
      await page.evaluate(s=>{
        const {p,world,track}=review
        review.setState('pause')
        document.getElementById('pause-card').style.display='none'
        const spring=p.items.find(o=>o.type==='spring'&&s>=o.s&&s<o.s+72)
        const tgt=p.items.find(o=>o.type==='ring'&&o.s>=s)
        p.x=tgt?.x??0
        const u=spring?(s-spring.s)/72:0
        p.y=34.7*u*(1-u)
        p.spring=!!spring
        p.speed=55
        p.s=s
        p.pad=0
        p.boost=false
        for(const item of p.items)item.used=item.s<=s
        for(let i=0;i<5;i++)world.draw(p,'race',s/55+.086*i,.086)
      },s)
      await snap(prefix+'-'+String(s).padStart(4,'0'))
    }
    console.log(id,await page.evaluate(()=>{
      const {world}=review
      const info=world.renderer.info
      const summary={...info.memory,programs:info.programs.length}
      document.getElementById('pause-card').style.display=''
      document.querySelector('#pause-card .menu').click()
      return summary
    }))
  }
  assert.deepEqual(errors,[])
}finally{await browser.close();await server.close()}
