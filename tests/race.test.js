import test from 'node:test'
import assert from 'node:assert/strict'
import { course, createRace } from '../src/race.js'
import { makeTrack, width } from '../src/track.js'

const track = makeTrack()
const dt = 1 / 120

function setup(initial = {}) {
  const events = []
  const race = createRace(track, (type, item) => events.push({ type, item }))
  Object.assign(race.p, initial)
  function advance(seconds, input = {}) {
    for (let i = 0; i < Math.round(seconds / dt); ++i) race.step(dt, input)
  }
  return { ...race, events, advance, count: type => events.filter(e => e.type === type).length }
}

test('loop frames stay continuous through both verticals, upside down, and back to upright', () => {
  assert.equal(track.loops.length, 2)
  for (const { a, b } of track.loops) {
    assert.ok(track.sample(a).normal.y > .99)
    assert.ok(track.sample((a + b) / 2).normal.y < -.99)
    assert.ok(track.sample(b).normal.y > .99)
    let previous = track.sample(a - 2)
    for (let s = a - 1; s <= b + 2; ++s) {
      const next = track.sample(s)
      assert.ok(Math.abs(previous.p.distanceTo(next.p) - 1) < .01)
      for (const key of ['f', 'right', 'normal']) {
        assert.ok(previous[key].dot(next[key]) > .99, `${key} flips at ${s}`)
      }
      previous = next
    }
  }
})

test('the start line awards each ring once, then the first pad accelerates', () => {
  const { p, events, count, advance } = setup()
  const startCharge = p.charge
  advance(2, { throttle: true })
  const taken = events.filter(e => e.type === 'ring').map(e => e.item)
  assert.ok(taken.length >= 7)
  assert.equal(new Set(taken).size, taken.length)
  assert.equal(taken.length, p.rings)
  assert.ok(p.charge > startCharge && p.charge <= 100)
  assert.equal(count('pad'), 1)
  assert.ok(p.pad > 0 && p.speed > 50)
})

test('missing a ring ends the streak but preserves collected rings', () => {
  const { p, advance } = setup({s:10, speed:45})
  advance(.36, {throttle:true})
  assert.ok(p.chain>=4 && p.chain===p.rings)
  const held=p.rings
  p.x=3.5
  advance(.22, {throttle:true})
  assert.equal(p.chain,0)
  assert.equal(p.rings,held)
})

test('air dash can fire once per jump and is replenished by landing', () => {
  const { p, advance, jump, count } = setup({ s: 265, speed: 40 })
  jump()
  advance(.18)
  assert.ok(p.y > 1 && p.vy > 0)
  jump()
  advance(.05)
  jump()
  advance(.2)
  assert.equal(count('jump'), 1)
  assert.equal(count('dash'), 1)
  advance(.55)
  assert.equal(count('land'), 1)
  assert.equal(p.y, 0)
  assert.equal(p.dashed, false)
  jump()
  advance(.18)
  jump()
  advance(.05)
  assert.equal(count('dash'), 2)
})

test('collision takes effect once, and a timed jump clears the same full-width hurdle', () => {
  const initial = { s: 668, speed: 45, rings: 10, chain: 10 }
  const collision = setup(initial)
  collision.advance(.6, { throttle: true })
  assert.equal(collision.count('hit'), 1)
  assert.ok(collision.p.rings < initial.rings && collision.p.rings >= 0)
  assert.equal(collision.p.chain, 0)
  assert.ok(collision.p.shield > 0 && collision.p.speed < initial.speed)

  const clear = setup(initial)
  clear.jump()
  clear.advance(.6, { throttle: true })
  assert.ok(clear.p.s > 684)
  assert.equal(clear.count('hit'), 0)
  assert.equal(clear.p.rings, initial.rings)
})

test('jumping between the red signs clears every marked hurdle at cruising and boost speeds', () => {
  const marked = course(track).filter(item => item.takeoff != null)
  assert.equal(marked.length, 3)
  for (const { s, takeoff } of marked) {
    for (const speed of [36, 45, 65]) {
      const { p, advance, jump } = setup({ s: takeoff, speed })
      jump()
      advance(.85, { throttle: speed > 36, boost: speed === 65 })
      assert.ok(p.s > s + 2, 'travel past the barrier')
      assert.equal(p.hits, 0, 'clear the barrier at ' + s + ' m with speed ' + speed)
    }
  }
})

test('all four aligned springs collect their entire aerial trail without input', () => {
  const springs = course(track).filter(it => it.type === 'spring')
  assert.equal(springs.length, 4)
  for (const { s, x } of springs) {
    const { p, advance, count } = setup({ s: s - 2, speed: 45, x })
    advance(.7)
    assert.ok(p.spring && p.y > 7.5)
    advance(.95)
    assert.equal(count('spring'), 1)
    assert.equal(count('land'), 1)
    assert.equal(count('hit'), 0)
    assert.equal(p.rings, 11, `spring at ${s} m`)
  }
})

