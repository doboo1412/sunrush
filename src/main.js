import {makeTrack} from './track.js'
import {createRace} from './race.js'
import {createAudio} from './audio.js'
import {createWorld} from './world.js'
import {levels} from './levels.js'
import {createPicker,distance} from './picker.js'

const $=id=>document.getElementById(id)
const audio=createAudio()
let track,race,p,world,total,bestKey
const keys=new Set(), fingers=new Map()
const touchMode=matchMedia('(pointer:coarse)')
const steeringPad=$('steering-pad'), steeringThumb=$('steering-thumb')
let steering=null, steeringValue=0
let state='title',t=0,toastTime=0,accum=0,muted=false,best=0
let bestSplits=[]
const recordKey=id=>id?'sunrush:level:'+id+':best':'sunrush:coast:best'
const lastCourse='sunrush:course'
function readNumber(key){
  try{
    const n=Number(localStorage.getItem(key))
    if(Number.isFinite(n)&&n>0)return n
  }catch{}
  return 0
}
const hundredths=s=>Math.round(s*100)
const two=n=>String(n).padStart(2,'0')
function format(s){
  const n=hundredths(s)
  return two(Math.floor(n/6000))+':'+two(Math.floor(n/100)%60)+'.'+two(n%100)
}
function loadCourse(id){
  if(track?.id===id)return
  if(!Number.isInteger(id)||!levels[id])id=0
  track=makeTrack(id)
  race=createRace(track,onEvent)
  p=race.p
  total=p.items.filter(item=>item.type==='ring').length
  world?.dispose()
  world=createWorld($('scene'),track,p.items,world)
  if(scale!==1)world.resize(scale)
  bestKey=recordKey(id)
  best=readNumber(bestKey)
  bestSplits=[]
  try{
    localStorage.setItem(lastCourse,String(id))
    const splits=JSON.parse(localStorage.getItem(bestKey+':splits'))
    if(splits?.time===best&&Array.isArray(splits.gates))bestSplits=splits.gates
  }catch{}
  $('course-name').textContent=$('finish-course').textContent=track.level.name
  $('pause-course').textContent=track.level.name+'　'+distance(track)
  $('pause-tip').textContent=track.level.tip
  $('course-distance').textContent=distance(track)
  $('course-theme').textContent=track.level.theme
  $('scene').setAttribute('aria-label','小橙在'+track.level.name+'赛道上奔跑')
  const gates=p.items.filter(it=>it.type==='checkpoint')
  document.querySelectorAll('.course-line b').forEach((el,i)=>el.style.left=(gates[i].s/track.finish*100)+'%')
  $('next').title='下一关 · '+levels[(id+1)%levels.length].name
  // Exclude world construction from the race clock, especially on next-course starts.
  last=0
}
function closePicker(){
  audio.play('select')
  setState('title')
}
const picker=createPicker(id=>{
  loadCourse(id)
  closePicker()
},closePicker)
function openPicker(){
  audio.unlock()
  audio.play('select')
  setState('levels')
  picker.open(track.id,levels.map((_,id)=>{
    const value=readNumber(recordKey(id))
    return value?format(value):''
  }))
}
function setState(next){
  state=next
  for(const [id,mode] of [['title-card','title'],['finish-card','finish'],['pause-card','pause'],['level-card','levels']]){
    const el=$(id)
    el.classList.toggle('visible',mode===next)
    el.inert=mode!==next
  }
  if(state!=='race')keys.clear()
  clearTouches()
  if(state==='title'){
    $('best').hidden=!best
    $('best').textContent='最佳纪录　'+format(best)
  }
  $('hud').classList.toggle('active',state==='race')
  $('game').dataset.mode=state
  toastTime=0
  $('toast').classList.remove('active')
}
function start(){
  race.reset()
  audio.unlock()
  audio.play('start')
  world.fx.clear()
  accum=0
  setState('race')
  hud()
}
function pause(){
  if(state!=='race'&&state!=='pause')return
  setState(state==='race'?'pause':'race')
  audio.play('select')
}
function toast(text,duration=1){
  $('toast').textContent=text
  $('toast').classList.add('active')
  toastTime=duration
}
function onEvent(type,item){
  audio.play(type==='scrape'?'hit':type)
  if(['ring','hit','boost','land','spring','finish','dash'].includes(type))world.fx.emit(type,p,item)
  if(type==='checkpoint'){
    const previous=bestSplits[p.splits.length-1]
    const delta=hundredths(p.time)-hundredths(previous)
    const gap=!Number.isFinite(delta)?'':delta===0?'　持平':
      '　'+(delta<0?'快 ':'慢 ')+(Math.abs(delta)/100).toFixed(2)+' 秒'
    toast('计时门　'+format(p.time)+gap,1.4)
  }
  if(type==='hit'){
    toast('碰撞减速',.62)
    $('flash').animate([{opacity:.9},{opacity:0}],{duration:355,easing:'ease-out'})
  }
  if(type==='dash')toast('空中冲刺',.46)
  if(type==='finish'){
    const improved=!best||hundredths(p.time)<hundredths(best)
    if(improved){
      best=p.time
      bestSplits=p.splits.slice()
      try{
        localStorage.setItem(bestKey,String(best))
        localStorage.setItem(bestKey+':splits',JSON.stringify({time:best,gates:bestSplits}))
      }catch{}
    }
    $('finish-time').textContent=format(p.time)
    $('record').textContent=improved?'新纪录！':'最佳 '+format(best)
    $('finish-rings').textContent=p.rings+' / '+total
    $('finish-speed').textContent=Math.round(p.maxSpeed*3.6)+' KM/H'
    $('finish-hits').textContent=p.hits
    setState('finish')
  }
}
function hud(){
  $('rings').textContent=p.rings
  $('speed').textContent=Math.round(p.speed*3.6)
  $('time').textContent=format(p.time)
  $('chain').textContent=p.chain>4?'连收 × '+p.chain:''
  $('energy').textContent=Math.round(p.charge)+'%'
  $('energy-bar').style.width=p.charge+'%'
  $('progress').style.width=p.s/track.finish*100+'%'
  $('hud').classList.toggle('fast',p.boost||p.pad>0)
}
function toggleMute(){
  muted=!muted
  audio.setMuted(muted)
  if(!muted)audio.unlock()
  const button=$('mute')
  button.setAttribute('aria-pressed',String(muted))
  button.setAttribute('aria-label',muted?'打开声音':'静音')
  button.title=button.getAttribute('aria-label')+' (M)'
  button.querySelector('use').setAttribute('href',muted?'#silence':'#sound')
  button.blur()
}
$('choose').onclick=openPicker
$('next').onclick=()=>{
  loadCourse((track.id+1)%levels.length)
  start()
}
$('start').onclick=$('again').onclick=$('restart').onclick=start
$('mute').onclick=toggleMute
$('resume').onclick=pause
function pauseRace(){
  if(state==='race')pause()
}
$('pause').onclick=pauseRace
// Chrome can omit click when another finger is still steering.
$('pause').addEventListener('pointerup',e=>{
  if(e.pointerType==='touch'&&!e.isPrimary)pauseRace()
})
for(const button of document.querySelectorAll('.menu')){
  button.onclick=()=>{
    audio.play('select')
    race.reset()
    world.fx.clear()
    setState('title')
  }
}
for(const button of document.querySelectorAll('[data-key]')){
  button.addEventListener('pointerdown',e=>{
    if(state!=='race')return
    e.preventDefault()
    button.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId,button)
    button.classList.add('pressed')
    if(button.dataset.key==='Space')race.jump()
  })
}
function moveSteering(e){
  if(steering?.id!==e.pointerId)return
  const {center,travel}=steering
  // Only horizontal motion steers. Ignore thumb jitter over the center 10% of travel.
  const x=(e.clientX-center)/travel
  steeringValue=Math.sign(x)*Math.min(1,Math.max(0,(Math.abs(x)-.1)/.9))
  steeringThumb.style.setProperty('--stick-x',steeringValue*travel+'px')
}
function releaseTouch(id){
  const control=steering?.id===id?steeringPad:fingers.get(id)
  if(!control)return
  if(control===steeringPad){
    steering=null
    steeringValue=0
    steeringPad.classList.remove('active')
    steeringThumb.style.setProperty('--stick-x','0px')
  }else{
    fingers.delete(id)
    if(![...fingers.values()].includes(control))control.classList.remove('pressed')
  }
  if(control.hasPointerCapture(id))control.releasePointerCapture(id)
}
function clearTouches(){
  if(steering)releaseTouch(steering.id)
  for(const id of fingers.keys())releaseTouch(id)
}
steeringPad.addEventListener('pointerdown',e=>{
  if(state!=='race'||steering)return
  e.preventDefault()
  // Measure once per gesture so high-frequency moves need no layout reads.
  const rect=steeringPad.getBoundingClientRect()
  const travel=Math.max(1,(steeringPad.clientWidth-steeringThumb.offsetWidth)/2-3)
  steering={id:e.pointerId,center:rect.left+rect.width/2,travel}
  steeringPad.setPointerCapture(e.pointerId)
  steeringPad.classList.add('active')
  moveSteering(e)
})
steeringPad.addEventListener('pointermove',moveSteering)
for(const type of ['pointerup','pointercancel','lostpointercapture']){
  $('touch').addEventListener(type,e=>releaseTouch(e.pointerId))
}
touchMode.addEventListener('change',clearTouches)
matchMedia('(orientation:portrait)').addEventListener('change',clearTouches)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&touchMode.matches)pauseRace()
})
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.altKey||e.ctrlKey)return
  const k=e.code
  if(state==='levels')return picker.key(e)
  if(!e.repeat&&k==='KeyL'&&state==='title')return openPicker()
  if(!e.repeat&&k==='KeyN'&&state==='finish')return $('next').click()
  if((k==='Enter'||k==='Space')&&e.target instanceof HTMLButtonElement)return
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter'].includes(k))e.preventDefault()
  if(e.repeat)return
  keys.add(k)
  if(k==='KeyM')return toggleMute()
  if(k==='KeyR'&&state!=='title')return start()
  if(state==='title'||state==='finish'){
    if(['Space','Enter','KeyW','ArrowUp'].includes(k))start()
    return
  }
  if(k==='KeyP'||k==='Escape'||(state==='pause'&&k==='Enter'))return pause()
  if(k==='Space'&&state==='race')race.jump()
})
window.addEventListener('keyup',e=>keys.delete(e.code))
window.addEventListener('blur',()=>{keys.clear();pauseRace()})
window.addEventListener('resize',()=>{
  world.resize(scale)
  if(state==='pause')world.draw(p,'race',t,0)
})
function down(...codes){
  for(const code of codes)if(keys.has(code))return true
  for(const button of fingers.values())if(codes.includes(button.dataset.key))return true
  return false
}
let last=0,scale=1,avg=16,frames=0
function animate(now){
  requestAnimationFrame(animate)
  const ms=last?now-last:16
  last=now
  const dt=Math.max(0,Math.min(.1,ms/1000))
  if(state!=='pause')t+=dt
  if(state==='race'){
    const keyboardSteer=+down('KeyD','ArrowRight')-+down('KeyA','ArrowLeft')
    const input={
      steer:Math.max(-1,Math.min(1,keyboardSteer+steeringValue)),
      throttle:touchMode.matches||down('KeyW','ArrowUp'),brake:down('KeyS','ArrowDown'),boost:down('ShiftLeft','ShiftRight')
    }
    accum+=dt
    while(accum>=1/120){race.step(1/120,input);accum-=1/120}
    hud()
    toastTime-=dt
    if(toastTime<=0)$('toast').classList.remove('active')
  }
  audio.update({speed:p.speed,boost:p.boost||p.pad>0,grounded:p.y===0,state},dt)
  if(state==='pause')return
  avg+=(Math.min(ms,80)-avg)*.045
  if(++frames%90===0){
    const next=avg>29?Math.max(.58,scale-.12):avg<20?Math.min(1,scale+.06):scale
    if(next!==scale){scale=next;world.resize(scale)}
  }
  world.draw(p,state==='levels'?'title':state,t,dt)
}
loadCourse(readNumber(lastCourse))
setState('title')
requestAnimationFrame(animate)
if(import.meta.env.DEV&&new URLSearchParams(location.search).has('review')){
  window.review={get track(){return track},get world(){return world},get p(){return p},get race(){return race},start,pause,setState,get stats(){return {state,avg,scale,t,frames,...world.renderer.info.render}}}
}
