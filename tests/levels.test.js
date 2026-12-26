import { courseIslands } from '../src/archipelago.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeTrack, width } from '../src/track.js'
import { course, createRace } from '../src/race.js'

const levels = Array.from({ length: 10 }, (_, index) => index + 1)

test('the eleven level IDs select different routes', () => {
  const seen = new Map()
  for (const id of [0, ...levels]) {
    const { sample, finish } = makeTrack(id)
    const points = [.25, .5, .75, 1].flatMap(t => sample(finish * t).p.toArray())
    const key = points.map(Math.round).join(',')
    assert.ok(!seen.has(key), `level ${id} duplicates level ${seen.get(key)}`)
    seen.set(key, id)
  }
})

function checkGeometry({ sample, loops, finish, length }) {
  assert.ok(Number.isFinite(length) && finish > 0 && finish < length)
  assert.ok(sample(0).normal.y > .9 && sample(finish).normal.y > .9)
  // Include the camera run-in behind the start and the deck beyond the finish.
  let previous = sample(-24)
  for (let s = -23; s <= length; s++) {
    const frame = sample(s)
    assert.ok(Math.abs(previous.p.distanceTo(frame.p) - 1) < .01, `gap at ${s} m`)
    for (const axis of ['f', 'right', 'normal']) {
      assert.ok(previous[axis].dot(frame[axis]) > .99, `${axis} turns abruptly at ${s} m`)
    }
    for (const x of [-width, width]) {
      const edge = frame.at(x)
      assert.ok(edge.y > 0, `submerged road at ${s} m`)
      assert.ok(edge.sub(previous.at(x)).dot(frame.f) > 0, `folded road at ${s} m`)
    }
    previous = frame
  }
  let end = 0
  for (const { a, b } of loops) {
    assert.ok(end < a && a < b && b < finish)
    assert.ok(sample(a).normal.y > .95 && sample(b).normal.y > .95)
    assert.ok(sample((a + b) / 2).normal.y < -.95, `incomplete loop at ${a} m`)
    end = b
  }

  // Check both sides of a crossover, including the entrance and exit of a loop.
  // The distance in 3D allows a bridge to cross above another section.
  const centres = []
  const minSeparation = 2 * width + 2
  for (let s = -24; s <= length; s += 2) {
    const { p } = sample(s)
    for (let j = 0; j <= centres.length - 18; j++) {
      if (p.distanceToSquared(centres[j]) < minSeparation ** 2) {
        assert.fail(`road sections too close at ${2 * j - 24} and ${s} m`)
      }
    }
    centres.push(p)
  }
}

function checkItems(track) {
  const items = course(track)
  assert.equal(items.filter(it => it.type === 'checkpoint').length, 2)
  assert.deepEqual(items.filter(it => it.type === 'finish').map(it => it.s), [track.finish])
  assert.equal(items.at(-1).type, 'finish')
  assert.ok(items.some(it => it.type === 'ring'))
  let previous = 0
  for (const { type, s, x, y, w } of items) {
    assert.ok(s > 0 && s >= previous && s <= track.finish, `misplaced ${type} at ${s} m`)
    assert.ok(Math.abs(x) < width && Number.isFinite(y) && y >= 0 && w > 0, `invalid ${type} at ${s} m`)
    previous = s
  }
}

// Hold W and optionally Shift. Update A/D and tap Space once per simulated
// frame, keeping the game's fixed 120 Hz physics step.
function drive(track, boost, fps) {
  const scrapes = []
  const { p, step, jump } = createRace(track, type => {
    if (type === 'scrape') scrapes.push(Math.round(p.s))
    if (type === 'checkpoint' || type === 'finish') {
      assert.ok(p.y < 5, `airborne into the gate at ${p.s} m`)
    }
  })
  const rings = p.items.filter(it => it.type === 'ring')
  const hazards = p.items.filter(it => it.type === 'hit')
  // Use the same red arrows a player sees. Unmarked crossings rely on the
  // spring, so a missing cue or a misaligned spring will cause a collision.
  const cues = hazards.filter(it => it.takeoff != null)
  let nextCue = 0
  for (let frame = 0; frame < fps * 180 && !p.done; frame++) {
    const target = rings.find(it => !it.used && it.s > p.s + 4 && it.s < p.s + 80)
    const error = (target?.x ?? 0) - p.x - .04 * p.dx
    const steer = Math.abs(error) > .25 ? Math.sign(error) : 0
    if (boost && p.spring && !p.dashed && p.y >= 1) jump()
    if (nextCue < cues.length && p.s >= cues[nextCue].takeoff) {
      jump()
      nextCue++
    }
    for (let i = 0; i < 120 / fps; i++) step(1 / 120, { throttle: true, boost, steer })
  }
  assert.ok(p.done && p.s === track.finish, `stopped at ${p.s} m`)
  assert.equal(p.splits.length, 2)
  assert.ok(0 < p.splits[0] && p.splits[0] < p.splits[1] && p.splits[1] < p.time)
  assert.deepEqual(scrapes, [], 'rail scrapes in metres')
  assert.deepEqual(hazards.filter(it => it.used).map(it => it.s), [], 'hurdles hit in metres')
  assert.equal(p.hits, 0)
  for (const type of ['ring', 'pad', 'spring']) {
    const missed = p.items.filter(it => it.type === type && !it.used)
    assert.deepEqual(missed.map(it => it.s), [], `missed ${type} positions in metres`)
  }
  assert.equal(p.rings, rings.length)
}

for (const id of levels) {
  test(`level ${id} has a continuous road and ordered course`, () => {
    const track = makeTrack(id)
    checkGeometry(track)
    checkItems(track)
  })
  for (const fps of [30, 60]) {
    for (const boost of [false, true]) {
      test(`level ${id} keyboard run at ${fps} fps ${boost ? 'with boost and spring dash' : 'without boost'}`, () => {
        drive(makeTrack(id), boost, fps)
      })
    }
  }
}


test('islands and bridge supports stay clear along the whole playable course', () => {
  for (const id of levels) {
    const track = makeTrack(id)
    const land = courseIslands(track)
    assert.deepEqual(land,courseIslands(track),'island map matches the in-game scene')
    const piers = [...track.piers].map(s=>({s,...track.sample(s).p}))
    for(let s=-24;s<track.length;s+=2){
      const {x,y,z}=track.sample(s).p
      let shore=Infinity
      for(const island of land){
        const distance=Math.hypot(x-island.x,z-island.z)
        shore=Math.min(shore,distance-island.r)
        assert.ok(distance>island.r*1.14+6.9,`island too close on course ${id} at ${s}`)
      }
      assert.ok(shore<140,`empty stretch on course ${id} at ${s}`)
      for(const p of piers){
        if(p.y<y+6||Math.abs(s-p.s)<35)continue
        assert.ok(Math.hypot(x-p.x,z-p.z)>8.7,`pier over lower deck on course ${id} at ${s}`)
      }
    }
  }
})
