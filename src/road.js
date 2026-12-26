import { assetUrl } from './assets.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {width} from './track.js'

const v=(...args)=>new T.Vector3(...args)
const white=0xfff9e6, cobalt=0x105097, dark=0x15365e, aqua=0x05d4d6, gold=0xffac16
const standard=new T.MeshStandardMaterial({vertexColors:true,roughness:.65,side:T.DoubleSide})
function deckMaterial(){
  const loader=new T.TextureLoader()
  function load(type){
    const t=loader.load(assetUrl('textures/road-'+type+'.jpg'))
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=8
    return t
  }
  const map=load('diff'), arm=load('arm')
  map.colorSpace=T.SRGBColorSpace
  const mat=new T.MeshStandardMaterial({
    map,normalMap:load('nor_gl'),normalScale:new T.Vector2(.235,.235),roughnessMap:arm,
    aoMap:arm,aoMapIntensity:.42,vertexColors:true
  })
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec4 albedo=texture2D(map,vMapUv);
      diffuseColor.rgb*=vec3(.691,.669,.59)+albedo.rgb*vec3(.66,.70,.99);
      vec2 grid=abs(fract(vMapUv*vec2(2.,1.)+.5)-.5);
      vec2 line=1.-smoothstep(vec2(.001),fwidth(vMapUv)*1.9+.003,grid);
      diffuseColor.rgb*=1.-.24*max(line.x,line.y)*(1.-smoothstep(10.,32.,length(vViewPosition)));
    `)
  }
  return mat
}

function batch(parent){
  const parts=[]
  const cube=new T.BoxGeometry()
  function shape(geometry,frame,x,y,z,w,h,d,c,angle=0,tilt=0){
    const g=geometry.clone().scale(w,h,d).rotateX(tilt).rotateY(angle)
    const col=new T.Color(c)
    const colors=new Float32Array(g.attributes.position.count*3)
    for(let i=0;i<colors.length;i+=3)col.toArray(colors,i)
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    g.applyQuaternion(frame.q)
    g.translate(...frame.at(x,y,z).toArray())
    parts.push(g)
  }
  return {
    box:(...args)=>shape(cube,...args),shape,
    flush(){
      if(!parts.length)return
      const mesh=new T.Mesh(mergeGeometries(parts),standard)
      mesh.castShadow=mesh.receiveShadow=true
      parent.add(mesh)
      parts.length=0
    }
  }
}
function geometry(){
  const pos=[],uv=[],colors=[],idx=[]
  function strip(rows,x0,y0,x1,y1,c0,c1=c0,alt=null){
    const a=new T.Color(c0),b=new T.Color(c1)
    let previous=-1
    for(const {frame,s} of rows){
      const base=pos.length/3
      pos.push(...frame.at(x0,y0).toArray(),...frame.at(x1,y1).toArray())
      uv.push(x0/6,s/6,x1/6,s/6)
      if (alt) a.set(alt(s)), b.copy(a)
      colors.push(a.r,a.g,a.b,b.r,b.g,b.b)
      if(previous>=0)idx.push(previous,previous+1,base,base,previous+1,base+1)
      previous=base
    }
  }
  function add(parent,mat,cast=true){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const m=new T.Mesh(geo,mat)
    m.receiveShadow=true
    m.castShadow=cast
    parent.add(m)
  }
  return {strip,add}
}
// Use the bank apex to mark each hard turn, including the hairpins.
function turns(track,items){
  if(!track.id)return [23,102,140,495,590,851,1018,1139,1743,1853,2025,2090,2487]
  const signs=items.flatMap(i=>i.takeoff!=null?[i.takeoff]:i.type==='checkpoint'?[i.s]:[])
  const selected=[], peaks=[]
  for(let s=29;s<track.finish-28;s+=3){
    const bank=Math.abs(track.sample(s).bank)
    if(bank<.079||track.loops.some(l=>s>l.a-22&&s<l.b+23))continue
    if(signs.some(x=>Math.abs(x-s)<17))continue
    peaks.push({s,bank})
  }
  peaks.sort((a,b)=>b.bank-a.bank)
  for(const {s} of peaks)if(!selected.some(d=>Math.abs(d-s)<67))selected.push(s)
  return selected.map(s=>s-10)
}
export function createRoad(scene,track,items,surfaces={}){
  const markers=turns(track,items)
  const accent=track.level.accent
  const root=new T.Group()
  scene.add(root)
  const deck=surfaces.deck ??= deckMaterial()
  const pier=new T.CylinderGeometry(.82,1,1,12)
  const tire=new T.CylinderGeometry(1,1,1,32)
  const flat={q:new T.Quaternion(),at:(x,y,z)=>v(x,y,-z)}
  const sections=[]
  for(let start=-24;start<track.length;start+=99){
    const end=Math.min(track.length,start+99)
    const section=new T.Group()
    root.add(section)
    sections.push({section,center:track.sample((start+end)/2).p})
    const {box,shape,flush}=batch(section)
    const rows=[]
    for(let s=start; s<end; s+=.75)rows.push({s,frame:track.sample(s)})
    rows.push({s:end,frame:track.sample(end)})
    const bed=geometry(),rim=geometry()
    for(const [x1,x2,c1,c2] of [[-width,-4.5,0x8f9ba6,white],[-4.5,4.5,white,white],[4.5,width,white,0x8f9ba6]]){
      bed.strip(rows,x1,0,x2,0,c1,c2)
    }
    bed.add(section,deck,false)
    rim.strip(rows,-5.77,-1,5.77,-1,dark)
    for(const sign of [-1,1]){
      function rail(x0,y0,x1,y1,c,c1,alt){
        if(sign===1)rim.strip(rows,x0,y0,x1,y1,c,c1,alt)
        else rim.strip(rows,-x1,y1,-x0,y0,c1??c,c,alt)
      }
      rail(4.37,.016,4.51,.016,white)
      rail(4.57,.018,4.67,.018,gold)
      rail(4.81,.019,5.43,.019,cobalt,cobalt,s=>Math.floor(s/3)%2?white:track.id?accent:0x1cb7d6)
      rail(5.41,0,5.56,.28,dark)
      rail(5.56,.28,5.9,.28,white)
      rail(5.9,.28,5.9,-.14,accent)
      rail(5.9,-.14,5.84,-.83,cobalt)
      rail(5.84,-.83,5.77,-1,white)
      rail(5.5,.65,5.5,.79,white)
      rail(5.5,.79,5.68,.79,0xf39c14)
      rail(5.68,.79,5.68,.65,gold)
      rail(5.68,.65,5.5,.65,dark)
    }
    rim.add(section,standard)
    for(let s=start; s<end;s+=4.5){
      const f=track.sample(s)
      for(const sign of [-1,1]){
        box(f,5.6*sign,.52,0,.21,.54,.26,dark)
        box(f,5.6*sign,.78,0,.26,.13,.3,white)
        if(s%9===3 || s%9===-6)box(f,sign*3.65,.019,0,.107,.012,1.4,white)
      }
      if(track.piers.has(s)){
        const {x,y,z}=f.p
        shape(pier,flat,x,y/2-1,-z,1.05,y,1.05,white)
        shape(tire,flat,x,.32,-z,1.75,.7,1.75,cobalt)
        shape(tire,flat,x,.8,-z,1.43,.29,1.43,accent)
        shape(tire,flat,x,y-3,-z,1.15,.4,1.15,gold)
        box(f,0,-1.23,0,10.8,.55,1.9,white)
        for(let sign of [-1,1])box(f,2.16*sign,-2,0,4.7,.66,1.4,cobalt,.0)
      }
    }
    // Turn markers on the outside of the fastest bends, clear of the driving line.
    for(const entry of markers){
      const dir=Math.sign(track.sample(entry+10).bank)
      for(let j=0;j<3;j++){
        const s=entry+j*9
        if(s<start||s>=end)continue
        const f=track.sample(s)
        const center=f.at(-dir*6.3,1.46)
        const q=f.q.clone().multiply(new T.Quaternion().setFromAxisAngle(v(0,1,0),dir*.81))
        const panel={q,at:(x,y,z)=>v(x,y,-z).applyQuaternion(q).add(center)}
        box(panel,0,-.92,0,.16,1.19,.16,dark)
        box(panel,0,0,0,1.68,1.35,.18,white)
        box(panel,0,0,-.1,1.52,1.2,.06,cobalt)
        for(const side of [-1,1]){
          const rot=q.clone().multiply(new T.Quaternion().setFromAxisAngle(v(0,0,1),-side*dir*.69))
          const stripe={q:rot,at:()=>panel.at(0,side*.213,-.152)}
          box(stripe,0,0,0,.79,.295,.054,0xffd000)
        }
      }
    }
    for(const item of items){
      const {type,s,x,w}=item
      if(s<start||s>=end||type==='ring')continue
      const f=track.sample(s)
      if(type==='pad'){
        box(f,x,.054,0,w*2,.11,4,cobalt)
        box(f,x,.106,0,w*2-.22,.03,3.82,aqua)
        for(let z of [-1.14,0,1.14])for(let sign of [-1,1])
          box(f,x+sign*w*.43,.143,z,w*.91,.04,.38,white,-sign*.5*1.8/w)
      }else if(type==='hit'){
        // Mark the take-off zone before the crest can hide a full-width hurdle.
        if(item.takeoff!=null){
          const approach=track.sample(item.takeoff)
          for(const side of [-1,1]){
            const px=side*5.66
            box(approach,px,1.26,0,.18,1.55,.21,dark)
            box(approach,px,2.24,0,1.64,1.95,.2,dark)
            box(approach,px,2.24,-.12,1.56,1.87,.081,white)
            box(approach,px,2.24,-.18,1.4,1.71,.06,0xea243c)
            for(const y of [1.88,2.54])for(const d of [-1,1]){
              const q=approach.q.clone().multiply(new T.Quaternion().setFromAxisAngle(v(0,0,1),-d*.67))
              const frame={q,at:()=>approach.at(px+d*.237,y,-.235)}
              box(frame,0,0,0,.786,.266,.052,white)
            }
          }
        }
        box(f,x,.63,0,2*w,.91,.81,0xe52835)
        box(f,x,.98,0,2*w+.03,.16,.89,0xff7640)
        box(f,x,.29,0,2*w+.03,.14,.89,0x9e0f38)
        const n=Math.floor((w-.7)/1.26)
        for(let i=-n;i<=n;i++){
          const q=f.q.clone().multiply(new T.Quaternion().setFromAxisAngle(v(0,0,1),-.5))
          const frame={q,at:()=>f.at(x+i*1.26,.62,-.426)}
          box(frame,0,0,0,.58,.81,.054,white)
        }
        for(const sign of [-1,1]){
          box(f,x+(w-.27)*sign,.53,0,.5,1.06,1.07,dark)
          box(f,x+(w-.27)*sign,1.14,0,.38,.17,.75,gold)
        }
      }else if(type==='spring'){
        shape(tire,f,x,.15,0,w,.3,w,dark)
        shape(tire,f,x,.39,0,w,.22,w,0xff3848)
        shape(tire,f,x,.52,0,w*.83,.08,w*.83,0xffd822)
        for(let sign of [-1,1])box(f,x+sign*.5,.57,0,1.36,.06,.38,0xff473d,-sign*.55)
      }else{
        const finish=type==='finish'
        for(let sign of [-1,1]){
          box(f,sign*5.44,3.8,0,.58,7.6,.78,cobalt)
          box(f,sign*5.44,3.6,0,.62,4.62,.83,finish?gold:aqua)
        }
        if(finish){
          for(let i=-10;i<=10;i++)for(let j=0;j<2;j++){
            box(f,i*.55,7.4+j*.55,0,.55,.55,.71,(i+j)%2?white:dark)
            box(f,i*.52,.018,j*.52,.52,.03,.52,(i+j)%2?white:dark)
          }
        }else{
          box(f,0,7.55,0,11.58,1.08,.76,0x0660be)
          box(f,0,7.02,0,11.58,.1,.79,aqua)
          for(const sign of [-1,1]) {
            for(let i=0;i<3;i++){
              const q=f.q.clone().multiply(new T.Quaternion().setFromAxisAngle(v(0,0,1),sign*.43))
              const frame={q,at:()=>f.at(sign*(3.25+i*.62),7.58,-.4)}
              box(frame,0,0,0,.36,.78,.062,i===0?white:aqua)
            }
          }
          // Stopwatch on the two intermediate timing gates.
          shape(tire,f,0,7.55,-.41,.94,.18,.94,gold,0,Math.PI/2)
          shape(tire,f,0,7.55,-.52,.78,.08,.78,dark,0,Math.PI/2)
          box(f,0,8.57,-.41,.46,.22,.21,gold)
          box(f,0,7.8,-.58,.13,.61,.09,white)
          box(f,.18,7.55,-.58,.46,.13,.09,white)
        }
      }
    }
    flush()
  }
  // A small viewing deck over the water for the title and podium shots.
  const terrace=new T.Group()
  const top=new T.CircleGeometry(3.2,96).rotateX(-Math.PI/2)
  const {uv,position}=top.attributes
  for(let i=0;i<uv.count;i++)uv.setXY(i,position.getX(i)/6+.55,position.getZ(i)/6+.47)
  top.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(3*uv.count).fill(1),3))
  const floor=new T.Mesh(top,deck)
  floor.receiveShadow=true
  terrace.add(floor)
  for(const [a,b,color] of [[2.48,2.52,cobalt],[2.65,2.76,gold],[2.79,3.10,aqua],[3.1,3.2,white]]){
    const border=new T.Mesh(new T.RingGeometry(a,b,96).rotateX(-Math.PI/2),new T.MeshStandardMaterial({color}))
    border.position.y=.006
    border.receiveShadow=true
    terrace.add(border)
  }
  scene.add(terrace)
  return (camera,podium)=>{
    terrace.visible=!!podium
    if(podium)terrace.position.copy(podium)
    for(const b of sections)b.section.visible=b.center.distanceToSquared(camera.position)<430**2
  }
}
