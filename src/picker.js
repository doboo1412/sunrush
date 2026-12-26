import { levels } from './levels.js'
import { makeTrack } from './track.js'
import { course } from './race.js'
import { landFor } from './world.js'

const $=id=>document.getElementById(id)
export const distance=track=>(track.finish/1000).toFixed(2)+' KM'
const number=id=>String(id).padStart(2,'0')

// Project the actual route and islands onto a nautical chart. Only the SVG
// strings survive a visit to this menu, never another playable world.
function chart(track){
  const pts=[]
  for(let s=0;s<track.finish;s+=6)pts.push(track.sample(s).p)
  pts.push(track.sample(track.finish).p)
  const bounds=axis=>{
    const values=pts.map(p=>p[axis])
    return [Math.min(...values),Math.max(...values)]
  }
  const [l,r]=bounds('x'),[t,b]=bounds('z')
  const k=Math.min(380/(r-l),248/(b-t))
  const xy=p=>[230+k*(p.x-(l+r)*.5),158+k*(p.z-(t+b)*.5)].map(v=>+v.toFixed(1))
  const path='M'+pts.map(xy).join(' ')
  const coast=landFor(track).map(({x,z,r},i)=>{
    const [cx,cy]=xy({x,z})
    const a=Array.from({length:18},(_,j)=>{
      const angle=j*Math.PI/9
      const d=k*r*(.98+.102*Math.sin(angle*4+i)+.07*Math.cos(angle*7))
      return [(cx+d*Math.cos(angle)).toFixed(1),(cy+d*Math.sin(angle)).toFixed(1)]
    })
    return '<path d="M'+a.join(' ')+'Z"/>'
  }).join('')
  const [x,y]=xy(pts[0]),[fx,fy]=xy(pts.at(-1))
  const svg='<svg aria-hidden="true" viewBox="0 0 460 316" stroke-linejoin="round" stroke-linecap="round">'
  const mini=svg+'<path d="'+path+'" fill="none" stroke="currentColor" stroke-width="16"/></svg>'
  const map=svg+`
    <g fill="#3ec78d" stroke="#a1f9ee" stroke-width="5" opacity=".71">${coast}</g>
    <g fill="none">
      <path d="${path}" stroke="#024678" stroke-width="13" transform="translate(0 3)"/>
      <path d="${path}" stroke="#123b61" stroke-width="12"/>
      <path d="${path}" stroke="#fffbea" stroke-width="7"/>
      <path d="${path}" stroke="#0f7cad" stroke-width="2" stroke-dasharray="4 8"/>
    </g>
    <circle cx="${x}" cy="${y}" r="9" stroke="#062a60" stroke-width="4" fill="#ffdf2c"/>
    <g transform="translate(${fx},${fy})">
      <path stroke="#062a60" stroke-width="6" d="M0 0l4-26h24l-3 16H3"/>
      <use href="#flag" x="-3" y="-30" width="32" height="32" color="white"/>
    </g></svg>`
  return {map,mini,km:distance(track),rings:course(track).filter(i=>i.type==='ring').length}
}

export function createPicker(select,back){
  const grid=$('courses')
  let charts,focus
  function highlight(id){
    if(focus===id)return
    focus=id
    const level=levels[id],data=charts[id]
    $('map-name').textContent=level.name
    $('map-id').textContent=id?number(id):'★'
    $('map-theme').textContent=level.theme
    $('map-distance').textContent=data.km
    $('map-rings').textContent=data.rings
    $('route-map').innerHTML=data.map
    $('map-tip').textContent=level.tip
    for(const el of grid.children)el.classList.toggle('highlight',+el.dataset.level===id)
  }
  function build(){
    charts=levels.map((level,id)=>{
      const data=chart(makeTrack(id))
      const el=document.createElement('button')
      el.type='button'
      el.dataset.level=id
      el.style.setProperty('--paint','#'+level.accent.toString(16).padStart(6,'0'))
      el.innerHTML=`<strong>${id?number(id):'★'}</strong>
        <span class="labels"><span>${level.name}</span><small>${data.km}</small></span>
        <span class="mini">${data.mini}</span>`
      el.onpointerenter=e=>{if(e.pointerType!=='touch')highlight(id)}
      el.onpointerdown=()=>highlight(id)
      el.onfocus=()=>highlight(id)
      el.onclick=()=>select(id)
      grid.append(el)
      return data
    })
  }
  $('back').onclick=back
  return {
    open(id,records){
      if(!charts)build()
      $('finished-count').textContent=records.filter(Boolean).length+' / '+levels.length
      for(const el of grid.children){
        const index=+el.dataset.level,record=records[index]
        el.setAttribute('aria-current',String(index===id))
        el.querySelector('small').innerHTML=record
          ? '<svg><use href="#stopwatch"/></svg>'+record : charts[index].km
        el.classList.toggle('recorded',!!record)
      }
      highlight(id)
      grid.children[id].focus({preventScroll:true})
      grid.children[id].scrollIntoView({block:'nearest'})
    },
    key(e){
      if(e.code==='Escape')return back()
      if(['Enter','Space'].includes(e.code)&&document.activeElement!==$('back')){
        e.preventDefault()
        if(!e.repeat)select(focus)
        return
      }
      if(!e.code.startsWith('Arrow'))return
      e.preventDefault()
      const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length
      const step={ArrowUp:-cols,ArrowDown:cols,ArrowLeft:-1,ArrowRight:1}[e.code]
      const index=focus===0&&step>0?1:Math.max(0,Math.min(levels.length-1,focus+step))
      grid.children[index].focus()
      highlight(index)
    }
  }
}
