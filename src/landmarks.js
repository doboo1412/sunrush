import * as T from 'three'

const {cos,sin,PI,abs,max,min}=Math
const V=(...xyz)=>new T.Vector3(...xyz)
const tau=2*PI, up=V(0,1,0), axis=V(0,0,1)
const turn=(a,dir=axis)=>new T.Quaternion().setFromAxisAngle(dir,a)
const white=0xfff8df, navy=0x153e68, blue=0x117bd5, cyan=0x04dada
const red=0xff3a3a, pink=0xff3178, gold=0xffba0c, orange=0xff6317
const paint=[red,blue,gold,cyan,pink,orange]
const box=new T.BoxGeometry(), ball=new T.SphereGeometry(1,10,6)
const stone=new T.IcosahedronGeometry(1,0)
const cylinders=new Map()
function column(top,sides){
  const key=top+'/'+sides
  if(!cylinders.has(key))cylinders.set(key,new T.CylinderGeometry(top,1,1,sides))
  return cylinders.get(key)
}

// Accumulate indexed shapes directly in a section's coordinate system. Most
// parts share a single sunlit material, including the two sides of the cloth.
class Batch {
  pos=[]; rgb=[]; indices=[]
  frame(p,yaw=0,scale=1){
    this.origin=p
    this.yaw=turn(yaw,up)
    this.scale=scale
    return this
  }
  world(v){
    return v.multiplyScalar(this.scale).applyQuaternion(this.yaw).add(this.origin)
  }
  shape(g,hex,p,size,q){
    const pos=g.attributes.position, start=this.pos.length/3
    const matrix=new T.Matrix4().compose(this.world(p),q?this.yaw.clone().multiply(q):this.yaw,size.multiplyScalar(this.scale))
    const v=V(), c=new T.Color(hex)
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i)
      const shade=.905+.12*v.y
      v.applyMatrix4(matrix)
      this.pos.push(v.x,v.y,v.z)
      this.rgb.push(c.r*shade,c.g*shade,c.b*shade)
    }
    if(g.index)for(const idx of g.index.array)this.indices.push(start+idx)
    else for(let i=0;i<pos.count;i++)this.indices.push(start+i)
  }
  oval(hex,x,y,z,w,h=w,d=w,q){
    this.shape(ball,hex,V(x,y,z),V(w,h,d),q)
  }
  block(hex,x,y,z,w,h,d,q){
    this.shape(box,hex,V(x,y,z),V(w,h,d),q)
  }
  shaft(hex,x,y,z,r,h,top=1,sides=12,q){
    this.shape(column(top,sides),hex,V(x,y,z),V(r,h,r),q)
  }
  pole(hex,a,b,r,top=1,sides=8){
    const dir=b.clone().sub(a)
    this.shape(column(top,sides),hex,a.clone().lerp(b,.5),V(r,dir.length(),r),
      new T.Quaternion().setFromUnitVectors(up,dir.normalize()))
  }
  face(hex,...points){
    const start=this.pos.length/3,c=new T.Color(hex)
    for(const p of points){
      this.world(p)
      this.pos.push(p.x,p.y,p.z)
      this.rgb.push(c.r,c.g,c.b)
    }
    for(let i=2;i<points.length;i++)this.indices.push(start,start+i-1,start+i)
  }
  mesh(parent,mat){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    const mesh=new T.Mesh(g,mat)
    mesh.receiveShadow=true
    parent.add(mesh)
    return mesh
  }
}

function shallows(b,r){
  b.oval(0xb8fff7,0,-.19,0,r,.31,r*.81)
  b.oval(white,0,-.13,0,r*.94,.34,r*.76)
}

