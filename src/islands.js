import { assetUrl } from './assets.js'
import * as T from 'three'

const { sin, cos, PI, max, min, floor } = Math
const TAU = 2 * PI
const colors = new Map()
const color = hex => {
  if (!colors.has(hex)) colors.set(hex, new T.Color(hex))
  return colors.get(hex)
}
const bush = new T.IcosahedronGeometry(1, 0)
const crown = new T.SphereGeometry(1, 7, 4)
const tip = new T.SphereGeometry(1, 6, 3)
const petal = new T.OctahedronGeometry(1)
const cube = new T.BoxGeometry()
const dome = new T.SphereGeometry(1, 16, 6, 0, TAU, 0, PI / 2)
const cylinder = new Map()
function column(sides, top = 1) {
  const key = sides + ':' + top
  if (!cylinder.has(key)) cylinder.set(key, new T.CylinderGeometry(top, 1, 1, sides))
  return cylinder.get(key)
}

// Batch the static village in island-local space. The vertex colors include the
// light loss under eaves and at the roots of shrubs, windows and tree crowns.
class Batch {
  constructor(uv = false) {
    this.pos = []
    this.rgb = []
    this.indices = []
    this.detail = []
    this.uv = uv ? [] : null
  }
  point(x, y, z, hex, light = 1, u = 0, v = 0) {
    const c = color(hex)
    this.pos.push(x, y, z)
    this.rgb.push(c.r * light, c.g * light, c.b * light)
    if (this.uv) this.uv.push(u, v)
    return this.pos.length / 3 - 1
  }
  quad(a, b, c, d) {
    this.indices.push(a, b, c, a, c, d)
  }
  shape(g, hex, x, y, z, sx, sy, sz, yaw = 0, ao = 0, pitch = 0) {
    const p = g.attributes.position
    const start = this.pos.length / 3
    const ca = cos(yaw), sa = sin(yaw), cp = cos(pitch), sp = sin(pitch)
    const offset = g === cube || g.type === 'CylinderGeometry' ? .5 : 1
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i) * sx, dy = p.getY(i) * sy, dz = p.getZ(i) * sz
      const localZ = dz * cp + dy * sp
      this.point(x + dx * ca + localZ * sa, y + dy * cp - dz * sp, z + localZ * ca - dx * sa,
        hex, 1 - ao * (.5 - p.getY(i) * .5 / offset))
    }
    if (g.index) {
      const idx = g.index.array
      for (let i = 0; i < idx.length; i++) this.indices.push(start + idx[i])
    } else {
      for (let i = 0; i < p.count; i++) this.indices.push(start + i)
    }
  }
  fineShape(...args) {
    const main = this.indices
    this.indices = this.detail
    this.shape(...args)
    this.indices = main
  }
  mesh(material, group, casts = false) {
    const g = new T.BufferGeometry()
    // Place optional detail at the end of one index buffer. A distant island
    // can skip all leaflets and flower highlights in the same draw call.
    g.setIndex(this.detail.length ? this.indices.concat(this.detail) : this.indices)
    g.userData.coarse = this.indices.length
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    if (this.uv) g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const m = new T.Mesh(g, material)
    m.castShadow = casts
    m.receiveShadow = true
    group.add(m)
    return m
  }
}

