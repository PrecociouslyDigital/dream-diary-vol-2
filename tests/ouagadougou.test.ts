import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Vector3 } from 'three'
import { carry, ESCALATOR, FROM_STATION, MALL, planMall, shops, TO_PLAZA, UPSTAIRS } from '../src/dreams/ouagadougou/mall-plan.ts'
import { clunkBetween, doorsAt, leftToGo, planDoors, planStation, speedAt, STATION, STOPS_AT, TO_MALL } from '../src/dreams/ouagadougou/metro-plan.ts'
import { planMegabuildings, type Mega } from '../src/dreams/ouagadougou/megabuildings-plan.ts'
import { FROM_MALL, HIGH, isDownStairs, planPlaza, TERRACE } from '../src/dreams/ouagadougou/plaza-plan.ts'
import { BEGINNING, isSettled, look, narrowedBy, type Gaze, type Moment } from '../src/dreams/ouagadougou/settle.ts'
import { canSeeDown, carryOver, frame, hasLeft, inStairwell, LOWER, STAIRS, UPPER, type Stairwell } from '../src/dreams/ouagadougou/stairwell.ts'
import { hang, swing } from '../src/dreams/ouagadougou/strap-swing.ts'
import { ARCH, archAlong, EXPRESSWAY, FREEWAY, fromRiver, ground, onBank, onRiver, planBuildings, PLAZA_HEIGHT, SUN_SLOPE } from '../src/dreams/ouagadougou/valley.ts'
import { dice } from '../src/engine/kit.ts'
import { Body, startPhysics, type Gate, type Mound, type Solid } from '../src/engine/physics.ts'
import { walk, type Stop } from './walk.ts'

before(startPhysics)

const gaze = (seconds: number, moment: Partial<Moment>, from: Gaze = BEGINNING) => {
  for (let t = 0; t < seconds; t += 1 / 60) from = look(from, { seconds: 1 / 60, speed: 0, facing: 1, ...moment })
  return from
}

test('the view narrows after a second of looking at the arch, faster and faster, and opens again when someone moves', () => {
  assert.equal(narrowedBy(gaze(0.9, {})), 0)
  const steps = [1, 2, 3, 4, 5, 6].map(t => narrowedBy(t + 1) - narrowedBy(t))
  steps.forEach((step, i) => assert.ok(step > (steps[i - 1] ?? 0)))
  assert.equal(narrowedBy(gaze(0.1, { speed: 2.6 }, gaze(5, {}))), 0)
})

test('the dream ends after a while of standing still and looking, and not before', () => {
  assert.ok(!isSettled(gaze(4, {})))
  assert.ok(isSettled(gaze(10, {})))
  assert.ok(!isSettled(gaze(60, { speed: 2.6 })))
  assert.ok(!isSettled(gaze(60, { facing: -1 })))
  assert.ok(!isSettled(gaze(4, {}, gaze(0.1, { speed: 2.6 }, gaze(5, {})))))
})

const stopAt = (from: readonly [number, number, number], ...stops: Stop[]) => stopIn(planPlaza(), from, ...stops)
const stopIn = (solids: readonly (Solid | Mound)[], from: readonly [number, number, number], ...stops: Stop[]) => {
  const body = new Body(solids, from)
  walk(body, stops)
  const { x, y, z } = body.feet
  body.dispose()
  return { x, y, z }
}

test('someone can walk down the steps to the balustrade and back up', () => {
  const down = stopAt([0, HIGH, 2.5], [9.2, 2.5], [9.2, -4.6])
  assert.ok(Math.abs(down.y - PLAZA_HEIGHT) < 0.1 && down.z < -4, JSON.stringify(down))
  const up = stopAt([down.x, down.y, down.z], [9.2, 2.5])
  assert.ok(Math.abs(up.y - HIGH) < 0.1, JSON.stringify(up))
  for (const side of [1, 17]) {
    const { y } = stopAt([side === 1 ? 2.8 : 16, PLAZA_HEIGHT, -2], [9.2, -0.1], [9.2, 2.5])
    assert.ok(Math.abs(y - HIGH) < 0.1, `from ${side}: ${y}`)
  }
})

test('nobody can fall off the plaza', () => {
  const { left, right, front, back } = TERRACE
  for (const way of [[0, -40], [-40, 3], [40, 3], [0, 40], [40, -40], [-40, -40]] as const) for (const from of [[0, HIGH, 2.5], [5, PLAZA_HEIGHT, -4.9]] as const) {
    const { x, y, z } = stopAt(from, way)
    assert.ok(x > left && x < right && z > front && z < back && y > PLAZA_HEIGHT - 0.1, `${from} towards ${way}: ${x}, ${y}, ${z}`)
  }
})

