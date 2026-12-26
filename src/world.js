import * as T from 'three'
import { createSky } from './sky.js'
import { createIslands } from './islands.js'
import { courseIslands } from './archipelago.js'
import { createLandmarks } from './landmarks.js'
import { createRoad } from './road.js'
import { createFox } from './fox.js'

const vec=(...xyz)=>new T.Vector3(...xyz)

const {sin,cos,PI}=Math
const podium=vec(-5,24,-14)

export function landFor(track){
  if(track.id)return courseIslands(track)
  const islands=[]
  const samples=[]
  for(let d=0;d<track.length;d+=3)samples.push(track.sample(d).p)
  function island(x,z,r,h,kind,seed){
    const maxR=Math.min(...samples.map(p=>Math.hypot(p.x-x,p.z-z)))-8
    r=Math.min(r,maxR/1.14)
    if(r>6)islands.push({x,z,r,h,kind,seed})
  }
  island(-45,-47,18,12,'town',91)
  island(43,-24,14,8,'lighthouse',13)
  island(-69,-98,26,19,'wild')
  island(21,-94,16,8,'town',55)
  island(101,-99,22,17,'town')
  island(-41,-217,26,11,'lighthouse')
  island(61,-160,21,7,'wild')
  island(8,-208,33,26,'town')
  island(-128,-271,24,19,'town')
  island(-24,-340,39,35,'wild')
  island(123,-294,42,15,'town')
  island(204,-225,17,13,'lighthouse')
  island(231,-117,48,31,'wild')
  island(102,-7,24,11,'town')
  island(172,58,27,10,'lighthouse')
  island(273,10,34,28,'town')
  island(272,131,28,22,'wild')
  island(151,190,39,24,'town')
  island(-35,16,27,13,'town')
  island(-42,159,40,31,'wild')
  island(-121,16,43,30,'town')
  island(-174,138,23,12,'lighthouse')
  island(-231,91,24,9,'town')
  island(-221,-84,29,16,'wild')
  island(-221,-224,28,12,'town')
  island(-307,-189,34,22,'wild')
  island(-323,-82,27,15,'lighthouse')
  island(-343,-6,31,17,'town')
  island(-356,138,35,24,'wild')
  island(-475,82,34,15,'town')
  island(-519,-19,26,12,'lighthouse')
  island(-421,-98,24,9,'town')
  island(-463,-200,40,23,'town')
  return islands
}

function rings(scene,items,track){
  const list=items.filter(it=>it.type==='ring').map(it=>({...track.sample(it.s),it}))
  const mesh=new T.InstancedMesh(new T.TorusGeometry(.475,.102,10,36),
    new T.MeshStandardMaterial({color:0xffc51a,emissive:0xb54800,emissiveIntensity:.46,roughness:.22,metalness:.14}),list.length)
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.castShadow=true
  scene.add(mesh)
  const dummy=new T.Object3D()
  return (s,t)=>{
    let i=0
    for(const {it,q,at} of list){
      if(it.used||it.s<s-3.65||it.s>s+144)continue
      dummy.scale.setScalar(T.MathUtils.smoothstep(it.s-s,-3.65,-.3))
      dummy.position.copy(at(it.x,it.y+.065*sin(t*4-it.s*.21)))
      dummy.quaternion.copy(q)
      dummy.rotateY(.81*sin(t*3.68-it.s*.094))
      dummy.updateMatrix()
      mesh.setMatrixAt(i++,dummy.matrix)
    }
    mesh.count=i
    mesh.instanceMatrix.needsUpdate=true
  }
}