function cay(b,i){
  shallows(b,9)
  b.oval(0xffdb78,0,-.28,0,8.1,1.72,6.25)
  for(const side of [-1,1]){
    const h=side<0?14:10, x=side*3.5
    b.pole(0xa35d35,V(side,1,0),V(x,h,0),.43,.49)
    for(let k=0;k<12;k++){
      const a=k*2.4+i,l=4.8+sin(k*3.9),lift=k%3*1.35
      const p=(t,u)=>V(x+sin(a)*l*t+u*cos(a),h+lift*t+5*t-6*t*t-.42*abs(u),cos(a)*l*t-u*sin(a))
      const c=[0x29b950,0x70ce18,0x188847][k%3]
      for(const sign of [-1,1]){
        b.face(c,p(0,0),p(.48,0),p(.48,sign))
        b.face(c,p(.48,0),p(1,0),p(.48,sign))
      }
    }
    for(let j=-1;j<=1;j++)b.oval(orange,x+j*.46,h-.61,.23,.44,.57,.44)
  }
  for(const side of [-1,1]){
    const x=3.1*side
    b.shaft(white,x,2.45,3,.11,3.65)
    const rim=j=>V(x+2.27*sin(j*PI/6),3.38,3+2.27*cos(j*PI/6))
    for(let j=0;j<12;j++)b.face(j%2?white:side<0?pink:cyan,rim(j),rim(j+1),V(x,4.44,3))
    b.oval(gold,x,4.47,3,.2)
  }
}

function yacht(b,i){
  const c=paint[i%6]
  b.oval(0x9ffff7,0,0,0,8,.16,2.8)
  b.oval(white,0,.03,0,7.5,.2,2.36)
  b.oval(navy,0,.36,0,6.9,1.53,2.17)
  b.oval(c,0,.86,0,7.1,1.32,2.24)
  b.oval(white,0,1.41,0,7.2,.94,2.25)
  b.block(white,-1.8,2.37,0,4.1,1.42,2.67)
  b.block(navy,-1.8,2.75,0,4.17,.55,2.71)
  b.block(white,-1.8,3.17,0,4.65,.36,3.05)
  b.shaft(navy,.44,10,0,.14,16.4,.71)
  b.face(red,V(.43,18.17,0),V(-2.7,17.48,.31),V(.43,16.96,0))
  // Broadside sails billow along the chord, with contrasting racing stripes.
  for(const side of [-1,1]){
    const sail=(u,v)=>V(.43+side*(.22+u*(1-v)*(side<0?7:5.7)),
       (side<0?3.7:2.72)+v*13,u*(1-v)*.82+sin(PI*u)*(1-v)*1.35)
    const bands=[0,.09,.21,.47,.55,.94,1]
    for(let j=0;j<6;j++)for(let k=0;k<4;k++){
      const lo=bands[j],hi=bands[j+1],a=k/4,d=a+.25
      const stripe=side<0?[c,white,c,gold,white,c]:[white,c,white,white,c,white]
      b.face(stripe[j],sail(a,lo),sail(d,lo),sail(d,hi),sail(a,hi))
    }
  }
}

function buoy(b,i){
  const c=i%3?red:blue
  shallows(b,4.85)
  b.shaft(navy,0,.6,0,3.4,1.52,.89,16)
  b.shaft(c,0,1.55,0,3.24,.73,.94,16)
  b.shaft(white,0,2.11,0,3.11,.43,.96,16)
  for(let k=0;k<4;k++){
    const a=PI*(k+.5)/2
    b.pole(c,V(2.5*sin(a),2,2.5*cos(a)),V(sin(a),10,cos(a)),.24)
  }
  b.shaft(white,0,5.36,0,1.92,.75,.94)
  b.shaft(c,0,6.36,0,1.81,1.26,.85)
  b.shaft(navy,0,10,0,1.93,.51)
  b.shaft(gold,0,11.21,0,1.21,2.19)
  b.shaft(white,0,11.2,0,1.24,.82)
  b.shaft(c,0,12.8,0,1.9,1.25,.22)
  b.shaft(navy,0,14.63,0,.1,3)
  b.face(c,V(0,16,0),V(4.2,15.18,.51),V(0,14.25,0))
}

function coral(b,i){
  shallows(b,8.92)
  b.oval(0xf8b576,0,.13,0,7.5,1.65,5.6)
  function branch(x,y,z,angle,length,r,depth,c){
    const tip=V(x+length*sin(angle),y+length*cos(angle),z+.43*sin(angle*5))
    b.pole(c,V(x,y,z),tip,r,.8,7)
    b.oval(depth?c:0xffb58a,tip.x,tip.y,tip.z,r*.83)
    if(!depth)return
    for(const side of [-1,1]){
      const a=angle*.55+side*(.5+.23*cos(x+depth))
      branch(tip.x,tip.y,tip.z,a,length*(.68+.1*side),r*.69,depth-1,c)
    }
  }
  branch(0,.7,-1,.13*sin(i),5.6,1.18,3,i%2?red:pink)
  branch(-4,.4,1,-.26,3.25,.82,2,orange)
  branch(3,.6,2,.24,3.1,.69,2,i%2?pink:gold)
  for(let j=0;j<7;j++)b.oval(j%2?0x944dd3:0xff6945,1.4*j-4,1.27,2.7,.71,1.4+.56*sin(j*3.72),.71,turn(.25*cos(j)))
}

