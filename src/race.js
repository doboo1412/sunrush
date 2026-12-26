import { arrangeLevel } from './levels.js'
import { width } from './track.js'

const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi))
const ringCharge=3.25
const springSpeed=54
export function course(track){
  const items=[]
  const place=(type,s,x=0,y=0,w=1.8)=>items.push({type,s,x,y,w})
  const line=(s,x,n=8,end=x,d=4)=>{
    for(let i=0;i<n;i++)place('ring',s+d*i,x+(end-x)*i/(n-1),1.12)
  }
  const spring=(s,x)=>{
    place('spring',s,x)
    for(let i=1;i<12;i++)place('ring',s+i*6,x,1+34.7*(i/12)*(1-i/12))
  }
  function hurdle(s,x,w){
    place('hit',s,x,0,w)
    // The last full-width hurdle follows a spring, which is its own cue.
    if(w>=width&&!items.some(it=>it.type==='spring'&&s>it.s&&s-it.s<72)){
      items.at(-1).takeoff=s-21
    }
  }
  if(track.id){
    arrangeLevel(track,{place,spring,hurdle},width)
    place('finish',track.finish)
    return items.sort((a,b)=>a.s-b.s)
  }
  line(12,0,7)
  place('pad',42)
  line(56,0,10,3)
  hurdle(107,-2.05,3.1)
  line(121,3,10,0)
  place('pad',183,0,0,5.4)
  line(206,0,27,0,6)
  line(389,0,10,-3)
  spring(445,-3)
  hurdle(479,0,2.5)
  line(536,-3,11,3)
  place('pad',591,3)
  line(619,3,8,0)
  hurdle(682,0,width)
  line(703,0,9,-3)
  place('pad',752,-3)
  line(772,-3,10,0)
  place('checkpoint',840)
  line(860,0,10,2.8)
  hurdle(924,-1.65,3.45)
  spring(951,2.8)
  hurdle(986,0,2)
  line(1049,2.8,9,-2.8)
  place('pad',1090,-2.8)
  line(1115,-2.8,9)
  hurdle(1170,1.75,3.4)
  line(1195,-2.8,11,0)
  place('pad',1299,0,0,5.4)
  line(1320,0,35,0,6)
  line(1573,0,10,3)
  place('pad',1617,3)
  line(1639,3,10,0)
  hurdle(1700,0,width)
  line(1726,0,8,-3)
  place('checkpoint',1770)
  place('pad',1790,-3)
  line(1818,-3,10)
  hurdle(1879,1.7,3.35)
  line(1910,-3,12,3)
  spring(1975,3)
  hurdle(2011,-1,2.65)
  line(2073,3,10,0)
  hurdle(2150,0,width)
  line(2176,0,11,3)
  place('pad',2228,3)
  line(2251,3,9,-3)
  hurdle(2313,1.7,3.35)
  line(2342,-3,10,3)
  hurdle(2396,-1.7,3.35)
  place('pad',2436,3)
  line(2464,3,10,0)
  spring(2518,0)
  hurdle(2552,0,width)
  line(2610,0,10)
  place('pad',2664,0,0,5.4)
  line(2678,0,9)
  place('finish',track.finish)
  items.sort((a,b)=>a.s-b.s)
  return items
}
export function createRace(track, notify=()=>{}) {
  const items=course(track)
  const p={items}
  function reset(){
    Object.assign(p,{s:0,speed:0,x:0,dx:0,y:0,vy:0,charge:64,rings:0,time:0,
      boost:false,shield:0,spring:false,pad:0,dashed:false,steer:0,stun:0,chain:0,maxSpeed:0,
      hits:0,next:0,done:false,jumpBuffer:0,lock:0,splits:[]})
    items.forEach(it=>it.used=false)
  }
  reset()
  function jump() {p.jumpBuffer=.13}
  function step(dt,input) {
    if(p.done)return
    p.time+=dt
    const wasBoost=p.boost
    for(const k of ['shield','pad','stun','lock'])p[k]=Math.max(0,p[k]-dt)
    if(p.jumpBuffer>0 && !p.stun){
      if(p.y<=0){
        p.vy=15.7
        p.jumpBuffer=0
        notify('jump')
      } else if(!p.dashed && (p.spring || p.vy<13.8) && p.y>.36){
        p.dashed=true
        p.jumpBuffer=0
        if(!p.spring){
          p.vy=2
          // A dash can recover from a slow start, but chaining it can't replace boost.
          const dashLimit=p.boost?65:input.throttle?47:38
          p.speed=Math.max(p.speed,clamp(p.speed+4,35,dashLimit))
        }
        p.charge=Math.max(0,p.charge-ringCharge)
        notify('dash')
      }
    }
    p.jumpBuffer-=dt
    p.boost=!!(input.boost && !p.spring && p.charge>(wasBoost?0:6) && !p.stun && !input.brake)
    if(p.boost&&!wasBoost)notify('boost')
    p.charge=clamp(p.charge+dt*(p.boost?-24:input.boost?0:1.1),0,100)
    const loop=track.loops.find(l=>p.s>l.a-3&&p.s<l.b+2)
    const {bank,f}=track.sample(p.s)
    const steer=clamp(input.steer||0,-1,1)
    p.steer+=(steer-p.steer)*(1-Math.exp(-dt*16))
    const drift=p.spring?0:bank*p.speed*p.speed*.004*clamp((p.s-35)/60,0,1)
    const dx=(steer*(p.boost?16:14)-drift)*(p.stun?.4:1)
    p.dx+=(dx-p.dx)*(1-Math.exp(-dt*(p.y>0?10:15)))
    p.x+=p.dx*dt
    if(Math.abs(p.x)>4.77){
      p.x=Math.sign(p.x)*4.77
      if(Math.abs(p.dx)>6&&!p.lock){
        p.speed*=.87
        p.lock=.34
        p.dx*=-.44
        notify('scrape')
      }else p.dx=0
    }
    if(input.brake)p.pad=0
    const target=p.stun?14:p.pad?63:p.boost?65:input.brake?15:input.throttle?45:36
    const drive=p.speed<target?(p.pad||p.boost?90:30):input.brake?58:19
    const accel=clamp((target-p.speed)*2.35,-drive,drive)
    p.speed=p.spring?(p.dashed?66:springSpeed):clamp(p.speed+dt*(accel-f.y*(loop?14:27)),loop?32:0,72)
    if(p.y>0||p.vy>0){
      // Speed up the whole spring arc so an air dash still follows its ring line.
      const flightStep=p.spring?dt*p.speed/springSpeed:dt
      p.vy-=38*flightStep
      p.y=Math.max(0,p.y+p.vy*flightStep)
      if(!p.y){p.vy=0;p.spring=false;p.dashed=false;notify('land')}
    }
    p.maxSpeed=Math.max(p.maxSpeed,p.speed)
    p.s+=p.speed*dt
    while(p.next<items.length && items[p.next].s<p.s-1.8){
      const past=items[p.next++]
      if(past.type==='ring'&&!past.used)p.chain=0
    }
    for (let i=p.next;i<items.length;i++){
      const it=items[i]
      if(it.s>p.s+1.45)break
      if(it.used)continue
      const dist=Math.abs(it.x-p.x)
      switch(it.type){
        case 'ring':
          if(dist>(p.boost?2.15:1.27)||Math.abs(p.y+1.05-it.y)>(p.boost?2.25:1.5))continue
          p.rings++
          p.chain++
          p.charge=Math.min(100,p.charge+ringCharge)
          break
        case 'hit':
          if(dist>it.w+.42 || p.y>1.13 || p.shield)continue
          p.hits++
          p.chain=0
          p.shield=1.15
          p.stun=.35
          p.rings=Math.max(0,p.rings-8)
          p.charge=Math.max(0,p.charge-10)
          p.speed*=.39
          p.pad=0
          p.spring=false
          p.vy=6.5
          break
        case 'pad':
          if(input.brake || dist>it.w+.25 || p.y>.55)continue
          p.pad=.85
          p.speed=Math.max(p.speed,53)
          break
        case 'spring':
          if(dist>it.w+.18 || p.y>.82)continue
          p.spring=true
          p.dx=0
          p.vy=25.8
          p.speed=springSpeed
          p.dashed=false
          break
        case 'checkpoint':
          if(p.s<it.s)continue
          p.splits.push(p.time)
          break
        case 'finish':continue
      }
      it.used=true
      notify(it.type,it)
    }
    if(p.s>=track.finish){
      p.s=track.finish
      p.done=true
      notify('finish')
    }
  }
  return {p,step,jump,reset}
}
