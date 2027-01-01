import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { ESCALATOR, FROM_STATION, MALL, planMall, shops, TO_PLAZA, UPSTAIRS } from '../src/dreams/ouagadougou/mall-plan.ts'
import { doorsAt, leftToGo, planDoors, planStation, speedAt, STATION, STOPS_AT, TO_MALL } from '../src/dreams/ouagadougou/metro-plan.ts'
import { FROM_MALL, HIGH, planPlaza, TERRACE } from '../src/dreams/ouagadougou/plaza-plan.ts'
import { BEGINNING, isSettled, look, type Gaze, type Moment } from '../src/dreams/ouagadougou/settle.ts'
import { carryOver, inStairwell, LOWER, STAIRS, UPPER, type Stairwell } from '../src/dreams/ouagadougou/stairwell.ts'
import { ARCH, archAlong, EXPRESSWAY, FREEWAY, fromRiver, ground, onBank, onRiver, planBuildings, PLAZA_HEIGHT } from '../src/dreams/ouagadougou/valley.ts'
import { Body, startPhysics, type Gate, type Solid } from '../src/engine/physics.ts'
import { walk, type Stop } from './walk.ts'

before(startPhysics)

const gaze = (seconds: number, moment: Partial<Moment>, from: Gaze = BEGINNING) => {
  for (let t = 0; t < seconds; t += 1 / 60) from = look(from, { seconds: 1 / 60, speed: 0, facing: 1, ...moment })
  return from
}

test('the dream ends after a while of standing still and looking, and not before', () => {
  assert.ok(!isSettled(gaze(4, {})))
  assert.ok(isSettled(gaze(10, {})))
  assert.ok(!isSettled(gaze(60, { speed: 2.6 })))
  assert.ok(!isSettled(gaze(60, { facing: -1 })))
  assert.ok(!isSettled(gaze(4, {}, gaze(0.1, { speed: 2.6 }, gaze(5, {})))))
})

const stopAt = (from: readonly [number, number, number], ...stops: Stop[]) => stopIn(planPlaza(), from, ...stops)
const stopIn = (solids: readonly Solid[], from: readonly [number, number, number], ...stops: Stop[]) => {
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
})

test('nobody can fall off the plaza', () => {
  const { left, right, front, back } = TERRACE
  for (const way of [[0, -40], [-40, 3], [40, 3], [0, 40], [40, -40], [-40, -40]] as const) for (const from of [[0, HIGH, 2.5], [5, PLAZA_HEIGHT, -4.9]] as const) {
    const { x, y, z } = stopAt(from, way)
    assert.ok(x > left && x < right && z > front && z < back && y > PLAZA_HEIGHT - 0.1, `${from} towards ${way}: ${x}, ${y}, ${z}`)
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
  for (let clock = 0; clock < 20; clock += 0.1) {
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

test('someone can walk from the train, through the ticket gates, to the landing', () => {
  const end = stopIn(planStation(), [2.745, 0, STATION.track], [2.745, 3], [15, 4.4], [22, 4.4], landing(TO_MALL, LOWER, 1))
  assert.ok(Math.abs(end.y - STAIRS.rise) < 0.1 && inStairwell(TO_MALL, end).z < -0.5, JSON.stringify(end))
})

test('someone coming up from the station can walk through the mall to the next landing, and not back down', () => {
  const [x, z] = landing(FROM_STATION, LOWER, 1)
  const start = [x, -STAIRS.rise, z] as const
  const end = stopIn(planMall(), start, landing(FROM_STATION, UPPER, 1), [MALL.left + 2, 4.5], [0, 4.2], [MALL.right - 1, 5], landing(TO_PLAZA, LOWER, 1))
  assert.ok(Math.abs(end.y - STAIRS.rise) < 0.1 && inStairwell(TO_PLAZA, end).z < -0.5, JSON.stringify(end))
  const back = stopIn(planMall(), start, [MALL.left, z])
  assert.ok(back.x < MALL.left - 4, JSON.stringify(back))
})

test('the way up from the mall comes out on the terrace', () => {
  const [x, z] = landing(FROM_MALL, LOWER, 1)
  const end = stopAt([x, HIGH - STAIRS.rise, z], landing(FROM_MALL, UPPER, 1), [2, 2.5])
  assert.ok(Math.abs(end.y - HIGH) < 0.1 && end.z < 3, JSON.stringify(end))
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
  const up = stopIn(solids, [ESCALATOR.from - 1.5, 0, ESCALATOR.z], [ESCALATOR.to + 1.5, ESCALATOR.z], [ESCALATOR.to + 1.5, 10])
  assert.ok(Math.abs(up.y - UPSTAIRS.y) < 0.1 && up.z > 9, JSON.stringify(up))
})

test('nobody can fall out of the mall', () => {
  for (const x of [-25, -13, 0, 12, 25]) {
    const { y, z } = stopIn(planMall(), [x, 0, 3.5], [x, -30])
    assert.ok(z > MALL.edge && y > -0.1, `${x}: ${y}, ${z}`)
  }
})