function windmill(b,height){
  shallows(b,10)
  b.shaft(0xcd8f57,0,height*.5,0,8.2,height, .83,10)
  b.shaft(0x8ccd30,0,height,0,7.28,.93,.96)
  b.shaft(white,0,height+9,0,5.17,18,.58,16)
  b.shaft(blue,0,height+3,0,4.99,.94,.96,16)
  b.shaft(blue,0,height+18.21,0,3.58,.82)
  b.shaft(red,0,height+20.78,0,4.47,4.67,.04,16)
  b.oval(gold,0,height+23.1,0,.56)
  for(let k=0;k<8;k++){
    const a=k*PI/4
    for(const y of [6,12]) {
      const r=5.18-y*.12
      b.block(navy,r*sin(a),height+y,r*cos(a),1.22,1.99,.23,turn(a,up))
      b.block(blue,r*sin(a),height+y-1,r*cos(a),1.63,.23,.69,turn(a,up))
    }
  }
  b.pole(navy,V(0,height+16,2.8),V(0,height+16,5.72),.62)
}
function rotor(b){
  for(let i=0;i<4;i++){
    const a=PI*i/2
    const p=(x,y,z)=>V(x*cos(a)-y*sin(a),x*sin(a)+y*cos(a),z)
    b.pole(navy,p(0,0,0),p(0,12,0),.2)
    for(const [start,end,color] of [[2,3,gold],[3,8.9,white],[8.9,10.5,blue],[10.5,12,white]]){
      b.face(color,p(0,start,0),p(-.24*start,start,.37),p(-.24*end,end,.37),p(0,end,0))
    }
    b.pole(navy,p(-.48,2,.37),p(-2.88,12,.37),.1)
  }
  b.oval(gold,0,0,0,1.44,1.44,.87)
  b.oval(red,0,0,.65,.87,.87,.61)
}

function balloon(b,i){
  const c=paint[i%6],alt=paint[(i+2)%6]
  b.shaft(0xad5534,0,1.55,0,1.65,3,1.23,8)
  b.shaft(gold,0,2.95,0,2.13,.48,1,8)
  for(const x of [-1,1])for(const z of [-1,1])b.pole(navy,V(x,3,z),V(x*2,8,z*2),.11)
  b.shaft(navy,0,7.6,0,2.75,1)
  b.oval(orange,0,6.68,0,.65,1,.65)
  const rows=[[7.8,2.55],[10,4.6],[13.8,7.75],[16,8.65],[18,8.92],[20,8.91],[22,8.6],[25,7.32],[27,5.34],[28.25,2.64],[28.61,0]]
  function point(k,j){
    const [y,r]=rows[j], a=k*tau/32
    const d=r*(k%2?1:.974)
    return V(sin(a)*d,y,cos(a)*d)
  }
  for(let k=0;k<32;k++)for(let j=0;j<rows.length-1;j++){
    const panel=(k>>1)%2?white:c
    const color=j===4?alt:j===3||j===5?white:panel
    b.face(color,point(k,j),point(k+1,j),point(k+1,j+1),point(k,j+1))
  }
}

function stacks(b,i){
  shallows(b,9)
  for(let j=0;j<7;j++){
    const x=5.3*cos(j*2.41),z=4*sin(j*2.41)
    const h=4+sin(j*1.62+i)*2.4
    b.shaft(j%2?0x62748e:0x474f73,x,h/2,z,2.57,h,.73,6)
    b.shaft(0xa7c13b,x,h,z,2,.45,.85,6)
  }
  b.shaft(0x38426a,0,5.9,0,4,12,.69,7)
  b.shaft(0x88bc38,0,12,0,2.93,.61,.91,7)
  b.shaft(white,0,15.3,0,.17,7)
  b.oval(gold,0,19,0,.4)
  for(let j=0;j<6;j++){
    const p=k=>V(.2+k*1.25,18-1.8*(k/6)**2,.74*sin(k*1.25))
    b.pole(j%2?white:orange,p(j),p(j+1),.92-j*.096,.91,10)
  }
}