function terrain(rock, base, r, h, rand, wild) {
  const n = max(20, floor(r * 1.8))
  const phase = rand() * TAU
  const ribs = []
  for (let j = 0; j < n; j++) {
    const a = j / n * TAU
    const reach = .926 + .045 * sin(3 * a + phase) + .038 * cos(8 * a - phase) + .08 * rand()
    const fold = sin(a * 3 - phase) * .67 + sin(a * 5 + phase) * .33
    ribs.push({x: sin(a), z: cos(a), reach, foot: reach + .14 * rand(), jitter: rand() - .5, fold})
  }
  ribs.push(ribs[0])
  const tiles = max(3, Math.round(r * TAU / 14))
  // Split normals along irregular vertical fractures while wrapping the same texture.
  function band(batch, rings) {
    for (let j = 0; j < n; j++) {
      const first = batch.pos.length / 3
      const tint = .93 + rand() * .11
      rings.forEach(([height, width, hex, level, lift = 0, water = false], row) => {
        for (let k = j; k <= j + 1; k++) {
          const {x, z, reach, foot, jitter, fold} = ribs[k]
          const radius = width * r * (water ? foot : reach)
          // Carry strata continuously across the wrap while varying their slope.
          const bend = batch === rock && row >= 2 && row <= 6 ? fold * h * .06 : 0
          const y = height + lift * jitter + bend
          const u = k * tiles / n + jitter * .055 + y * (.019 + fold * .009) + phase
          const v = y / 11.5 + jitter * .055 - fold * .19 + phase * .5
          batch.point(x * radius, y, z * radius, hex, level * tint, u, v)
        }
        if (row) {
          const i = first + row * 2
          batch.quad(i - 2, i - 1, i + 1, i)
        }
      })
    }
  }
  const rim = min(.8, h * .12)
  band(rock, [
    [-1.5, 1.03, 0x529898, .72], [.65, 1.01, 0xa4a9a1, .74, .8],
    [h * .31, .94, 0xffebd1, .99, rim],
    [h * .34, .923, 0xe2bf9c, .8, rim], [h * .39, .94, 0xffefd8, 1.1, rim],
    [h * .74, .914, 0xffedda, 1.14, rim], [h * .8, .867, 0xd4b9b1, .9, rim],
    [h - rim, .88, 0xfff0d2, .7, rim], [h - rim * .35, .88, 0x796748, .54, rim * .3],
  ])
  band(base, [
    [h - rim * .90, .88, 0x4f8736, .74, rim * .56],
    [h - rim * .4, .903, 0x92c331, .92, rim * .3],
    [h, .87, 0xb1d839, 1], [h + .01, .61, 0x81ca33, .95],
    [h, .0, 0x76c22f, .88],
  ])
  // A shallow rim of pale surf and sand encircles each bight.
  band(base, [
    [-.6, 1.18, 0x80fbe9, .9, .4, true], [.06, 1.13, 0xaffff9, 1.15, .05, true],
    [.15, 1.119, 0xf6ffff, 1.15, .1, true], [.10, 1.084, 0xfff7ce, .95, .07, true],
    [.51, .97, 0xffe7a0, 1, .5, true], [.54, .68, 0xba8b54, .81, .6, true],
  ])
  for (let i = 0; i < n; i += 2) {
    if (rand() < .23) continue
    const {x, z, reach, fold, jitter} = ribs[i]
    const s = min(h * .4, r * .14) * (.36 + rand())
    const y = s * (wild ? 1.38 : .7) * (.66 + rand()) * (1 + .28 * fold)
    const dx = x * r * reach + z * jitter * 3.7
    const dz = z * r * reach - x * jitter * 3.7
    const width = s * (1 + .56 * jitter)
    base.shape(bush, rand() < .5 ? 0xc7a484 : 0xe2bd92,
      dx, .4, dz, width, y, s * .75, rand() * TAU, .66, jitter * .48)
    if (s > 1 && jitter > -.19) {
      const top = .34 + .82 * y
      base.shape(tip, fold > 0 ? 0x82bc32 : 0x59ad34, dx, top, dz,
        width * .53, s * (.29 + jitter * .24), s * .49, phase, .68, jitter * .48)
      const side = (fold > 0 ? -.41 : .41) * s
      base.shape(tip, fold > 0 ? 0x4fa231 : 0x91cb29, dx + z * side, top - .07 * s, dz - x * side,
        s * .32, s * (.24 + .11 * fold), s * .29, phase, .62)
    }
  }
  return ribs
}

const fronds = [0x49b626, 0x86cf15, 0x36a32a, 0x69c51b, 0x26953a]
function palm(batch, rand, x, y, z, size, full = false) {
  const az = rand() * TAU
  const tx = size * (.05 + .13 * rand()) * sin(az)
  const tz = size * (.08 + .13 * rand()) * cos(az)
  const steps = full ? 22 : 6
  const sides = full ? 8 : 5
  const span = size * .83
  const start = batch.pos.length / 3
  for (let j = 0; j <= steps; j++) {
    const t = j / steps, bend = t * (2 - t)
    const radius = size * (.020 + .018 * (1 - t) ** 3 + (full && j % 2 ? .0026 : 0))
    const hex = j === steps ? 0x8f6832 : j % 2 ? 0x9c562c : 0xe7aa56
    for (let k = 0; k < sides; k++) {
      const a = k / sides * TAU
      const i = batch.point(x + bend * tx + radius * sin(a), y + span * t - .06, z + bend * tz + radius * cos(a), hex)
      if (j) {
        const next = start + j * sides + (k + 1) % sides
        batch.quad(i - sides, next - sides, next, i)
      }
    }
  }
  x += tx
  z += tz
  y += span - .08
  const count = full ? 14 : 10
  for (let j = 0; j < count; j++) {
    const a = j * 2.4 + az + rand() * .18
    const ca = cos(a), sa = sin(a)
    const len = size * (.46 - j / count * .19 + .105 * rand())
    const lift = .26 + (j / count) * .68
    const bend = .74 - j / count * .34
    const hex = fronds[(j + 2) % fronds.length]
    const segments = full ? 20 : 6
    const first = batch.pos.length / 3
    for (let k = 0; k <= segments; k++) {
      const t = k / segments, d = t * len
      const w = len * (.009 + .20 * sin(PI * t) ** .67)
      const ridge = y + d * (lift - t * bend)
      const px = x + d * sa, pz = z + d * ca
      const i = batch.point(px, ridge, pz, hex, .77 + .55 * t)
      for (const sign of [-1, 1]) {
        const slit = k % 3 === 0 && full && k > 1 ? .72 : 0
        const spread = w * sign * (1 - slit)
        const sweep = full ? w * (.41 + rand() * .12) * (1 - slit) : 0
        batch.point(px + ca * spread + sa * sweep, ridge - w * (.38 + rand() * .23),
          pz - sa * spread + ca * sweep, hex, .53 + .54 * t)
      }
      if (i > first) {
        batch.quad(i - 3, i, i + 2, i - 1)
        batch.quad(i - 2, i + 1, i, i - 3)
      }
    }
  }
  if (full) {
    for (let k = 0; k < 6; k++) {
      const s = size * .033
      batch.shape(bush, k % 2 ? 0xb57421 : 0xfaa11e, x + s * sin(k), y - 1.27 * s, z + s * cos(k), s, s * 1.2, s, 0, .5)
    }
  }
}

