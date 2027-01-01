import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { HIGH, planPlaza, TERRACE } from '../src/dreams/ouagadougou/plaza-plan.ts'
import { BEGINNING, isSettled, look, type Gaze, type Moment } from '../src/dreams/ouagadougou/settle.ts'
import { ARCH, archAlong, EXPRESSWAY, FREEWAY, fromRiver, ground, onBank, onRiver, planBuildings, PLAZA_HEIGHT } from '../src/dreams/ouagadougou/valley.ts'
import { Body, startPhysics } from '../src/engine/physics.ts'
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

const stopAt = (from: readonly [number, number, number], ...stops: Stop[]) => {
  const body = new Body(planPlaza(), from)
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
  for (const t of [0.02, 0.15, 0.25, 0.75, 0.85, 0.98]) {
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