function flower(b,x,y,z,i){
  const c=[pink,white,red,0xff8ccd][i%4]
  for(let j=0;j<5;j++){
    const a=j*tau/5+i
    b.shape(stone,c,V(x-.58*sin(a),y+.58*cos(a),z),V(.5,.68,.37),turn(a))
  }
  b.oval(gold,x,y,z+.24,.43)
}

// Twin arches and flower trellises stand on independent pylons. The curved
// span is well above a full spring jump, even near the edge of the deck.
function arch(b,deck,flowers,twin){
  const hue=flowers?0x176ccc:twin?0x7f40da:blue
  for(const sign of [-1,1]){
    const x=sign*9.75
    b.shaft(navy,x,.71,0,2.01,1.7)
    b.shaft(gold,x,1.65,0,1.96,.55)
    b.shaft(white,x,(deck+11)*.5,0,1.65,deck+11,.75)
    for(const y of [deck-.25,deck+4.5,deck+10.69]){
      b.shaft(hue,x,y,0,1.71,1.58)
      b.shaft(gold,x,y+.73,0,1.72,.26)
    }
    if(flowers){
      for(let j=0;j<7;j++){
        const px=x+cos(j*1.13)*.83,py=deck+1.66*j
        b.shape(stone,j%2?0x76cb2c:0x22994a,V(px,py,1.05),V(1.37,1.48,1))
        flower(b,px,py,1.94,j)
      }
    }
  }
  const arc=(j,r=9.75,z=0)=>V(r*cos(j*PI/24),deck+11+r*sin(j*PI/24),z)
  for(let j=0;j<24;j++){
    b.pole(hue,arc(j),arc(j+1),1.53,1,10)
    b.pole(gold,arc(j,10.55,1.17),arc(j+1,10.55,1.17),.29)
    b.pole(white,arc(j,8.74,1.13),arc(j+1,8.74,1.13),.28)
    const p=arc(j+.5,9.75,1.45)
    if(flowers){
      b.shape(stone,j%3?0x24983c:0x79d633,p.clone(),V(1.43,1.48,.96))
      if(!(j%2))flower(b,p.x,p.y,p.z+.71,j/2)
    }else if(j%3===1){
      b.block(white,p.x,p.y,p.z,1.03,1.12,.48,turn(PI/4+(j+.5)*PI/24))
    }
  }
  if(!flowers){
    const y=deck+21.6
    b.oval(gold,0,y,1.5,3.1,3.1,.76)
    b.oval(navy,0,y,2.01,2.72,2.72,.64)
    for(let j=0;j<2;j++)b.block(j?gold:white,j?1:-1,y,2.65,2.1,2.1,.18,turn(PI/4))
  }
}

function bunting(b,deck,i){
  for(const sign of [-1,1]){
    const x=8.42*sign
    b.shaft(navy,x,.7,0,1.41,1.7)
    b.shaft(white,x,(deck+19)*.5,0,.23,deck+19)
    b.oval(gold,x,deck+19.17,0,.49)
    for(let j=0;j<5;j++)for(let k=0;k<3;k++){
      const p=(u,v)=>V(x+sign*u*1.08,deck+18.81-v*1.05,.35*sin(u*1.2))
      b.face((j+k)%2?white:navy,p(j,k),p(j+1,k),p(j+1,k+1),p(j,k+1))
    }
    for(let j=0;j<3;j++){
      b.block(j%2?cyan:blue,x,deck+2.62*j+2,0,.97,2.62,.97)
      b.block(gold,x,deck+2.62*j+3.2,0,1,.19,1)
    }
  }
  const p=j=>V((j-6)*1.404,deck+16+2.7*((j-6)/6)**2,0)
  for(let j=0;j<12;j++){
    const a=p(j),d=p(j+1)
    b.pole(navy,a,d,.052)
    b.face(paint[(i+j)%6],a,d,p(j+.5).add(V(0,-1.77,.55)))
  }
}