test('the valley floor stays in view from everywhere on both terraces', () => {
  const { left, right, front, edge, back } = TERRACE
  for (let x = left; x <= right; x += 2) for (let z = front; z <= back; z += 0.5) assert.ok(!isDownStairs({ y: z < edge ? PLAZA_HEIGHT : HIGH, z }), `${x}, ${z}`)
  assert.ok(isDownStairs({ y: FROM_MALL.at[1], z: FROM_MALL.at[2] }))
})

test('the megabuildings leave the opening of the arch and the sun in view', () => {
  const megas = planMegabuildings()
  assert.ok(megas.length > 15, `${megas.length}`)
  const { pyramid, cliff, ...others } = Object.groupBy(megas.filter(({ at }) => at[2] > ARCH.z), ({ kind }) => kind)
  assert.ok(pyramid?.length === 1 && cliff && Object.keys(others).length === 0)
  const atArch = ({ at, wide }: Mega, side: 1 | -1) => (at[0] + side * wide * 0.75) * ARCH.z / at[2]
  assert.ok(atArch(pyramid[0]!, 1) < ARCH.x - ARCH.across)
  for (const home of cliff) assert.ok(atArch(home, -1) > ARCH.x + ARCH.across)
  for (const { at: [x, y, z], tall, wide, deep } of megas.filter(({ at }) => at[2] < ARCH.z)) {
    const besideSun = Math.abs(x - ARCH.x * z / ARCH.z) - Math.hypot(wide, deep) / 2 > -z * 0.03
    assert.ok(besideSun || (y + tall - HIGH) / Math.hypot(x, z) < SUN_SLOPE * 0.85, `${x}, ${z} is ${tall} tall`)
  }
})

test('going to a bank and measuring from the river gives the same place', () => {
  for (let along = 200; along < archAlong + 400; along += 90) for (const bank of ['near', 'far'] as const) for (const inland of [-30, 5, 60]) {
    const { x, z } = onBank(bank, along, inland)
    const back = fromRiver(x, z)
    assert.equal(back.bank, bank)
    assert.ok(Math.abs(back.inland - inland) < 5 && Math.abs(back.along - along) < 25, `${bank} ${along} ${inland}: ${JSON.stringify(back)}`)
  }
})

test('the valley is level with the road on both sides of the arch', () => {
  for (const t of [0.02, 0.1, 0.15, 0.85, 0.9, 0.98]) {
    const { x, y, z } = FREEWAY.getPointAt(t)
    assert.ok(Math.abs(ground(x, z) - y) < 2, `at ${x.toFixed()}: ${ground(x, z)}`)
  }
})

test('the river and the lower road pass through the opening of the arch', () => {
  assert.ok(Math.hypot(onRiver(archAlong, 0).x - ARCH.x, onRiver(archAlong, 0).z - ARCH.z) < 15)
  const under = EXPRESSWAY.getSpacedPoints(900).filter(({ z }) => Math.abs(z - ARCH.z) < ARCH.thick)
  assert.ok(under.length > 0)
  for (const { x } of under) assert.ok(Math.abs(x - ARCH.x) < ARCH.across - 30)
})

test('no building stands in the river or hides it from the café', () => {
  for (const { at: [x, y, z], tall, away } of planBuildings()) {
    assert.ok(fromRiver(x, z).inland > 20)
    if (away < 300 && Math.abs(x) < -z) assert.ok(y + tall < HIGH - 2, `${x}, ${z} reaches ${y + tall}`)
  }
})

/** A spot on a stairwell's landing. */
const landing = ({ at: [x, , z], turn }: Stairwell, aside: number, back: number): Stop => {
  const angle = turn * Math.PI / 180
  return [x + Math.cos(angle) * aside - Math.sin(angle) * back, z - Math.sin(angle) * aside - Math.cos(angle) * back]
}

test('the train slows down to a smooth stop, and only then opens its doors', () => {
  for (let clock = 0; clock < STOPS_AT + 5; clock += 0.1) {
    assert.ok(leftToGo(clock) >= leftToGo(clock + 0.1))
    assert.ok(Math.abs((leftToGo(clock) - leftToGo(clock + 0.001)) / 0.001 - speedAt(clock)) < 0.05, `at ${clock}`)
  }
  assert.equal(leftToGo(STOPS_AT), 0)
  assert.equal(doorsAt(STOPS_AT), 0)
  assert.ok(STATION.left + 11 - leftToGo(0) < STATION.left - 30, 'the train starts inside the tunnel')
})

test('nobody gets out of the train until its doors open', () => {
  const seat: readonly [number, number, number] = [2.745, 0, STATION.track]
  const doors: Gate = { solid: planDoors(), isOpen: false }
  const body = new Body(planStation(), seat, [doors])
  walk(body, [[2.745, 3]])
  assert.ok(body.feet.z < STATION.edge)
  doors.isOpen = true
  walk(body, [[2.745, 3]])
  assert.ok(body.feet.z > 2.8, `${body.feet.z}`)
  body.dispose()
})

