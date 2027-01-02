import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Object3D, Quaternion, Vector3 } from 'three'
import { planMaze, solidsOf } from '../src/dreams/killhouse/plan.ts'
import { dice } from '../src/engine/kit.ts'
import { Body, startPhysics, type Solid } from '../src/engine/physics.ts'
import { CYCLE, IDLE, loaded, midCheck, operate, slideAt, type Handling, type Pistol, type PistolEvent } from '../src/engine/pistol/action.ts'
import { holdAt, lifted, makeRoom, within } from '../src/engine/pistol/hold.ts'
import { MUZZLE, PISTOL_BOXES } from '../src/engine/pistol/measure.ts'
import { goesOff } from '../src/engine/pistol/mishap.ts'

const STEP = 1 / 60
before(startPhysics)

const run = (pistol: Pistol, seconds: number, first: Partial<Handling> = {}, held: Partial<Handling> = {}) => {
  const events: PistolEvent[] = []
  for (let t = 0; t < seconds; t += STEP) {
    const step = operate(pistol, STEP, { ...IDLE, ...held, ...t === 0 ? first : {} })
    pistol = step.pistol
    events.push(...step.events)
  }
  return { pistol, events }
}

test('whatever you do, rounds only leave by being fired or racked out, and it only fires a closed, loaded pistol', () => {
  const random = dice(3)
  for (let i = 0; i < 60; i++) {
    let pistol = loaded(5)
    let [fired, racked] = [0, 0]
    for (let n = 0; n < 1200; n++) {
      const handling: Handling = { isFiring: random.chance(0.05), isSwapping: random.chance(0.02), isChecking: random.chance(0.03), isHolding: random.chance(0.5), isRacking: random.chance(0.01) }
      const before = pistol
      const step = operate(pistol, STEP, handling)
      pistol = step.pistol
      if (step.events.includes('fired')) {
        fired++
        assert.ok(before.isLoaded && before.slide.kind === 'closed')
      }
      if (step.events.includes('round out')) racked++
      assert.equal(pistol.magazine.rounds + Number(pistol.isLoaded) + fired + racked, 6)
      const { peek, cycle } = slideAt(pistol)
      for (const share of [peek, cycle, pistol.magazine.out]) assert.ok(share >= 0 && share <= 1)
    }
  }
})

test('a shot throws out one case and loads the next round', () => {
  assert.deepEqual(run(loaded(17), CYCLE * 2, { isFiring: true }), { pistol: loaded(16), events: ['fired', 'case out'] })
})

test('with the magazine out it fires the round in the chamber, and then nothing', () => {
  const out = run(loaded(17), 1, { isSwapping: true }).pistol
  const shot = run(out, 0.5, { isFiring: true })
  assert.deepEqual(shot, { pistol: { ...out, isLoaded: false }, events: ['fired', 'case out'] })
  assert.deepEqual(run(shot.pistol, 0.5, { isFiring: true }).events, [])
})

const rack = (pistol: Pistol) => run(pistol, 0.5, { isRacking: true })
test('racking the slide throws out the round in the chamber and loads the next one', () => {
  assert.deepEqual(rack(loaded(5)), { pistol: loaded(4), events: ['slide back', 'round out', 'slide forward'] })
})

test('the slide locks back on an empty magazine, until the player releases it', () => {
  const fired = run(loaded(0), 0.5, { isFiring: true }).pistol
  const racked = rack(loaded(0)).pistol
  for (const pistol of [fired, racked]) {
    assert.deepEqual(pistol, { ...loaded(0), isLoaded: false, slide: { kind: 'locked' } })
    assert.deepEqual(run(pistol, 0.5, { isFiring: true }).events, [])
    const released = rack(pistol)
    assert.deepEqual(released, { pistol: { ...loaded(0), isLoaded: false }, events: ['slide forward'] })
  }
})

test('someone who racks every round away has nothing left to fire', () => {
  let pistol = loaded(17)
  let out = 0
  for (let i = 0; i < 18; i++) {
    const racked = rack(pistol)
    pistol = racked.pistol
    out += racked.events.filter(event => event === 'round out').length
  }
  assert.equal(out, 18)
  for (const empty of [pistol, rack(pistol).pistol]) assert.deepEqual(run(empty, 1, { isFiring: true }).events, [])
})

test('with the magazine out, racking empties the chamber, and racking again after it goes back loads it', () => {
  const out = rack(run(loaded(5), 1, { isSwapping: true }).pistol).pistol
  assert.ok(!out.isLoaded && out.slide.kind === 'closed')
  assert.deepEqual(rack(run(out, 1, { isSwapping: true }).pistol).pistol, loaded(4))
})

test('taking the magazine out and putting it back changes nothing', () => {
  const out = run(loaded(17), 1, { isSwapping: true })
  const back = run(out.pistol, 1, { isSwapping: true })
  assert.deepEqual([...out.events, ...back.events], ['magazine out', 'magazine in'])
  assert.deepEqual(back.pistol, loaded(17))
})

