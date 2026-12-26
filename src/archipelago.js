// Island placements for the authored courses. Keep every shoreline outside
// the full projected route, since several courses pass over themselves at
// different heights.
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

function randomFor(seed) {
  let value = seed >>> 0
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return value / 4294967296
  }
}

function routeSamples(track) {
  const samples = []
  for (let s = -24; s < track.length; s += 3) {
    samples.push(track.sample(s).p)
  }
  samples.push(track.sample(track.length).p)
  return samples
}

export function courseIslands(track) {
  if (!track || track.id <= 0) return []

  const route = routeSamples(track)
  const rand = randomFor(0x51f15e + track.id * 7919)
  const islands = []
  // The menu portrait sits over the starting section, so retain an open sea
  // pocket around the podium and the opening road.
  const title = { x: -5, z: -14 }
  const titleKeepout = 34

  function nearestRoute(x, z) {
    let nearest = Infinity
    for (const point of route) nearest = Math.min(nearest, Math.hypot(point.x - x, point.z - z))
    return nearest
  }

  function canPlace(candidate, anchor = false) {
    if (distance(candidate, title) < candidate.r * 1.14 + titleKeepout) return false
    const routeGap = nearestRoute(candidate.x, candidate.z) - candidate.r * 1.14
    if (routeGap < (anchor ? 7 : 9)) return false
    return islands.every(other => distance(candidate, other) >= (candidate.r + other.r) * 1.12 + 8)
  }

  // Authored anchor islands are placed first. Their radius is gently reduced
  // only when the route passes closer than the requested shoreline clearance.
  for (const [index, anchor] of (track.level.anchors ?? []).entries()) {
    const [x, z, wantedR, h, kind = 'wild', seed] = anchor
    const maxR = (nearestRoute(x, z) - 7) / 1.14
    const r = Math.min(wantedR, maxR)
    if (r >= 8) {
      const island = { x, z, r, h, kind, seed: seed ?? track.id * 1009 + index * 97 + 13 }
      if (canPlace(island, true)) islands.push(island)
    }
  }

  // Two foreground headlands frame the podium and the view down the first bend.
  const ridge = track.id === 5 || track.id === 8
  for (const sign of [-1, 1]) {
    const kind = track.id === 3 && sign === 1 ? 'lighthouse' :
      track.id === 6 || sign < 0 ? 'town' : 'wild'
    for (const [dx,z] of [[49,-59],[58,-42],[69,-72],[56,-96]]) {
      const candidate = {x:sign*dx,z,r:22,h:sign<0?14:10,kind,seed:track.id * 1009 + sign + 7}
      if(canPlace(candidate)){
        islands.push(candidate)
        break
      }
    }
  }
  const target = clamp(Math.round(track.length / 89), 22, 35)
  const remaining = Math.max(0, target - islands.length)
  const opportunities = Math.max(remaining * 3, 1)
  const start = 48
  const end = Math.max(start + 1, track.finish - 50)
  const gap = (end - start) / opportunities
  const kindRoll = rand()
  const kinds = track.id === 6 ? ['town','town','wild','town'] :
    track.id === 3 ? ['town','wild','town','lighthouse'] :
    kindRoll < .34 ? ['town', 'wild', 'town', 'lighthouse']
    : kindRoll < .68 ? ['wild', 'town', 'wild', 'lighthouse']
      : ['town', 'lighthouse', 'wild', 'town']

  for (let i = 0; i < opportunities && islands.length < target; i++) {
    // Sweep the whole course before trying denser offsets at failed sites.
    const slot = 3 * (i % remaining) + Math.floor(i / remaining)
    const s = start + (slot + .5) * gap
    const frame = track.sample(s)
    const sideX = -frame.f.z
    const sideZ = frame.f.x
    const preferred = (i % 2 ? -1 : 1) * (rand() < .23 ? -1 : 1)
    const r = 16 + rand() * 20
    const clearance = r * 1.14
    const offsets = [clearance + 12, clearance + 25, clearance + 40, clearance + 58]
    let placed = false

    for (const side of [preferred, -preferred]) {
      for (const offset of offsets) {
        if (placed) break
        const candidate = {
          x: frame.p.x + sideX * side * offset,
          z: frame.p.z + sideZ * side * offset,
          r,
          h: 7 + rand() * (r * .56) + (ridge ? Math.min(32,Math.max(0,frame.p.y-17)*.69) : 0),
          kind: kinds[(i + Math.floor(rand() * kinds.length)) % kinds.length],
          seed: track.id * 1009 + i * 37 + 5
        }
        if (canPlace(candidate)) {
          islands.push(candidate)
          placed = true
        }
      }
    }
  }

  // Sparse, deterministic backup sites fill unusually crowded route sections.
  // They still pass the same route, title, and island spacing checks.
  for (let attempt = 0; islands.length < target && attempt < target * 14; attempt++) {
    const s = start + rand() * (end - start)
    const frame = track.sample(s)
    const angle = rand() * Math.PI * 2
    const r = 11 + rand() * 10
    const offset = r * 1.14 + 18 + rand() * 46
    const candidate = {
      x: frame.p.x + Math.cos(angle) * offset,
      z: frame.p.z + Math.sin(angle) * offset,
      r,
      h: 7 + rand() * r * .52,
      kind: kinds[Math.floor(rand() * kinds.length)],
      seed: track.id * 1009 + attempt * 53 + 701
    }
    if (canPlace(candidate)) islands.push(candidate)
  }

  // Keep the finish in sight of a headland, including the run-out beyond the line.
  const endFrame=track.sample(track.finish)
  if(islands.every(i=>distance(i,endFrame.p)-i.r>65)){
    for(const dx of [-49,49,-77,77]){
      const {x,z}=endFrame.at(dx,0,18)
      const headland={x,z,r:27,h:14,kind:track.id===3?'lighthouse':'town',seed:track.id*1009+411}
      if(Math.abs(x+128)+55<512 && Math.abs(z)+55<512 && canPlace(headland)){
        islands.push(headland)
        break
      }
    }
  }
  return islands
}