test('spring launch cancels lateral momentum and drift, but allows steering', () => {
  const { p, advance } = setup({ s: 443, speed: 45, x: -3, dx: 12 })
  advance(.04)
  assert.ok(p.spring)
  assert.equal(p.dx, 0)
  const takeoffX = p.x
  advance(.6)
  assert.equal(p.x, takeoffX)
  advance(.2, { steer: 1 })
  assert.ok(p.spring && p.x > takeoffX + 1)
})

test('dashing along a spring arc shortens flight and preserves the full ring trail', () => {
  for (const { s, x } of course(track).filter(it => it.type === 'spring')) {
    for (const when of [.1, .4, .8]) {
      const { p, advance, jump, count } = setup({ s:s-2, x, speed:45 })
      advance(when)
      assert.ok(p.spring)
      jump()
      advance(.05)
      assert.ok(p.dashed && p.spring && p.speed>54)
      jump()
      advance(1.30-when-.05)
      assert.equal(count('dash'), 1)
      assert.equal(count('hit'), 0)
      assert.equal(p.rings, 11)
      assert.ok(!p.spring && !p.dashed && p.y===0)
    }
  }
})

test('an empty meter still allows a low-speed recovery dash', () => {
  const { p, advance, jump, count } = setup({ s: 165, speed: 10, charge: 0 })
  jump()
  advance(.1, { boost: true })
  jump()
  advance(.05, { boost: true })
  assert.equal(count('dash'), 1)
  assert.ok(p.speed >= 35)
  assert.equal(p.charge, 0)
})

test('timed jumps beat repeated jump-dash inputs on the same racing line', () => {
  function run(boost, interval) {
    const { p, step, jump, count } = setup()
    const rings = p.items.filter(it => it.type === 'ring')
    const hazards = p.items.filter(it => it.type === 'hit')
    for (let i = 0; !p.done && i < 90 / dt; ++i) {
      const next = rings.find(it => it.s > p.s + 4)
      const target = next && next.s < p.s + 50 ? next.x : 0
      const steer = (target - p.x) * .82 - p.dx * .028
      if (interval) {
        if (i % interval === 0) jump()
      } else if (!p.y && !p.stun && hazards.some(it => it.s > p.s &&
          it.s - p.s < Math.max(15, p.speed * .32) && Math.abs(p.x - it.x) <= it.w + .52)) {
        jump()
      }
      step(dt, { steer, boost, throttle: true })
    }
    assert.ok(p.done)
    if (interval) assert.ok(count('dash') > 50)
    else assert.equal(p.hits, 0)
    return p.time
  }
  for (const boost of [false, true]) {
    const clean = run(boost, 0)
    for (const interval of [1, 15, 20, 22]) {
      const repeated = run(boost, interval)
      assert.ok(clean < repeated, `boost=${boost}, interval=${interval}, clean=${clean}, repeated=${repeated}`)
    }
  }
})

test('braking cancels boost and empty charge cannot activate it', () => {
  const race = setup({ s: 280, speed: 45, charge: 50, x: 4 })
  race.advance(.2, { boost: true })
  assert.ok(race.p.boost && race.p.charge < 50)
  race.advance(.1, { brake: true, boost: true })
  assert.equal(race.p.boost, false)
  race.p.charge = 0
  race.advance(.05, { boost: true })
  assert.equal(race.p.boost, false)
  assert.ok(race.p.charge >= 0)
})

test('a full run stays on the track, crosses checkpoints once, freezes on finish and resets', () => {
  const { p, count, step, advance, reset } = setup()
  const expectedCheckpoints = p.items.filter(i => i.type === 'checkpoint').length
  const initialCharge = p.charge
  for (let i = 0; !p.done && i < 120 / dt; ++i) {
    const s = p.s
    step(dt, { steer: 1, throttle: true, boost: true })
    assert.ok(p.s >= s && p.s <= track.finish)
    assert.ok(Math.abs(p.x) < width && p.y >= 0)
    assert.ok(p.charge >= 0 && p.charge <= 100)
    assert.ok(p.speed >= 0 && p.speed <= 72)
  }
  assert.ok(p.done)
  assert.equal(p.s, track.finish)
  const time = p.time
  advance(1)
  assert.equal(p.time, time)
  assert.equal(count('finish'), 1)
  assert.equal(count('checkpoint'), expectedCheckpoints)
  assert.equal(p.splits.length,expectedCheckpoints)
  assert.ok(p.splits[0]>0 && p.splits[0]<p.splits[1] && p.splits[1]<time)
  assert.ok(count('scrape') > 0 && p.items.some(it => it.used))
  reset()
  assert.equal(p.done, false)
  assert.deepEqual(p.splits,[])
  assert.equal(p.charge, initialCharge)
  assert.ok(p.items.every(it => !it.used))
  for (const key of ['s', 'time', 'next', 'rings', 'hits', 'speed', 'x', 'y']) assert.equal(p[key], 0)
})