// Two tapered ribbons follow the track frame so they hug the inside of a loop.
// The lightweight shader folds a bright core and translucent halo into one pass.
function createTrails(scene,track){
  const count=11, vertices=new Float32Array(2*count*2*3)
  const coords=[],triangles=[]
  for(let side=0;side<2;side++){
    for(let i=0;i<count;i++){
      const k=(i+side*count)*2
      coords.push(-1,i/(count-1),1,i/(count-1))
      if(i>0)triangles.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  const geo=new T.BufferGeometry()
  const points=new T.BufferAttribute(vertices,3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',points)
  geo.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  geo.setIndex(triangles)
  const mat=new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;
      void main(){
        float d=abs(v.x);
        float center=1.-smoothstep(.04,.29,d);
        vec3 color=mix(vec3(0.,.56,1.),vec3(.0,1.,1.),1.-smoothstep(.3,.6,d));
        gl_FragColor=vec4(mix(color,vec3(1.),center), (1.-smoothstep(.42,1.,d))*(1.-v.y*v.y));
        #include <colorspace_fragment>
      }`
  })
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geo,mat)
  mesh.frustumCulled=false
  scene.add(mesh)
  return (p,fast)=>{
    mesh.visible=fast
    if(!fast)return
    const length=Math.min(4,p.speed*.065)
    for(let i=0;i<count;i++){
      const u=i/(count-1), d=.09+u*length
      const f=track.sample(p.s-d)
      const x=p.x-p.dx*d/Math.max(18,p.speed)
      const y=.16+Math.max(0,p.y-p.vy*d/Math.max(18,p.speed))
      for(let j=0;j<2;j++){
        const mid=f.at(x+(j?1:-1)*(.16+u*.19),y)
        const w=.22*(1-.88*u)
        const base=(j*count+i)*6
        mid.addScaledVector(f.right,-w).toArray(vertices,base)
        mid.addScaledVector(f.right,2*w).toArray(vertices,base+3)
      }
    }
    points.needsUpdate=true
  }
}

function effects(scene,track){
  const trails=createTrails(scene,track)
  // The four-point glints echo the logo. Keep them facing the chase camera as
  // the road banks, while their centres move in the local frame of each ring.
  const glints=new T.InstancedMesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 v;
      void main(){
        vec4 center=modelViewMatrix*instanceMatrix[3];
        center.xy+=position.xy*instanceMatrix[0].x*smoothstep(1.8,5.,-center.z);
        v=position.xy;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`varying vec2 v;
      void main(){
        vec2 a=abs(v)*vec2(1.14,1.);
        float d=a.x+a.y+6.*a.x*a.y;
        float shape=1.-smoothstep(.82,1.,d);
        float halo=pow(max(0.,1.-length(v)),2.);
        vec3 color=mix(vec3(1.,.43,.005),vec3(1.,1.,.84),1.-smoothstep(.46,.85,d));
        gl_FragColor=vec4(color,max(shape,halo*.72));
        #include <colorspace_fragment>
      }`
  }),144)
  glints.frustumCulled=false
  glints.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(glints)
  const particles=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial(),144)
  particles.frustumCulled=false
  particles.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const dummy=new T.Object3D()
  const pool=Array.from({length:144},()=>({life:0,vel:vec(),p:vec(),color:new T.Color()}))
  let cursor=0
  scene.add(particles)
  function emit(type,p,item){
    const frame=track.sample(type==='finish'?0:item?.s??p.s)
    if(type==='finish')frame.p.copy(podium)
    const hit=type==='hit',ring=type==='ring', finish=type==='finish'
    const n=finish?122:hit?28:ring?4:13
    for(let i=0;i<n;i++){
      const a=pool[cursor++%pool.length]
      const sign=i%2?1:-1
      a.glint=ring
      if(ring){
        a.life=a.total=.2+Math.random()*.045
        a.size=i<2?.225:.16
        a.p.copy(frame.at(item.x+sign*.47,item.y+(i<2?.28:-.25)))
        a.vel.copy(frame.right).multiplyScalar(sign*(i<2?7:10))
          .addScaledVector(frame.normal,i<2?6+Math.random()*3:Math.random()*3-1)
          .addScaledVector(frame.f,p.speed*.64)
        continue
      }
      a.life=a.total=(.21+.28*Math.random())*(finish?4:1)
      a.size=(.035+Math.random()*.087)*(finish?.47:1)
      a.p.copy(frame.at(finish?sign*1.26:p.x,finish?1:p.y+.35,.7))
      a.vel.copy(frame.right).multiplyScalar(sign*(finish?Math.random()*3-1.85:1+Math.random()*5))
        .addScaledVector(frame.normal,finish?4+Math.random()*5:2+Math.random()*8)
        .addScaledVector(frame.f,finish?Math.random()*2:p.speed*.78-Math.random()*8)
      a.color.setHex(finish?[0xef4356,0x1de8ee,0xffbd16,0xffffff][i%4]:i%2?0xfffdf2:hit?0xff4536:0x0afffa)
    }
  }
  const geo=new T.BufferGeometry()
  const arr=new Float32Array(2*3*64)
  const attr=new T.BufferAttribute(arr,3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',attr)
  const lines=new T.LineSegments(geo,new T.LineBasicMaterial({color:0xfffcf6,transparent:true,opacity:.42,depthWrite:false}))
  lines.frustumCulled=false
  scene.add(lines)
  function update(p,t,dt,fast){
    let n=0, stars=0
    for(const a of pool){
      a.life-=dt
      if(a.life<=0)continue
      if(!a.glint)a.vel.y-=dt*14
      a.p.addScaledVector(a.vel,dt)
      dummy.position.copy(a.p)
      if(a.glint){
        dummy.rotation.set(0,0,0)
        dummy.scale.setScalar(a.size*sin(PI*a.life/a.total))
        dummy.updateMatrix()
        glints.setMatrixAt(stars++,dummy.matrix)
        continue
      }
      const scale=a.size*a.life/a.total
      dummy.scale.set(scale,scale*2.3,scale)
      dummy.rotation.set(a.life*7,n*93,t*4)
      dummy.updateMatrix()
      particles.setMatrixAt(n,dummy.matrix)
      particles.setColorAt(n++,a.color)
    }
    glints.count=stars
    if(stars)glints.instanceMatrix.needsUpdate=true
    particles.count=n
    particles.instanceMatrix.needsUpdate=true
    if(particles.instanceColor)particles.instanceColor.needsUpdate=true
    trails(p,fast)
    lines.visible=fast
    if(!fast)return
    const f=track.sample(p.s)
    for(let i=0;i<64;i++){
      const a=6.283*i/64, r=5.2+(i%4)
      const pos=f.at(p.x*.64+cos(a)*r,3.3+p.y*.62+sin(a)*r*.64,((123+i*13-t*60)%24+24)%24-8)
      pos.toArray(arr,6*i)
      pos.addScaledVector(f.f,1.1+i%4).toArray(arr,6*i+3)
    }
    attr.needsUpdate=true
  }
  return {emit,update,clear(){pool.forEach(a=>a.life=0)}}
}

// One context and two PBR surfaces stay warm across course changes.
export function createWorld(canvas,track,items,previous){
  const renderer=previous?.renderer ?? new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  const surfaces=previous?.surfaces ?? {}
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const scene=new T.Scene()
  scene.fog=new T.FogExp2(0xabeaff,.00465)
  const camera=new T.PerspectiveCamera(50,1,.09,1050)
  const hemi=new T.HemisphereLight(0xfffaff,0x91c8f1,1.94)
  const seaBounce=hemi.groundColor.clone(),loopBounce=new T.Color(0xfff4e4)
  const sun=new T.DirectionalLight(0xfff1d6,2.42)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.normalBias=.019
  sun.shadow.bias=-.00013
  sun.shadow.radius=2
  Object.assign(sun.shadow.camera,{left:-23,right:23,bottom:-23,top:23,near:1,far:190})
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(hemi,sun,sun.target)
  const land=landFor(track)
  const sky=createSky(scene,land,track)
  const islands=createIslands(scene,land,[],surfaces)
  const landmarks=track.id?createLandmarks(scene,track,land):null
  const road=createRoad(scene,track,items,surfaces)
  const coins=rings(scene,items,track)
  const fox=createFox()
  scene.add(fox.root)
  const fx=effects(scene,track)
  const blob=new T.Mesh(new T.PlaneGeometry(2,1.25).rotateX(-PI/2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;void main(){gl_FragColor=vec4(.044,.087,.18,.48*pow(1.-smoothstep(.07,1.,length(p)),1.3));}`
  }))
  scene.add(blob)
  let ratio=1
  function resize(scale=1){
    const w=innerWidth,h=innerHeight
    camera.aspect=w/h
    ratio=Math.min(devicePixelRatio,Math.sqrt(3280000/(w*h)))*scale
    renderer.setPixelRatio(ratio)
    renderer.setSize(w,h,false)
    camera.updateProjectionMatrix()
  }
  resize()
  function draw(p,state,t,dt){
    const show=state==='title'||state==='finish'
    const f=track.sample(show?0:p.s)
    if(show)f.p.copy(podium)
    const fast=!show&&!p.stun&&(p.boost||p.pad>0||p.dashed)
    const x=show?0:p.x
    const height=show?0:p.y
    fox.root.position.copy(f.at(x,height+.015))
    fox.root.quaternion.copy(f.q)
    fox.root.rotateY(show?-.27:PI-p.steer*.26)
    fox.update(t,{...p,mode:show?state:p.y>0?'jump':'run',boost:fast})
    blob.position.copy(f.at(x,.035))
    blob.quaternion.copy(f.q)
    blob.scale.setScalar(1/(1+height*.15))
    if(show){
      const portrait=camera.aspect<1.1
      const dist=portrait?Math.max(4.68,2.07/camera.aspect):Math.max(3.42,4.35/camera.aspect)
      camera.fov=portrait?57:46
      camera.up.copy(f.normal)
      const offset=portrait?0:Math.min(1.9,dist*camera.aspect*.196)
      const lift=portrait?1.42:state==='finish'?1.14:1.04
      camera.position.copy(f.at(x-offset+.065*sin(t*.4),lift+(portrait?.51:.27)+.035*sin(t*.75),-dist))
      camera.lookAt(f.at(x-offset,lift,.02))
    }else{
      const target=56+Math.min(1,p.speed/67)*11+(fast?6:0)+(camera.aspect<1?12:0)
      camera.fov=T.MathUtils.damp(camera.fov,target,7,dt)
      camera.up.copy(f.normal).applyAxisAngle(f.f,-.54*f.bank)
      const dist=6.15+p.speed*.027
      const back=track.sample(p.s-dist)
      const front=track.sample(p.s+7)
      camera.position.copy(back.at(x*.76,3.37+height*.67+p.speed*.009))
      const aim=front.at(x*.54,1.22+height*.65)
      camera.lookAt(aim)
    }
    camera.updateProjectionMatrix()
    // Increase bounced sunlight gradually on the underside of a loop.
    // Only change the ground lobe so the sunlit islands keep their exposure.
    const inversion=T.MathUtils.smoothstep(-f.normal.y,-.65,1)
    hemi.groundColor.copy(seaBounce).lerp(loopBounce,inversion).multiplyScalar(1+.39*inversion)
    sun.target.position.copy(f.at(0,0,show?1:9))
    sun.position.copy(sun.target.position).add(vec(-46,78,37))
    sky(camera,t)
    road(camera,show?f.p:null)
    islands.update(camera)
    landmarks?.(camera,t)
    coins(show?-200:p.s,t)
    fx.update(p,t,dt,fast)
    renderer.render(scene,camera)
  }
  function dispose(){
    const resources=new Set()
    const keep=new Set(Object.values(surfaces))
    scene.traverse(node=>{
      if(node.geometry)resources.add(node.geometry)
      if(node.isInstancedMesh)resources.add(node)
      if(!node.material)return
      for(const mat of [node.material].flat()){
        if(keep.has(mat)||resources.has(mat))continue
        resources.add(mat)
        for(const value of Object.values(mat))if(value?.isTexture)resources.add(value)
        for(const uniform of Object.values(mat.uniforms??{})){
          if(uniform.value?.isTexture)resources.add(uniform.value)
        }
      }
    })
    for(const resource of resources)resource.dispose()
    sun.shadow.dispose()
    renderer.renderLists.dispose()
    scene.clear()
  }
  return {renderer,surfaces,draw,resize,dispose,fx,camera,scene}
}