test('a press check opens the slide for as long as the key is down, with the magazine in or out', () => {
  for (const pistol of [loaded(17), run(loaded(17), 1, { isSwapping: true }).pistol]) {
    const open = run(pistol, 2, { isChecking: true }, { isHolding: true })
    assert.equal(slideAt(open.pistol).peek, 1)
    assert.deepEqual(run(open.pistol, 0.5, { isFiring: true }, { isHolding: true }).events, [])
    assert.deepEqual(run(open.pistol, 1).pistol, pistol)
    // A tap still pulls the slide all the way back.
    const peeks: number[] = []
    for (let t = 0, tapped = pistol; t < 1; t += STEP) {
      tapped = operate(tapped, STEP, { ...IDLE, isChecking: t === 0 }).pistol
      peeks.push(slideAt(tapped).peek)
    }
    assert.equal(Math.max(...peeks), 1)
  }
})

test('a pistol that starts out mid-check closes by itself, and is then ready', () => {
  const start = midCheck(17, 0.5)
  assert.equal(slideAt(start).peek, 1)
  assert.deepEqual(run(start, 1), { pistol: loaded(17), events: ['slide forward'] })
})

test('the pistol never goes through a wall, wherever you stand and look', () => {
  const maze = planMaze(dice(2))
  const body = new Body(solidsOf(maze), [0, 0, -1])
  const random = dice(6)
  let raised = 0
  for (let i = 0; i < 1500; i++) {
    const room = maze.rooms[i % 5]!
    const eye = new Vector3(random.between(room.west + 0.3, room.east - 0.3), 1.62, random.between(room.north + 0.3, room.south - 0.3))
    // Half of them have their nose against a wall.
    if (i % 2) eye.x = random.pick([room.west + 0.3, room.east - 0.3])
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), random.between(-Math.PI, Math.PI)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), random.between(-1, 0.6)))
    const sideways = new Vector3(1, 0, 0).applyQuaternion(turn)
    const wanted = within({ at: eye, turn }, holdAt({ aim: random.pick([0, 1]), out: random.pick([0, 1]), peek: random.pick([0, 1]) }))
    const { at, lift } = makeRoom(wanted, eye, sideways, body.clearance.bind(body))
    const held = lifted({ at, turn: wanted.turn }, sideways, lift)
    const muzzle = MUZZLE.clone().applyQuaternion(held.turn).add(at)
    if (lift > 0) raised++
    const way = muzzle.clone().sub(at)
    assert.ok(!body.surfaceAlong(at, way.clone().normalize(), way.length()), `the muzzle is in a wall at ${eye.toArray().map(n => n.toFixed(2)).join()}`)
    assert.ok(!body.surfaceAlong(eye, at.clone().sub(eye).normalize(), at.distanceTo(eye)), 'the grip is in a wall')
  }
  assert.ok(raised > 100)
  body.dispose()
})

test('out in the open, the muzzle stays down', () => {
  const body = new Body([], [0, 0, 0])
  const turn = new Quaternion()
  const wanted = within({ at: new Vector3(0, 1.62, 0), turn }, holdAt({ aim: 0, out: 0, peek: 0 }))
  const { at, lift } = makeRoom(wanted, new Vector3(0, 1.62, 0), new Vector3(1, 0, 0), body.clearance.bind(body))
  assert.ok(lift === 0 && at.distanceTo(wanted.at) < 1e-6)
  body.dispose()
})

test('a dropped pistol stays in the room, comes to rest on the floor, and goes off now and then', () => {
  const room: Solid[] = [
    { centre: [0, -0.1, 0], size: [5, 0.2, 5] },
    ...[-1, 1].flatMap((side): Solid[] => [{ centre: [side * 2, 1.2, 0], size: [0.0625, 2.4, 4] }, { centre: [0, 1.2, side * 2], size: [4, 2.4, 0.0625] }]),
  ]
  const random = dice(31)
  const anyWay = (most: number) => new Vector3(random.between(-most, most), random.between(-most, most), random.between(-most, most))
  const [drops, shots] = [150, { fired: 0 }]
  for (let i = 0; i < drops; i++) {
    const body = new Body(room, [0, 0, 0])
    const prop = new Object3D()
    prop.position.set(0.1, 1.45, -0.3)
    let isOff = false
    body.toss({
      prop, boxes: PISTOL_BOXES, kilograms: 0.9, velocity: new Vector3(random.between(3.6, 4.8), random.between(0.6, 2), 0).add(anyWay(0.5)), spin: anyWay(13),
      onKnock: change => { isOff ||= goesOff(change, new Vector3(0, 0, -1).applyQuaternion(prop.quaternion), random.roll()) },
    })
    for (let t = 0; t < 3; t += STEP) body.rest(STEP)
    if (isOff) shots.fired++
    const { x, y, z } = prop.position
    assert.ok(Math.abs(x) < 2 && Math.abs(z) < 2 && y > 0 && y < 0.2, `it ended up at ${prop.position.toArray().map(n => n.toFixed(2)).join()}`)
    body.dispose()
  }
  assert.ok(shots.fired > drops * 0.04 && shots.fired < drops * 0.2, `${shots.fired} of ${drops} went off`)
})