test('nobody can get onto the tracks', () => {
  for (const x of [-31, -23, -12, -11.3, 0, 11.3, 12, 20, 23.5]) {
    const { y, z } = stopIn(planStation(), [x, 0, 2], [x, -6])
    assert.ok(y > -0.1 && z > STATION.track - 1.5, `${x}: ${y}, ${z}`)
  }
})

test('someone can walk from the train to the landing', () => {
  const end = stopIn(planStation(), [2.745, 0, STATION.track], [2.745, 3], [22, 4.4], landing(TO_MALL, LOWER, 1))
  assert.ok(Math.abs(end.y - STAIRS.rise) < 0.1 && inStairwell(TO_MALL, end).z < -0.5, JSON.stringify(end))
})

test('someone coming up from the station can walk through the mall to the next landing and back down', () => {
  const [x, z] = landing(FROM_STATION, LOWER, 1)
  const start = [x, -STAIRS.rise, z] as const
  const end = stopIn(planMall(), start, landing(FROM_STATION, UPPER, 1), [MALL.left + 2, 4.5], [0, 4.2], [MALL.right - 1, 5], landing(TO_PLAZA, LOWER, 1))
  assert.ok(Math.abs(end.y - STAIRS.rise) < 0.1 && inStairwell(TO_PLAZA, end).z < -0.5, JSON.stringify(end))
  const back = stopIn(planMall(), [0, 0, 4.2], [MALL.left + 2, 4.5], landing(FROM_STATION, UPPER, 1), landing(FROM_STATION, LOWER, 1))
  assert.ok(Math.abs(back.y + STAIRS.rise) < 0.1, JSON.stringify(back))
})

test('the way up from the mall comes out on the terrace', () => {
  const [x, z] = landing(FROM_MALL, LOWER, 1)
  const end = stopAt([x, HIGH - STAIRS.rise, z], landing(FROM_MALL, UPPER, 1), [2, 2.5])
  assert.ok(Math.abs(end.y - HIGH) < 0.1 && end.z < 3, JSON.stringify(end))
})

test('the scene only changes at the landing on the way up, and halfway down the lower flight on the way back', () => {
  // Each stop is metres along a flight from the landing, and which flight: 1 is the lower one, and -1 the upper.
  const halfway = STAIRS.run / 2
  const up = [[6, 1], [0.3, 1], [-2, 0]] as const
  const routes = [
    { route: [...up, [0.3, -1], [6, -1]], changes: 1, owner: 'upper' },
    { route: [...up, [0.3, -1], [halfway, -1], [0.3, -1], [-2, 0], [0.3, 1], [halfway - 0.3, 1]], changes: 1, owner: 'upper' },
    { route: [...up, [0.3, -1], [halfway, -1], [0.3, -1], [-2, 0], [0.3, 1], [6, 1]], changes: 2, owner: 'lower' },
    { route: [...up, [0.3, 1], [halfway + 0.3, 1], [halfway - 0.3, 1], [halfway + 0.3, 1], [-2, 0], [6, -1]], changes: 3, owner: 'upper' },
  ] as const
  for (const { route, changes, owner: last } of routes) {
    let [owner, changed]: ['lower' | 'upper', number] = ['lower', 0]
    const stops: readonly (readonly [number, number])[] = route
    for (const [from, to] of stops.slice(1).map((to, i) => [stops[i]!, to] as const)) for (let t = 0; t <= 1; t += 0.02) {
      const [z, side] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
      const spot = new Vector3(side * LOWER, z > 0 ? -Math.sign(side) * z / STAIRS.run * STAIRS.rise : 0, z)
      const [x, y, zThere] = carryOver({ feet: spot.toArray(), yaw: 0, pitch: 0, fov: 60 }, { at: [0, 0, 0], turn: 0 }, TO_MALL).feet
      if (!hasLeft(TO_MALL, owner === 'lower' ? 'up' : 'down', { x, y, z: zThere })) continue
      owner = owner === 'lower' ? 'upper' : 'lower'
      changed++
      assert.ok(!hasLeft(TO_MALL, owner === 'lower' ? 'up' : 'down', { x, y, z: zThere }), `the scenes flicker at ${z}, ${side}`)
    }
    assert.deepEqual([owner, changed], [last, changes], JSON.stringify(route))
  }
})