export function createLandmarks(scene,track,land){
  const root=new T.Group(), {id,finish,sample,loops}=track
  root.name='Coastal landmarks'
  scene.add(root)
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const batches=new Map(), spinning=[]
  function batch(s){
    // Route sections let the camera cull distant shores in a single test.
    const index=Math.floor(s/365)
    if(!batches.has(index))batches.set(index,new Batch())
    return batches.get(index)
  }
  const route=[]
  for(let s=-24;s<=track.length;s+=3)route.push({...sample(s).p,s})
  const occupied=land.map(({x,z,r})=>({x,z,r:1.29*r+1}))
  function free(p,r,s=-Infinity){
    const overlaps=(a,d)=>(p.x-a.x)**2+(p.z-a.z)**2<d*d
    return !occupied.some(o=>overlaps(o,r+o.r)) &&
      !route.some(o=>abs(o.s-s)>26&&overlaps(o,r+9))
  }
  const loop=(s,gap)=>loops.some(l=>s>l.a-gap&&s<l.b+gap)
  const yaw=f=>Math.atan2(-f.x,-f.z)

  // Avoid both branches of a crossing by testing the full route and the
  // footprint of every previously placed prop before claiming a site.
  function scatter(draw,count,radius){
    for(let i=0;i<count;i++){
      const a=42+i*(finish-74)/(count-1)
      const scale=i===0?1.14:.97+.24*cos(i*2.41)
      const r=radius*scale
      let placed=false
      for(const step of [0,16,-16,35,-35,56]){
        const s=a+step
        if(placed||s<12||s>=finish||loop(s,12))continue
        const {p,f}=sample(s)
        const side=V(-f.z,0,f.x).normalize().multiplyScalar(i%2?-1:1)
        for(const d of [r+11,-r-12,r+24,-r-26,r+44,-r-47]){
          const at=p.clone().addScaledVector(side,d)
          if(!free(at,r))continue
          occupied.push({x:at.x,z:at.z,r})
          at.y=id===8?p.y-4+sin(i*5.8)*8:0
          const view=sample(max(0,s-50)).p.sub(at)
          const angle=Math.atan2(view.x,view.z)+.29*sin(3.8*i)
          const b=batch(s).frame(at,angle,scale)
          if(id===5){
            const h=max(2,p.y/scale-5)
            windmill(b,h)
            const rotorBatch=new Batch().frame(V())
            rotor(rotorBatch)
            const mesh=rotorBatch.mesh(root,material)
            mesh.position.copy(b.world(V(0,h+16,5.77)))
            mesh.scale.setScalar(scale)
            mesh.rotation.order='YXZ'
            mesh.rotation.y=angle
            spinning.push(mesh)
          }else draw(b,i)
          placed=true
          break
        }
      }
    }
  }
  function spans(distance){
    for(let a=39,i=0;a<finish-30;a+=distance,i++){
      const paired=id===7
      for(const d of [0,25,-24,53,-54]){
        const s=a+d
        if(s<15||s>finish-40||loop(s,56))continue
        const span=paired?[sample(s),sample(s+24)]:[sample(s)]
        const r=id===10?14.3:12.9
        if(span.some(({p,f,bank},k)=>abs(bank)>.19||abs(f.y)>.23||!free(p,r,s+24*k)))continue
        for(const [k,{p,f}] of span.entries()){
          occupied.push({x:p.x,z:p.z,r})
          const b=batch(s).frame(V(p.x,0,p.z),yaw(f))
          if(id===10)bunting(b,p.y,i)
          else arch(b,p.y,id===6,k)
        }
        break
      }
    }
  }
  switch(id){
    case 1: scatter(cay,19,10); break
    case 2: scatter(yacht,29,8); break
    case 3: scatter(buoy,25,5); break
    case 4: scatter(coral,24,9); break
    case 5: scatter(windmill,10,14); break
    case 6: spans(214); break
    case 7: spans(319); break
    case 8: scatter(balloon,19,9.3); break
    case 9: scatter(stacks,31,9); break
    case 10: spans(156); break
  }
  for(const b of batches.values())b.mesh(root,material)
  return (camera,t)=>{
    for(let i=0;i<spinning.length;i++)spinning[i].rotation.z=.51*i+t*(.48+.044*(i%4))
    if(id===8)root.position.y=1.64*sin(t*.42)
  }
}
