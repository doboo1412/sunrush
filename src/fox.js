import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, PI, abs } = Math
const tau = 2 * PI
const apricot = 0xff841a, red = 0xed4712, gold = 0xffbf19
const cream = 0xfff6de, white = 0xfffdfa, ink = 0x141431
const navy = 0x16234b, blue = 0x1052bb, azure = 0x098bfe, ice = 0x10f8ff, sea = 0x00cbef
const v = (x, y, z) => new T.Vector3(x, y, z)

// All profiles are authored in metres. A row is [height, half-width, depth, x, z].
// The rows can also be sampled in reverse on a concave side, as on the ears.
function group(parent, x=0, y=0, z=0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x,y,z)
  return g
}
function surface(n, m, sample) {
  const vertices = [], triangles = []
  for (let j=0; j<=m; j++) for (let i=0; i<n; i++) {
    const p = sample(i*tau/n, j/m, j)
    vertices.push(p.x, p.y, p.z)
    if (j<m) {
      const a = j*n+i, b = j*n+(i+1)%n
      triangles.push(a,a+n,b,b,a+n,b+n)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setIndex(triangles)
  g.computeVertexNormals()
  return g
}

export function createFox() {
  const root = new T.Group()
  const spin = group(root,0,1)
  const pelvis = group(spin,0,-.5)
  const chest = group(pelvis)
  const head = group(chest,0,.59)
  const tail = group(pelvis,0,.092,-.12)
  const materials = [
    new T.MeshStandardMaterial({vertexColors:true, roughness:.77}),
    new T.MeshStandardMaterial({vertexColors:true, roughness:.38, metalness:.045}),
    new T.MeshBasicMaterial({vertexColors:true})
  ]
  // Fur receives a warm bounce from below and a broad, sunlit grazing edge.
  // The dark seam keeps the silhouette legible against both water and sky.
  materials[0].onBeforeCompile = shader => {
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 V = normalize(vViewPosition);
      float f = 1.0 - clamp(dot(normal, V), 0., 1.);
      float fuzz = f * f * (.5 + .5 * normal.y);
      outgoingLight += vec3(.8, .40, .2) * diffuseColor.rgb * fuzz
        + vec3(.056, .018, .006) * diffuseColor.rgb;
      outgoingLight *= 1. - .30 * smoothstep(.68, 1., f);
      #include <opaque_fragment>
    `)
  }
  // Bake local gradients into vertex colours, then collapse fixed details down to
  // one geometry per surface finish per animated joint.
  const batches = new Map()
  function piece(parent, geometry, color, x=0, y=0, z=0, rotation=[0,0,0], finish=0) {
    const position = geometry.attributes.position
    const c = new T.Color(), colors = []
    const gradient = typeof color === 'function'
    if (!gradient) c.set(color)
    for (let i=0; i<position.count; i++) {
      if (gradient) c.copy(color(position.getX(i), position.getY(i), position.getZ(i), i))
      colors.push(c.r,c.g,c.b)
    }
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors,3))
    geometry.deleteAttribute('uv')
    geometry.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rotation)))
    geometry.translate(x,y,z)
    if (!batches.has(parent)) batches.set(parent, [[],[],[]])
    batches.get(parent)[finish].push(geometry)
  }
  function ball(p, color, x,y,z, rx,ry,rz, rot, finish=0, n=16) {
    piece(p, new T.SphereGeometry(1,n,n/2+2).scale(rx,ry,rz), color, x,y,z,rot,finish)
  }
  function profile(p, color, rows, n=20, finish=0) {
    piece(p,surface(n,rows.length-1,(a,t,j)=>{
      const [y,rx,rz,x=0,z=0] = rows[j]
      return v(x+rx*cos(a),y,z+rz*sin(a))
    }), color,0,0,0,undefined,finish)
  }
  function sweep(p, color, points, n=12, steps=10, finish=0, ref=v(0,0,1)) {
    const path = new T.CatmullRomCurve3(points.map(([x,y,z])=>v(x,y,z)))
    const radius = new T.CatmullRomCurve3(points.map(([,,,r,d=r],i)=>v(i,r,d)))
    let center, axisA, axisB
    piece(p, surface(n,steps,(a,t)=>{
      if (!a) {
        center = path.getPoint(t)
        const tangent = path.getTangent(t)
        const r = radius.getPoint(t)
        axisA = v().crossVectors(tangent, ref).normalize()
        axisB = v().crossVectors(axisA,tangent).normalize().multiplyScalar(r.z)
        axisA.multiplyScalar(r.y)
      }
      return center.clone().addScaledVector(axisA,cos(a)).addScaledVector(axisB,sin(a))
    }), color,0,0,0,undefined,finish)
  }
  function fade(a,b,f) {
    const start = new T.Color(a), end = new T.Color(b), c = new T.Color()
    return (...pt)=>c.lerpColors(start,end,T.MathUtils.clamp(f(...pt),0,1))
  }
  function disc(p, color, x,y,z, r,d, finish=1, radiusBottom=r) {
    piece(p,new T.CylinderGeometry(r,radiusBottom,d,28),color,x,y,z,[PI/2,0,0],finish)
  }
  function loop(p, color, x,y,z,r,d,finish=1) {
    piece(p,new T.TorusGeometry(r,d,6,32),color,x,y,z,undefined,finish)
  }

  // Bake warm contact shading by the ears, eye sockets, and under the forelock.
  const fur=fade(0xe6380d,0xff9119,(x,y,z)=>{
    const eye=(abs(x)-.216)**2 * 22 + (y-.39)**2 * 14
    const tuft=x*x*14 + (y-.77)**2*45
    const ao = z>0 ? .7*Math.exp(-eye)-0.04+.74*Math.exp(-tuft) : 0
    return .72 + y*.53 - ao - Math.pow(Math.abs(x)*1.68,8)*.58
  })
  piece(head, surface(64,36,(a,t)=>{
    const lat=PI*(t-.5), w=cos(lat), depth=sin(a)*w
    return v(.557*w*cos(a)*(1-.1*sin(lat)),.375+.468*sin(lat),
             depth*.466-.008-.026*sin(lat))
  }),fur)
  // The warm white markings converge beneath the snout and flare into tufts.
  profile(head,fade(0xffbf89,cream,(x,y)=>.37+y*2.73),[
    [-.093,.01,.01,0,.085],[-.078,.171,.156,0,.119],[-.034,.288,.257,0,.127],
    [.035,.405,.304,0,.139],[.119,.491,.331,0,.145],[.18,.512,.328,0,.143],
    [.224,.5,.302,0,.14],[.255,.466,.284,0,.14],[.258,.22,.22,0,.14]
  ],36)
  const eyes=[], lashes=[], ears=[], arms=[], legs=[], flaps=[]
  for (const s of [-1,1]) {
    // Swept cheek feathers deliberately read from the chase camera too.
    for (let k=0;k<2;k++) {
      const y=.163+.103*k
      sweep(head,fade(0xffd299,cream,(x,y,z)=>y*3+z*2),[
        [s*.268,y+.015,.072,.116,.149],
        [s*.42,y-.025,.077,.12,.175],
        [s*(.548+.034*k),y-.014,.072,.068,.102],
        [s*(.621+.045*k),y+.025,.036,.027,.049],
        [s*(.654+.04*k),y+.067,.01,.001,.001]
      ],14,12)
    }
    const ear=group(head,s*.332,.65,-.011)
    ears.push(ear)
    // Raised border and inset conch share an outline, with a dark chocolate tip.
    profile(ear,fade(apricot,ink,(x,y)=>(y-.364)*35),[
      [-.123,.11,.08],[-.026,.192,.104],[.079,.201,.105],[.169,.175,.09],
      [.304,.121,.065,.002],[.392,.088,.044,.014],[.422,.073,.036,.017],
      [.452,.057,.031,.019],[.492,.031,.021,.022],[.507,.012,.009,.023],
      [.51,.0001,.0001,.023]
    ],24)
    profile(ear,fade(0xffab87,0x8d2530,(x,y)=>y*2.82),[
      [-.038,.07,.012,0,.083],[.024,.132,.034,0,.085],[.087,.14,.04,0,.077],
      [.157,.119,.04,0,.067],[.262,.08,.034,.003,.049],[.364,.034,.021,.01,.046],
      [.397,.013,.012,.011,.046],[.405,.0001,.001,.012,.046]
    ],20)
    for (const dir of [-1,1]) {
      sweep(ear,cream, [[0,.002,.106,.066,.033],[.023*dir,.066,.126,.033,.018],
        [.047*dir,.124+.036*dir,.119,.001]],10,6)
    }
    ear.rotation.order='ZXY'
    ear.rotation.z=-s*.49

    // Tilted eyes with a dark upper lid, a graduated iris and two catchlights.
    const eye=group(head,s*.207,.378,.392)
    eye.rotation.y=s*.329
    eye.rotation.z=-s*.105
    eyes.push(eye)
    const lash=group(head,s*.207,.378,.405)
    lash.rotation.copy(eye.rotation)
    sweep(lash,ink,[[-.146,-.025,.011,.003],[-.074,.03,.033,.019],
      [0,.049,.037,.021],[.074,.03,.033,.019],[.146,-.025,.011,.003]],8,12)
    lashes.push(lash)
    const eyelid=fade(0x6b2822,ink,(x,y)=>.45+y*6)
    ball(eye,eyelid,0,.011,-.003,.159,.209,.068,undefined,0,24)
    ball(eye,fade(0xdde2fa,white,(x,y)=>.88-y*4),0,0,.004,.153,.198,.073,undefined,0,24)
    ball(eye,ink,-s*.019,.003,.051,.119,.169,.048,undefined,2,26)
    ball(eye,fade(0x02ffed,0x0065a1,(x,y)=>.91+y*6),-s*.019,.002,.061,.108,.159,.045,undefined,2,26)
    ball(eye,fade(0x153454,0x090a21,(x,y)=>.65+y*7),-s*.022,.029,.076,.094,.138,.037,undefined,2,24)
    ball(eye,white,-s*.018-.039,.074,.108,.036,.038,.009,undefined,2)
    ball(eye,0xddffff,.044-s*.019,.031,.113,.014,.014,.008,undefined,2,10)
    ball(eye,0xdffffa,.026-s*.018,-.127,.091,.019,.009,.003,undefined,2,10)
    // Eyebrow accent.
    sweep(head,0x6a231a,[
      [.079*s,.605,.402,.002],[.146*s,.654,.348,.021],
      [.21*s,.669,.295,.022],[.291*s,.65,.252,.002]
    ],8,10)
    for (let k=0;k<3;k++) ball(head,0xec693f,
      (.316+.041*k)*s,.161+.028*(k%2),.403-.033*k,.013,.011,.012,undefined,0,8)
  }
  // Smiling mouth, tongue and a single fang.
  ball(head,0x492032,0,.098,.462,.135,.091,.036,[.05,0,-.09],0,22)
  ball(head,0xff5d78,.005,.055,.476,.085,.04,.024,[.05,0,-.09],0,16)
  profile(head,white,[[.083,.001,.001,.087,.489],[.108,.024,.009,.089,.487],[.135,.028,.012,.089,.476]],10)
  for (const s of [-1,1]) {
    ball(head,cream,.085*s,.192,.454,.141,.082,.084,[.04,-.165*s,.18*s],0,24)
  }
  profile(head,0x221428,[[.182,.003,.005,0,.539],[.199,.039,.019,0,.54],
    [.229,.077,.041,0,.536],[.257,.079,.043,0,.534],[.273,.058,.039,0,.533],
    [.279,.001,.001,0,.532]],22,1)
  ball(head,0xbfbad1,-.026,.254,.574,.022,.008,.004,[0,-.15,.13],2,12)

  // Cobalt headphones with bright enamel lightning caps.
  sweep(head,navy,[[-.548,.435,-.052,.05,.094],[-.486,.633,-.05,.044,.093],
    [-.27,.813,-.029,.038,.093],[0,.859,-.018,.038,.094],
    [.27,.813,-.029,.038,.093],[.486,.633,-.05,.044,.093],[.548,.435,-.052,.05,.094]],10,28,1)
  for (const s of [-1,1]) {
    const phone=group(head,s*.508,.406,-.034)
    phone.rotation.y=s*1.316
    disc(phone,navy,0,0,.034,.215,.124)
    loop(phone,0x30417a,0,0,.065,.175,.041)
    disc(phone,blue,0,0,.122,.185,.063,1,.197)
    loop(phone,azure,0,0,.136,.165,.022)
    loop(phone,sea,0,0,.112,.197,.009,2)
    disc(phone,navy,0,0,.161,.148,.034)
    loop(phone,ice,0,0,.184,.128,.009,2)
    const bolt=new T.Shape()
    bolt.moveTo(.014,.095); bolt.lineTo(-.075,-.014); bolt.lineTo(-.015,-.014)
    bolt.lineTo(-.035,-.095); bolt.lineTo(.072,.021); bolt.lineTo(.013,.021)
    bolt.lineTo(.045,.095)
    piece(phone,new T.ShapeGeometry(bolt),gold,0,0,.187,undefined,2)
    // The headphone shares the head transform. Bake its axis into the geometry.
    phone.updateMatrix()
    batches.get(phone).forEach((pieces,i)=>{
      for (const g of pieces) batches.get(head)[i].push(g.applyMatrix4(phone.matrix))
    })
    batches.delete(phone)
    head.remove(phone)
  }

  // Three curved locks break the outline over the headband.
  const tuft=fade(0xef5e0e,0xffab21,(x,y,z)=>(y-.6)*2.1+z*.47)
  sweep(head,tuft,[[-.159,.75,.182,.089,.084],[-.04,.845,.171,.112,.115],
    [.084,.918,.14,.08,.103],[.197,.948,.116,.036,.068],[.284,.944,.095,.001]],18,15)
  sweep(head,tuft,[[-.225,.745,.222,.088,.081],[-.138,.839,.208,.096,.103],
    [-.08,.938,.145,.053,.066],[-.036,1,.068,.001]],14,11)
  sweep(head,tuft,[[-.164,.797,.203,.08,.073],[-.036,.774,.298,.108,.084],
    [.103,.754,.334,.088,.065],[.204,.739,.306,.044,.04],[.283,.719,.281,.001]],16,13)
  sweep(head,tuft,[[-.16,.792,.232,.069],[-.1,.726,.307,.064],[-.11,.651,.382,.001]],12,9)

  // Swept locks curve down from the crown in the chase view.
  const nape=fade(0xe2390b,0xff9025,(x,y)=>y*1.98)
  for (const s of [-1,1]) {
    sweep(head,nape,[
      [s*.066,.664,-.29,.095,.04],[s*.079,.498,-.397,.171,.058],
      [s*.15,.323,-.401,.156,.106],[s*.257,.196,-.399,.091,.066],
      [s*.341,.109,-.362,.001,.001]],18,18)
  }
  sweep(head,nape,[
    [.05,.688,-.236,.08,.079],[.034,.518,-.391,.153,.076],
    [.002,.321,-.442,.171,.122],[-.046,.177,-.454,.1,.088],
    [-.144,.071,-.422,.001,.001]],18,19)


  // Tapered jacket with ivory bib, banded waist and scarf.
  profile(chest,fade(red,apricot,(x,y,z)=>.49+y*.8+z*.79),[
    [-.095,.104,.088],[-.073,.173,.149],[.025,.226,.193],
    [.175,.216,.194],[.285,.178,.151],[.417,.193,.156],[.514,.139,.119]
  ],26)
  ball(chest,cream,0,.276,.15,.151,.209,.072,[-.04,0,0])
  profile(chest,navy,[[.035,.224,.196],[.051,.235,.204],[.123,.231,.206],[.134,.219,.196]],24,1)
  disc(chest,gold,0,.087,.204,.054,.019)
  disc(chest,navy,0,.087,.217,.031,.012)
  ball(chest,blue,0,.489,.009,.276,.119,.231,[0,0,-.143])
  ball(chest,sea,0,.477,.043,.278,.102,.229,[0,0,.148])
  ball(chest,azure,0,.473,-.216,.122,.104,.11)
  for (const s of [-1,1]) {
    const f=group(chest,s*.032,.49,-.235)
    flaps.push(f)
    const l=s<0?.83:.64
    sweep(f,fade(0x0c43cf,sea,(x,y,z)=>-.01-z*2.5),[
      [0,0,0,.048,.019],[s*.084,.008,-.182,.083,.021],[s*.161,-.03,-.34,.088,.02],
      [s*.342,-.016,-l*.88,.091,.021],[s*.491,.034,-l,.003,.002]
    ],10,13,1,v(0,1,0))
  }
  // A wide, tapered brush with a curved ivory tip.
  sweep(tail,fade(red,apricot,(x,y,z)=>-z*.97+y),[
    [0,0,0,.065],[0,-.035,-.236,.122],[0,-.041,-.49,.218],
    [0,.022,-.703,.248],[0,.127,-.863,.205],[0,.215,-.95,.137]
  ],20,19,0,v(1,0,0))
  sweep(tail,fade(0xffc689,cream,(x,y,z)=>y*3+.25),[
    [0,.051,-.748,.184],[0,.151,-.867,.204],[0,.279,-.951,.154],
    [0,.413,-1.003,.09],[0,.574,-1.003,.001]
  ],18,15,0,v(1,0,0))

  for (const s of [-1,1]) {
    const shoulder=group(chest,s*.175,.393,0)
    const elbow=group(shoulder,0,-.27)
    const hand=group(elbow,0,-.255)
    const victory=group(hand), fist=s===1?group(hand):hand
    arms.push({shoulder,elbow,hand,victory,fist})
    ball(shoulder,apricot,0,-.119,0,.08,.191,.078)
    ball(elbow,fade(0x9a321e,apricot,(x,y)=>1.24+y*7),0,-.081,0,.074,.148,.074)
    profile(elbow,blue,[[-.209,.087,.089],[-.187,.118,.115],[-.111,.114,.115],[-.102,.09,.09]],16,1)
    profile(elbow,gold,[[-.178,.119,.116],[-.151,.122,.119],[-.137,.116,.115]],16,1)
    ball(hand,white,0,0,0,.137,.135,.12)
    for (let k=0;k<3;k++) {
      ball(fist,white,.071*(k-1),-.041,.082,.057,.085,.054,undefined,0,12)
    }
    ball(fist,white,-s*.115,.025,.032,.061,.079,.068,[0,0,-s*.43])
    if (s===1) {
      for (const d of [-1,1]) {
        ball(victory,white,d*.082,.138,.014,.053,.148,.056,[0,0,-d*.41],0,16)
        ball(victory,white,.036+.068*d,-.028,.078,.055,.063,.056,[0,0,-.08])
      }
      ball(victory,white,-.076,.021,.091,.089,.057,.053,[0,0,-.35])
    }

    const thigh=group(pelvis,s*.124,0)
    const knee=group(thigh,0,-.197)
    const shoe=group(knee,0,-.192)
    legs.push({thigh,knee,shoe})
    ball(thigh,navy,0,-.04,0,.113,.148,.112)
    ball(thigh,apricot,0,-.156,0,.075,.137,.073)
    ball(knee,apricot,0,-.074,0,.08,.12,.08)
    profile(knee,cream,[[-.142,.092,.088],[-.096,.107,.104],[-.054,.118,.116],[-.029,.109,.115],[-.014,.08,.074]],16)
    profile(knee,sea,[[-.063,.119,.116],[-.038,.114,.117]],16,1)
    // Layered trainer soles, rubber toe caps, woven strap and heel light.
    profile(shoe,navy,[[-.111,0,0,0,.086],[-.111,.14,.24,0,.086],[-.098,.167,.273,0,.091],
      [-.073,.179,.282,0,.091]],22,1)
    profile(shoe,white,[[-.077,.179,.282,0,.091],[-.058,.19,.29,0,.093],[-.018,.188,.291,0,.094],
      [.018,.179,.273,0,.094]],22)
    profile(shoe,blue,[[-.023,.191,.291,0,.091],[.019,.185,.28,0,.082],
      [.066,.169,.245,0,.069],[.101,.149,.18,0,.011],[.114,.131,.13],
      [.098,.105,.092]],24,1)
    ball(shoe,azure,0,.027,.186,.163,.079,.17,undefined,1,18)
    ball(shoe,white,0,.014,.272,.157,.077,.115,[.06,0,0],0,18)
    ball(shoe,gold,0,.086,.128,.175,.039,.046,[.37,0,0],1)
    ball(shoe,white,0,.071,.178,.168,.034,.031,[.32,0,0])
    ball(shoe,ice,0,.031,-.18,.117,.034,.024,undefined,2)
    for (const d of [-1,1]) ball(shoe,navy,d*.071,-.108,.186,.017,.006,.092,[0,d*.31,0],1,8)
  }
  for (const [joint,sets] of batches) {
    sets.forEach((pieces,i)=>{
      if (!pieces.length) return
      const mesh=new T.Mesh(mergeGeometries(pieces),materials[i])
      mesh.castShadow=i!==2
      mesh.receiveShadow=false
      joint.add(mesh)
    })
  }
  batches.clear()

  let phase=0, previousTime=0, airTime=0, landing=0, dash=0, stumble=false
  function update(t, {mode='title', speed=0, steer=0, boost=false, vy, stun=0}={}) {
    const dt=Math.min(.1,Math.max(0,t-previousTime))
    previousTime=t
    const title=mode==='title', finish=mode==='finish', show=title||finish
    const jump=mode==='jump'||mode==='hit'||(!show && stun>0)
    const run=!jump && mode==='run' && speed>1
    const rate=Math.min(1,speed/50)
    if (show) phase=0
    if (run) phase+=dt*(11+rate*15)
    dash=run ? T.MathUtils.damp(dash,boost?1:0,21,dt) : 0
    landing=show||jump ? 0 : airTime>0 ? 1 : Math.max(0,landing-dt*5)
    // A barrier only lifts the player briefly. Recoil rather than starting a somersault.
    if (!jump) stumble=false
    else if (mode==='hit' || stun>0 || (!airTime && vy>0 && vy<8)) stumble=true
    airTime=jump?airTime+dt:0
    // Let the body absorb a landing while the feet stay aligned with the road.
    const flex=Math.sin(PI*landing)
    chest.scale.set(1+.045*flex,1-.137*flex,1+.038*flex)
    const bob=sin(t*3.7), sway=sin(t*2.5)
    const stride=run?sin(phase):0
    const energy=run?Math.min(1,.26+rate*1.2):0
    const blink=Math.min(1,abs((t+.5)%3.6-2.3)*12)
    const wink=title?Math.min(1,(abs((t+1)%6.9-3.68)-.125)*11):1
    const recoil=stumble?Math.sin(Math.min(1,airTime/.35)*PI):0
    spin.rotation.x=stumble ? -.88*recoil : jump ? Math.min(1,airTime/.405)*tau : 0
    pelvis.position.y=-.5+(run?.04*stride*stride-.008:jump?.21:show?-.028+(finish?.16*Math.max(0,bob):0):-.008)
    chest.rotation.set(show?-.025+.034*bob:run?.26+.18*rate+.13*dash+.08*flex:jump?.32:.035,
      show?-.209+.026*sway:.13*stride,show?.055+.026*sway:.29*steer+.026*stride,'ZXY')
    head.rotation.set(show?.015-.026*sway:run?-.26-.052*dash:jump?.13-.008*Math.max(-13,Math.min(13,vy??0)):0,
      show?.105+.047*sway:.25*steer-.129*stride,
      show?.071+.028*bob:.061*steer-.028*stride,'YXZ')
    head.position.y=.59+(run?.019*cos(2*phase):.013*bob)
    tail.rotation.set(show?.042+.057*bob:run?.091*cos(phase)-.02+.07*dash:jump?.9:.16+.1*bob,
      show?1.14+.081*sway:jump?.4:.55+.165*stride+.32*steer+.08*sway,0,'YXZ')
    for (let i=0;i<2;i++) {
      const s=i*2-1
      const openness=stumble?0:Math.min(blink,i===0?wink:1)
      eyes[i].visible=openness>.52
      lashes[i].visible=!eyes[i].visible
      eyes[i].scale.y=Math.max(.52,openness)
      ears[i].rotation.z=-s*(.472+.018*stride+.019*bob+.082*Math.pow(Math.max(0,sin(t*5.37+i)),15))
      ears[i].rotation.x=run?-.18-.29*rate:jump?-.49:-.06+.027*sway
      flaps[i].rotation.set(show?-.188+.23*sway:run?-.087+.16*sin(phase+i*2):-.33+.12*bob,
        -.13*sway-steer*.52-(run?.57-s*.34:0),s*.25,'YXZ')
      const {shoulder,elbow,hand,victory,fist}=arms[i]
      const victoryPose=show&&i===1
      fist.visible=!victoryPose
      victory.visible=victoryPose
      if (show) {
        const a=finish?s*(1.94+.08*bob):i===1?1.237+.053*bob:-1.137
        const b=finish?.19*s:i===1?.926:1.46
        shoulder.rotation.set(i===1||finish?-.05:-.19,0,a,'ZXY')
        elbow.rotation.set(i===1||finish?-.65:-.42,0,b,'ZXY')
        hand.quaternion.copy(shoulder.quaternion).multiply(elbow.quaternion).invert()
        hand.rotateZ((victoryPose?-.46:-.13)+.045*bob)
      } else {
        const swing=energy*stride*s
        const reach=T.MathUtils.lerp(.42*energy+1.35*swing,1.04+.08*swing,dash)
        shoulder.rotation.set(jump?-.76:reach,
          0,s*(jump?.72+1.08*recoil:.36+.096*energy+.12*dash),'ZXY')
        elbow.rotation.set(jump?-1.61+recoil:T.MathUtils.lerp(-.39-.82*energy,-.24,dash),0,s*.08)
        hand.rotation.set(-.23,-s*.97,-s*.27)
      }
      const {thigh,knee,shoe}=legs[i]
      const step=stride*s
      const a=show?-.14+.29*s:run?-step*1.08*energy-.22:jump?-1.04+.25*s:-.14
      const b=show?.22:run?.17+energy*Math.max(0,-s*cos(phase))*1.48:jump?1.53:.28
      thigh.rotation.set(a,0,s*(show?.28:jump?.29:.144))
      knee.rotation.x=b
      shoe.rotation.set(-a-b+(run?.29*step:jump?.42:0),s*(show?.29:.09),-thigh.rotation.z,'ZXY')
    }
  }
  update(0)
  return {root,update}
}