test('someone who walks into the end of the wall between the flights stops before their eyes go through it', () => {
  for (const [solids, stairwell] of [[planStation(), TO_MALL], [planMall(), FROM_STATION], [planMall(), TO_PLAZA], [planPlaza(), FROM_MALL]] as const) for (const aside of [-1.2, -0.3, 0, 0.3, 1.2]) {
    const [x, z] = landing(stairwell, aside, 1.6)
    const end = inStairwell(stairwell, stopIn(solids, [x, stairwell.at[1], z], landing(stairwell, 0, -1)))
    // The end of the wall is round, and as wide as the wall.
    const nearest = Math.hypot(end.x, Math.min(0, end.z)) - STAIRS.wall / 2
    assert.ok(nearest > 0.27, `from ${aside}: ${nearest}`)
  }
})

test('the arch at the bottom of the stairs is in sight from the lower flight and from its side of the landing', () => {
  const sees = (x: number, y: number, z: number) => canSeeDown(FROM_MALL, new Vector3(x, y, z).applyMatrix4(frame(FROM_MALL)))
  assert.ok(sees(LOWER, 0, 3) && sees(LOWER, 1.6, -1) && sees(0.2, 1.6, -2))
  assert.ok(!sees(UPPER, 1.6, -0.3) && !sees(UPPER, 3, 3) && !sees(LOWER, 5.2, 3))
})

test('walking from one copy of a stairwell to the other keeps your place in it', () => {
  for (const [from, to] of [[TO_MALL, FROM_STATION], [TO_PLAZA, FROM_MALL]] as const) {
    const [x, z] = landing(from, 0.8, 1.2)
    const feet = [x, from.at[1], z] as const
    const there = carryOver({ feet, yaw: 30, pitch: 0, fov: 60 }, from, to)
    const [a, b] = [inStairwell(from, { x, y: feet[1], z }), inStairwell(to, { x: there.feet[0], y: there.feet[1], z: there.feet[2] })]
    assert.ok(a.distanceTo(b) < 1e-6)
    assert.equal(there.yaw - to.turn, 30 - from.turn)
  }
})

test('every shop downstairs can be walked into, and the escalator up', () => {
  const solids = planMall()
  for (const { x } of shops.filter(({ y }) => y === 0)) {
    const inside = stopIn(solids, [x, 0, MALL.front - 1], [x, MALL.front + 1.3])
    assert.ok(inside.z > MALL.front + 1, `${x}: ${JSON.stringify(inside)}`)
  }
  const up = stopIn(solids, [ESCALATOR.from - 1.5, 0, ESCALATOR.z], [UPSTAIRS.wide.from + 1.2, ESCALATOR.z], [UPSTAIRS.wide.from + 1.2, 10])
  assert.ok(Math.abs(up.y - UPSTAIRS.y) < 0.1 && up.z > 9, JSON.stringify(up))
})

test('the escalator carries someone who stands still to the floor above', () => {
  const body = new Body(planMall(), [ESCALATOR.ends[0] + 0.3, 0, ESCALATOR.z])
  for (let t = 0; t < 30; t += 1 / 60) {
    body.walk(new Vector3(), 1 / 60)
    const { x, y } = carry(body.feet, 1 / 60)
    if (x > 0) body.moveTo(body.feet.clone().add(new Vector3(x, y, 0)))
  }
  const { x, y } = body.feet
  body.dispose()
  assert.ok(x > ESCALATOR.ends[1] - 0.1 && Math.abs(y - UPSTAIRS.y) < 0.1, `${x}, ${y}`)
})

test('nobody can fall out of the mall', () => {
  for (const x of [-25, -13, 0, 12, 25]) {
    const { y, z } = stopIn(planMall(), [x, 0, 3.5], [x, -30])
    assert.ok(z > MALL.edge && y > -0.1, `${x}: ${y}, ${z}`)
  }
})

test('hand straps lean forward as far as the braking makes them, and hang straight again once the train stands still', () => {
  for (const braking of [0, 0.5, 1.5, 3]) for (const fps of [20, 60, 144]) {
    const strap = hang(dice(7))
    for (let t = 0; t < 8; t += 1 / fps) swing(strap, 1 / fps, { braking, jolt: 0, rumble: 0 })
    assert.ok(Math.abs(strap.along.angle - Math.atan(braking / 9.81)) < 0.002, `${braking} at ${fps} frames a second`)
    for (let t = 0; t < 8; t += 1 / fps) swing(strap, 1 / fps, { braking: 0, jolt: 0, rumble: 0 })
    assert.ok(Math.abs(strap.along.angle) < 0.002 && Math.abs(strap.along.bend) < 0.002)
  }
})

test('the straps feel every clunk in the recording once each time round', () => {
  const LONG = 25.3
  for (const frame of [1 / 144, 1 / 60, 0.1]) {
    let [felt, at] = [0, 0]
    for (let t = frame; t < LONG * 2; t += frame) {
      if (clunkBetween(at, t % LONG) !== 0) felt++
      at = t % LONG
    }
    assert.equal(felt, 23 * 2)
  }
})
