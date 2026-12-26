import { Vector3, Quaternion, Matrix4, CatmullRomCurve3, MathUtils } from 'three'

import { levels } from './levels.js'

const vec = (...args) => new Vector3(...args)
const up = vec(0,1,0), {clamp, smoothstep} = MathUtils
export const width = 5.5

// Uniform distance samples shared by the simulation, the ribbon mesh and the camera.
// Keep the lateral axis continuous through the vertical tangent on each corkscrew.
export function makeTrack(id=0) {
  const level=levels[id]
  const path = [], loops = []
  let length = 0
  function add(p, side = null) {
    const last = path.at(-1)
    if (last) {
      const ds = last.p.distanceTo(p)
      if (ds < .0001) return
      length += ds
    }
    path.push({p, side, s:length})
  }
  function section(points) {
    const curve = new CatmullRomCurve3(points.map(p=>vec(...p)))
    curve.arcLengthDivisions = points.length*128
    const n = Math.ceil(curve.getLength()*1.8)
    for (let i=0; i<=n; i++) add(curve.getPointAt(i/n))
  }
  function loop(dx,dz,r,shift) {
    const start = path.at(-1).p, f = vec(dx,0,dz).normalize()
    const side = f.clone().cross(up)
    const a = length
    for (let i=1;i<=400;i++) {
      const t = i/400, theta = t*Math.PI*2
      const center = start.clone().addScaledVector(f,r*Math.sin(theta))
      center.y += r*(1-Math.cos(theta))
      center.addScaledVector(side,shift*smoothstep(t,0,1))
      add(center, side)
    }
    loops.push({a,b:length,r})
    return path.at(-1).p.toArray()
  }
  if(level.route){
    let points=[[0,15,0],[0,15,-12]]
    for(const point of level.route){
      if(point.radius){
        section(points)
        const [x,,z]=points.at(-1), [px,,pz]=points.at(-2)
        const exit=loop(x-px,z-pz,point.radius,point.offset)
        points=[exit]
      }else{
        const [x,z,y]=point
        points.push([x,y,z])
      }
    }
    section(points)
  }else{
    section([[0,15,-0],[0,15,-13],[1.5,13,-26],[18,8,-48],[51,9,-72],[63,13,-94],[57,14,-115],[37,11,-129],[10,10,-132],[-13,10,-132]])
    const end1 = loop(-1,0,26,18)
    section([end1,[-41,10,-150],[-80,15,-162],[-106,25,-204],[-95,23,-240],[-53,10,-274],[10,6,-266],[64,7,-230],[122,15,-216],[155,24,-193],[163,30,-146],[141,28,-98],[132,17,-52],[149,9,-9],[209,7,26],[235,11,60],[224,16,95],[185,17,120],[144,14,120],[77,14,120]])
    const end2 = loop(-1,0,32,20)
    section([end2,[45,14,100],[8,20,91],[-43,32,77],[-94,23,85],[-133,14,100],[-174,9,89],[-209,8,45],[-195,12,-17],[-150,19,-53],[-119,24,-95],[-133,21,-155],[-185,11,-180],[-235,6,-165],[-268,8,-109],[-274,13,-36],[-300,21,25],[-361,25,65],[-423,14,45],[-457,12,0],[-461,12,-75],[-461,12,-140]])
  }
  const finish = length-34
  const start = path[0].p
  for (let i=1;i<=48;i++) path.unshift({p:start.clone().add(vec(0,0,i*.5)),s:-i*.5})
  const mat = new Matrix4()
  for (let i=0;i<path.length;i++) {
    const at = d=>path[clamp(i+d,0,path.length-1)].p
    const row=path[i]
    const f=at(1).clone().sub(at(-1)).normalize()
    let side, bank=0
    if (row.side) {
      side=row.side.clone().addScaledVector(f,-row.side.dot(f)).normalize()
    } else {
      side=f.clone().cross(up).normalize()
      const after=at(15).clone().sub(at(0)).normalize()
      const before=at(0).clone().sub(at(-15)).normalize()
      bank = clamp(after.sub(before).dot(side)*.68,-.39,.39)
      for(const {a,b} of loops) bank*=smoothstep(Math.min(Math.abs(row.s-a),Math.abs(row.s-b)),0,13)
      side.applyAxisAngle(f,bank)
    }
    const n = side.clone().cross(f).normalize()
    row.q = new Quaternion().setFromRotationMatrix(mat.makeBasis(side,n,f.negate()))
    row.bank=bank
  }
  function sample(s) {
    let l=0, r=path.length-1
    while(r-l>1){const m=(l+r)>>1; if(path[m].s<=s)l=m; else r=m}
    const a=path[l],b=path[r], t=clamp((s-a.s)/(b.s-a.s),0,1)
    const q=a.q.clone().slerp(b.q,t)
    const p=a.p.clone().lerp(b.p,t)
    const right=vec(1,0,0).applyQuaternion(q), normal=vec(0,1,0).applyQuaternion(q)
    const f=vec(0,0,-1).applyQuaternion(q)
    return {p,q,right,normal,f,bank:a.bank+(b.bank-a.bank)*t,
      at:(x=0,y=0,z=0)=>p.clone().addScaledVector(right,x).addScaledVector(normal,y).addScaledVector(f,z)}
  }
  // Keep supports and their baked contact shadows out of lower decks.
  const piers = new Set()
  for(let s=-24;s<length;s+=27){
    if(loops.some(l=>s>=l.a-3&&s<l.b+5))continue
    const {x,y,z}=sample(s).p
    if(!path.some(row=>row.p.y<y-5 && Math.abs(row.s-s)>35 &&
      (row.p.x-x)**2+(row.p.z-z)**2<9**2))piers.add(s)
  }
  return {id,level,sample,loops,length,finish,piers}
}