function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const greens = [0x3a9d23, 0x22943b, 0x6ebc20, 0xa9d738, 0x46ba28, 0x088555]
// The outer lip of each shrub has two levels of smaller growth. Pinching
// the lowest shoots toward the cliff keeps the vines connected in silhouette.
function vine(batch, rand, x, y, z, size, flowers = true) {
  const leaf = greens[floor(rand() * greens.length)]
  const accent = leaf === 0x088555 || leaf === 0x22943b ? 0x5dbb23 : 0x95dc39
  const phase = rand() * TAU
  const drop = size * (.74 + .36 * cos(phase))
  batch.shape(crown, leaf, x, y, z, size * 1.09, size * (.69 + .16 * sin(phase)), size * .88, phase, .79)
  batch.shape(tip, leaf, x + size * .22 * sin(phase), y - drop * .62, z + size * .22 * cos(phase),
    size * .73, drop, size * .65, rand() * TAU, .7)
  for (let k = 0; k < 4; k++) {
    const a = k * TAU / 4 + phase
    const c = cos(a), s = sin(a), d = size * (.64 + .1 * c)
    const r = size * (.41 + s * .125)
    batch.fineShape(tip, leaf, x + d * s, y + size * (.32 + .17 * c), z + d * c, r, r * .96, r, a, .76)
    batch.fineShape(petal, accent, x + r * s * 1.8, y + size * .53, z + r * c * 1.8, r * .52, r * .32, r * .88, a, .52, -.65)
    if (k % 2) batch.fineShape(petal, leaf, x + size * .36 * s, y - drop * 1.13, z + size * .36 * c,
      r * .65, r * 1.45, r * .68, a, .74, .27)
  }
  if (flowers) {
    const hex = rand() < .5 ? 0xff176c : 0xff6325
    for (let k = 0; k < 3; ++k) {
      const a = k * 2 + rand(), px = x + size * .79 * sin(a), pz = z + size * .79 * cos(a)
      batch.shape(bush, hex, px, y + size * .45, pz, size * .26, size * .29, size * .27, a, .46)
      batch.fineShape(petal, 0xff9576, px, y + size * .68, pz, size * .11, size * .09, size * .11, a)
    }
  }
}

