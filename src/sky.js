import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function waterMap(islands, track) {
  // Each texel holds the proximity of the nearest beach, plus a broad occlusion
  // term offset opposite the sun. Both are reused by every wave in the lagoon.
  const size=1024, bytes=new Uint8Array(size*size*4)
  for (const {x,z,r,h} of islands) {
    const left=Math.round(x+640), top=Math.round(z+512), limit=Math.ceil(r*2+20)
    for(let j=Math.max(0,top-limit);j<Math.min(size,top+limit);j++){
      for(let i=Math.max(0,left-limit);i<Math.min(size,left+limit);i++) {
        const idx=(j*size+i)*4, dx=i-left,dz=j-top
        const d=Math.hypot(dx,dz)-r
        bytes[idx]=Math.max(bytes[idx],255*Math.max(0,1-Math.max(0,d-1)/(r*.57+8)))
        bytes[idx+1]=Math.max(bytes[idx+1],255*T.MathUtils.clamp((r-Math.hypot(dx-h*.51,dz+h*.31))/6+.4,0,1))
      }
    }
  }
  // Project the bridge onto the sea once. Blue stores penumbra, alpha pier contact.
  function shade(x,z,r,channel){
    const cx=x+640,cz=z+512
    const d=Math.ceil(r+2)
    for(let j=Math.floor(cz)-d;j<=cz+d;j++){
      for(let i=Math.floor(cx)-d;i<=cx+d;i++){
        if(i<0||i>=size||j<0||j>=size)continue
        const k=(j*size+i)*4+channel
        const distance=Math.hypot(i+.5-cx,j+.5-cz)
        bytes[k]=Math.max(bytes[k],255*(1-T.MathUtils.smoothstep(distance,r-1.6,r+1.6)))
      }
    }
  }
  for(let s=-24;s<track.length;s+=1.5){
    const {x,y,z}=track.sample(s).p
    shade(x+y*46/78,z-y*37/78,5.7,2)
    if(track.piers.has(s)){
      shade(x,z,2.6,3)
    }
  }
  const tex=new T.DataTexture(bytes,size,size)
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}
export function createSky(scene, islands, track) {
  let seed=219
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const sky = new T.Mesh(new T.SphereGeometry(770,40,24),new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false,
    vertexShader:`varying vec3 ray;
    void main(){ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ray;
    void main(){
      vec3 r=normalize(ray);
      float t=max(r.y,0.);
      vec3 col=mix(vec3(.52,.91,1.), vec3(.014,.52,1.),1.-exp(-t*8.));
      col=mix(col,vec3(.012,.145,.89),smoothstep(.05,.68,t));
      float a=dot(r,normalize(vec3(-.62,.6,-.58)));
      col+=vec3(1.,.94,.79)*(.16*pow(max(a,0.),6.)+1.5*pow(max(a,0.),290.));
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`
  }))
  sky.renderOrder=-10
  scene.add(sky)
  const time={value:0}
  const sea=new T.Mesh(new T.PlaneGeometry(2800,2800).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:{time,shore:{value:waterMap(islands,track)}},
    vertexShader:`varying vec3 pos;
    void main(){pos=position; gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);}`,
    fragmentShader:`varying vec3 pos;
    uniform sampler2D shore;
    uniform float time;
    vec2 hash(vec2 p) {
      vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
      p3+=dot(p3,p3.yzx+33.33);
      return fract((p3.xx+p3.yz)*p3.zy);
    }
    float noise(vec2 x) {
      vec2 p=floor(x),f=fract(x);
      f=f*f*(3.-2.*f);
      return mix(mix(hash(p).x,hash(p+vec2(1,0)).x,f.x),
        mix(hash(p+vec2(0,1)).x,hash(p+1.).x,f.x),f.y);
    }
    void main(){
      vec2 x=pos.xz; float t=time*.6;
      vec3 ray=normalize(cameraPosition-pos);
      float dist=length(cameraPosition-pos);
      float n=noise(x*.055+vec2(t*.07,0.));
      float n2=noise(x*vec2(.36,.57)-t*.32);
      float ripple=noise(x*vec2(.57,2.7)+vec2(n,t)+n2);
      vec4 bank=texture2D(shore,(x+vec2(640.,512.))*(1./1024.));
      float reef=smoothstep(.05,1.,bank.r+n*.25);
      vec3 col=mix(vec3(.0,.34,.71),vec3(.0,.9,.77),.24+n*.54+ray.y*.34+n2*.17);
      col=mix(col,vec3(.08,1.,.78),reef*.8);
      col*=1.-max(.51*bank.g,.35*bank.b);
      col*=1.-.56*bank.a;
      col+=.49*smoothstep(.32,.54,bank.a+.26*ripple)*(1.-smoothstep(.51,.79,bank.a));
      // Suppress subpixel glints as wave crests recede toward the horizon.
      vec2 footprint=fwidth(x);
      float clarity=1.-smoothstep(.28,1.45,dot(footprint,vec2(.57,2.7)));
      float swell=1.-smoothstep(.32,1.40,dot(footprint,vec2(.36,.57)));
      col+=smoothstep(.74,.82,ripple)*(.026+n*.083)*clarity;
      col+=smoothstep(.78,.94,n2)*.14*swell*(1.-clarity);

      float surf=1.-smoothstep(.014,.05,abs(fract(bank.r*3.5-t*.35+n*.2+n2*.35)-.5));
      col+=.45*surf*smoothstep(.74,1.,bank.r);
      float light=smoothstep(.0,1.,dot(ray,normalize(vec3(.5,.4,.8))));
      float glitter=smoothstep(.85,.945,ripple*.85+n2*.15+.043*light);
      col+=glitter*(.58+.93*light)*clarity;
      col=mix(col,vec3(.006,.32,.82),smoothstep(45.,260.,dist)*.83);
      col=mix(col,vec3(.54,.9,1.),smoothstep(245.,660.,dist));
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`
  }))
  scene.add(sea)
  // Silhouettes are built from overlapping lobes. Use the height within a cloud
  // to shade the base as one soft volume, preserving bright scalloped edges.
  const clouds=[]
  const lobe=new T.SphereGeometry(1,14,10)
  for(let i=0;i<34;i++) {
    const a=i*2.4, r=450+rand()*110, scale=rand()*1.35+.43
    const h=25+rand()**2*131
    for(let j=0;j<14;j++){
      const dx=(rand()-.5)*110*scale, size=(10+rand()*19)*scale*(1-Math.abs(dx)/scale*.01)
      const dy=size*(.15+rand()*.65)
      const geo=lobe.clone().scale(size*1.55,size*.94,size)
      const p=geo.attributes.position, c=[]
      for(let k=0;k<p.count;k++) {
        const t=T.MathUtils.smoothstep((p.getY(k)+dy)/scale,-15,19)
        c.push(.52+t*.61,.81+t*.32,1.)
      }
      geo.setAttribute('color',new T.Float32BufferAttribute(c,3))
      geo.translate(dx,h+dy,r+rand()*24).rotateY(a)
      clouds.push(geo)
    }
  }
  const cloud=new T.Mesh(mergeGeometries(clouds),new T.MeshBasicMaterial({vertexColors:true,fog:false}))
  scene.add(cloud)
  const birds=[]
  const wing=new T.BufferGeometry()
  wing.setAttribute('position',new T.Float32BufferAttribute([0,0,.13,.58,.19,.08,1.14,.085,-.22, .55,.16,-.18,0,0,-.14],3))
  wing.setIndex([0,1,3,1,2,3,0,3,4])
  const birdMat=new T.MeshBasicMaterial({color:0xfffdf5,side:T.DoubleSide})
  for(let i=0;i<30;i++){
    const body=new T.Group()
    const a=new T.Mesh(wing,birdMat),b=a.clone()
    b.scale.x=-1
    body.add(a,b)
    body.scale.setScalar(1+rand()*.9)
    scene.add(body)
    const [x,y,z]=[[9,34,-49],[-42,24,-92],[136,29,-132],[-125,34,-220],[140,31,80],[-236,35,24],[-376,43,-50],[-448,35,-167]][i>>2]
    birds.push({body,a,b,x:x+rand()*12,y:y+rand()*5,z:z+rand()*10,i})
  }
  return (camera,t)=>{
    time.value=t
    sky.position.copy(camera.position)
    cloud.position.set(camera.position.x,0,camera.position.z)
    cloud.rotation.y=t*.001
    for(const {body,a,b,x,y,z,i} of birds){
      const u=t*.14+i*.09
      body.position.set(x+Math.sin(u)*20,y+Math.sin(u*2),z+Math.cos(u)*12)
      body.rotation.y=u+1.57
      body.rotation.z=.17*Math.sin(u)
      a.rotation.z=.19*Math.sin(t*5+i)*Math.max(0,Math.cos(3*u))+.09
      b.rotation.z=-a.rotation.z
    }
  }
}