function house(batch, rand, x, y, z, w, h, yaw, feature) {
  const azure = rand() < .7 ? 0x117ab9 : 0x0eaba7
  const roof = rand() < .65 ? 0xf06925 : 0xe64624
  const plaster = rand() < .3 ? 0xffdf92 : 0xfff8de
  const local = (g, hex, a, b, c, sx, sy, sz, ao, pitch = 0) =>
    batch.shape(g, hex, x + cos(yaw) * a + sin(yaw) * c, y + b, z + cos(yaw) * c - sin(yaw) * a,
      sx, sy, sz, yaw, ao, pitch)
  local(cube, plaster, 0, h * .5, 0, w, h, w, .43)
  local(cube, 0xc8b997, 0, h - w * .024, 0, w * 1.018, w * .058, w * 1.018, .26)
  local(cube, feature ? azure : roof, 0, h + w * .036, 0, w * 1.14, w * .09, w * 1.14, .46)
  if (feature) {
    local(column(16), 0xfffbef, 0, h + w * .19, 0, w * .45, w * .24, w * .45, .36)
    local(dome, azure, 0, h + w * .31, 0, w * .48, w * .44, w * .48, .4)
    local(column(8), 0xffbf37, 0, h + .81 * w, 0, w * .024, w * .22, w * .024, .2)
  } else if (rand() < .64) {
    for (const side of [-1, 1])
      local(cube, roof, 0, h + w * .144, side * w * .274, w * 1.13, w * .049, w * .6, .25, .34 * side)
    local(cube, 0xfde7b8, w * .24, h + w * .23, -.15 * w, w * .13, w * .32, w * .13, .6)
  }
  for (const face of [1, -1]) {
    const rowCount = max(1, Math.round(h / (w * .65)))
    for (let i = 0; i < rowCount; i++) {
      const b = h * (i + .51) / rowCount
      for (const side of [-.224, .224]) {
        local(cube, 0x173d57, w * side, b, face * w * .503, w * .185, w * .245, w * .021, .3)
        local(cube, azure, w * (side + .116), b, face * w * .512, w * .065, w * .252, w * .028, .21)
      }
      local(cube, 0xf6f3cb, 0, b - w * .122, face * w * .532, w * .83, w * .039, w * .18, .38)
      if (i + 1 === rowCount && face === 1) {
        for (let j = -3; j <= 3; j++) {
          local(cube, (j & 1) ? 0xfff6db : azure, w * .11 * j, b + .12 * w, w * .58,
            w * .111, w * .022, w * .22, .26, .24)
        }
      }
    }
    local(cube, azure, face * .505 * w, h * .69, 0, w * .019, w * .25, w * .21, .42)
    const s = (rand() - .5) * w * .77
    const c = w * .55 * face
    vine(batch, rand, x + s * cos(yaw) + c * sin(yaw), y + h + w * .09,
      z + c * cos(yaw) - s * sin(yaw), w * (.145 + rand() * .128))
  }
}

function village(batch, rand, r, h) {
  const phase = rand() * TAU
  const n = max(6, min(11, floor(r * .46)))
  const w = r * 2.79 / n
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + phase
    const dist = r * (.5 + rand() * .092)
    house(batch, rand, sin(a) * dist, h - .16, cos(a) * dist, w * (.74 + rand() * .3),
      w * (.66 + rand() * .65), a, i === 0)
  }
  const core = r * .396
  house(batch, rand, 0, h - .15, 0, core, core * 1.62, phase, true)
  for (let j = 0; j < 4; j++) {
    const a = phase + j * PI * .5, d = r * .261
    house(batch, rand, d * sin(a), h - .16, d * cos(a), core * .6,
      core * (1.02 + .42 * rand()), a, false)
  }
}

function lighthouse(batch, rand, r, h) {
  const s = min(3.2, max(1.65, r * .177))
  function ring(hex, height, base, radius, top = 1, sides = 16) {
    batch.shape(column(sides, top), hex, 0, h + height * s, 0, radius * s, base * s, radius * s, 0, .34)
  }
  ring(0xfcf0d5, .38, .82, 1.33)
  for (let i = 0; i < 5; i++) {
    const radius = 1.13 - i * .085
    ring(i % 2 ? 0xf43928 : 0xfffbea, 1.41 + i * 1.3, 1.305, radius, (radius - .085) / radius)
  }
  ring(0x163f62, 7.18, .43, .81, 1.42)
  ring(0xfff6dd, 7.43, .2, 1.23)
  ring(0x129cce, 8, 1.04, .62)
  ring(0x173b55, 8.5, .16, .81)
  ring(0xe83522, 8.96, .79, .87, .12)
  ring(0xffcf39, 9.58, .64, .067)
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU
    batch.shape(cube, 0x154269, 1.08 * sin(a) * s, h + 7.74 * s, 1.08 * cos(a) * s,
      .049 * s, .5 * s, .049 * s, a)
    batch.shape(cube, 0x154269, 1.08 * sin(a) * s, h + 7.97 * s, 1.08 * cos(a) * s,
      .45 * s, .054 * s, .054 * s, a)
    if (i % 2) batch.shape(cube, 0xfff5dc, .61 * sin(a) * s, h + 8 * s, .61 * cos(a) * s, .049 * s, s, .049 * s, a)
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, radius = s * (1.05 - i * .061)
    batch.shape(cube, 0x0c4165, radius * sin(a), h + s * (1.67 + i * .97), radius * cos(a),
      .212 * s, .38 * s, .095 * s, a)
  }
  house(batch, rand, r * .354, h - .11, -.5, r * .39, r * .33, .44, false)
  house(batch, rand, -.214 * r, h - .13, r * .29, r * .328, r * .268, -.64, false)
}

function garden(batch, trees, rand, r, h, ribs, kind) {
  const wild = kind === 'wild'
  for (let j = 0; j < ribs.length - 1; j++) {
    const {x, z, reach, fold, jitter} = ribs[j]
    const d = reach * r * (.843 + jitter * .062)
    const s = min(3.5, r * .156) * (.59 + .57 * rand()) * (.91 + .23 * fold + .29 * jitter)
    vine(batch, rand, x * d, h + s * (.17 + .36 * jitter), z * d, s, !wild && rand() < .35)
    if (rand() < .45) {
      const size = min(s * .78, h * .265)
      vine(batch, rand, x * (d + size * .66), h - size * 1.63, z * (d + size * .66), size, false)
    }
    if (j % 4 === 2) {
      const a = s * (.72 + rand())
      batch.shape(crown, 0x097740, x * d * .74, h + a * .91, z * d * .74, s * .53, a * 1.37, s * .53, rand(), .74)
    }
  }
  if (wild) {
    for (let i = 0; i < 33; i++) {
      const angle = rand() * TAU
      const d = rand() * r * .68, s = r * (.089 + .15 * rand())
      const x = sin(angle) * d, z = cos(angle) * d
      batch.shape(crown, greens[i % greens.length], x, h + s * .51, z, s,
        s * (1.18 - d / r * .88), s, rand() * TAU, .73)
    }
  }
  const count = min(12, max(4, floor(r * .3)))
  for (let i = 0; i < count; i++) {
    const a = i / count * TAU + rand() * .29
    const d = r * (wild ? .264 + .51 * rand() : .62 + rand() * .148)
    palm(trees, rand, sin(a) * d, h, cos(a) * d, min(16, 5 + r * .37) * (.91 + rand() * .48))
  }
}

function cliffSurface() {
  const loader = new T.TextureLoader()
  const load = name => {
    const t = loader.load(assetUrl('textures/islands/marble_cliff_01_' + name + '_1k.jpg'))
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 4
    return t
  }
  const map = load('diff'), arm = load('arm')
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshStandardMaterial({
    vertexColors: true, map,
    normalMap: load('nor_gl'), normalScale: new T.Vector2(.61, .61),
    aoMap: arm, aoMapIntensity: .64, roughnessMap: arm, roughness: 1
  })
}

export function createIslands(scene, placements = [], palms = [], surfaces = {}) {
  const root = new T.Group()
  root.name = 'Sunrush islands'
  const rockMaterial = surfaces.rock ??= cliffSurface()
  const surface = new T.MeshLambertMaterial({ vertexColors: true })
  const leaves = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const clusters = []
  for (const [index, p] of placements.entries()) {
    const rand = seeded(p.seed ?? index * 73 + 5)
    const { x, z, r, h, kind } = p
    const island = new T.Group()
    island.name = 'Island ' + index + ' ' + kind
    island.position.set(x, 0, z)
    const rock = new Batch(true), solid = new Batch(), trees = new Batch()
    const ribs = terrain(rock, solid, r, h, rand, kind === 'wild')
    if (kind === 'town') village(solid, rand, r, h)
    if (kind === 'lighthouse') lighthouse(solid, rand, r, h)
    garden(solid, trees, rand, r, h, ribs, kind)
    rock.mesh(rockMaterial, island)
    const geometry = solid.mesh(surface, island, true).geometry
    trees.mesh(leaves, island, true)
    root.add(island)
    clusters.push({ island, geometry, detailLimit: (r * 2 + 76) ** 2, limit: (r * 1.28 + 400) ** 2 })
  }

  // Small world-space cells keep shadow and camera culled batches local.
  const cells = new Map()
  palms.forEach(({ x, y, z, size, seed }, index) => {
    const cell = floor(x / 85) + ',' + floor(z / 85)
    if (!cells.has(cell)) cells.set(cell, new Batch())
    palm(cells.get(cell), seeded(seed ?? 173 + index), x, y, z, size, true)
  })
  for (const cell of cells.values()) cell.mesh(leaves, root, true)
  scene.add(root)
  root.update = camera => {
    const { x, z } = camera.position
    for (const { island, geometry, detailLimit, limit } of clusters) {
      const d2 = (x - island.position.x) ** 2 + (z - island.position.z) ** 2
      island.visible = d2 < limit
      geometry.setDrawRange(0, d2 < detailLimit ? Infinity : geometry.userData.coarse)
    }
  }
  return root
}
