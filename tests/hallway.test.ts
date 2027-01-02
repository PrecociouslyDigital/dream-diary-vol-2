import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Vector3 } from 'three'
import { advance, turnedAway, WAITING, type Charge } from '../src/dreams/tradition/charge.ts'
import { climbAt, DOOR, doorAt, facedFrom, FLOOR, HALL, lapFrom, solids, START, STOREY, TOP, WAITS } from '../src/dreams/tradition/hall-plan.ts'
import { dice } from '../src/engine/kit.ts'
import { Body, startPhysics } from '../src/engine/physics.ts'
import { walk, type Stop } from './walk.ts'

const STEP = 1 / 60
before(startPhysics)
const enter = () => new Body(solids, START.feet, [{ solid: doorAt(DOOR.ajar), isOpen: false }])

const LANDING: Stop = [-0.55, -5.4]
/** From the landing to the foot of the next flight. */
const ALONG: readonly Stop[] = [[0.55, -5.3], [0.55, 1.3], [-0.55, 1.3]]
const BACK = ALONG.toReversed()

test('the stairs lead to the open door, and nobody can walk through the gap', () => {
  const body = enter()
  walk(body, [LANDING])
  assert.ok(Math.abs(body.feet.y - FLOOR) < 0.05, `the landing is at ${body.feet.y}`)
  walk(body, [[-0.6, -8]])
  assert.ok(body.feet.z > HALL.back - 0.3, `they got to ${body.feet.z}`)
  body.dispose()
})

test('going past the door, up or down, always comes back to the same floor', () => {
  for (const way of ['up', 'down'] as const) {
    const body = enter()
    walk(body, [LANDING])
    for (let lap = 0; lap < 4; lap++) {
      const stops = way === 'up' ? [...ALONG, LANDING] : [[-0.55, 1.3] as const, ...BACK.slice(1), LANDING]
      let laps = 0
      for (const stop of stops) for (let t = 0; t < 12; t += STEP) {
        const go = new Vector3(stop[0] - body.feet.x, 0, stop[1] - body.feet.z)
        if (go.length() < 0.08) break
        body.walk(go.setLength(2.6), STEP)
        const by = lapFrom(body.feet.y, true)
        if (by !== 0) { laps += Math.sign(by); body.moveTo(body.feet.clone().add(new Vector3(0, by, 0))) }
        assert.ok(body.feet.y > 0.3 * STOREY && body.feet.y < 1.6 * STOREY, `they got to ${body.feet.toArray().map(n => n.toFixed(2)).join()}`)
      }
      assert.equal(laps, way === 'up' ? -1 : 1)
      assert.ok(Math.abs(body.feet.y - FLOOR) < 0.05 && Math.abs(body.feet.z - LANDING[1]) < 0.1, `lap ${lap} ended at ${body.feet.toArray().map(n => n.toFixed(2)).join()}`)
    }
    body.dispose()
  }
})

test('being moved by a storey never moves someone straight back', () => {
  const random = dice(4)
  for (let i = 0; i < 2000; i++) {
    const hasArrived = random.chance(0.5)
    const height = random.between(hasArrived ? 0.2 : -1, 1.7) * STOREY
    const by = lapFrom(height, hasArrived)
    if (by === 0) continue
    assert.equal(lapFrom(height + by, hasArrived), 0)
    // The lit studio moves with them, so that they see the same one.
    if (hasArrived) assert.equal(facedFrom(height + by) - facedFrom(height), by / STOREY)
  }
})

test('the treads climb one storey', () => {
  assert.equal(climbAt(1), 0)
  assert.ok(Math.abs(climbAt(TOP) - STOREY) < 1e-9)
})

type Now = Parameters<typeof advance>[1]
const AT_DOOR = { x: DOOR.x, z: HALL.back + 0.9 }
const run = (seconds: number, now: Partial<Now>, from: Charge = WAITING) => {
  let charge = from
  let took: number | undefined
  for (let t = 0; t < seconds; t += STEP) {
    charge = advance(charge, { seconds: STEP, player: { x: 0.5, z: 1 }, isLevel: true, isSeen: false, isAlarmed: false, ...now })
    if (charge.kind === 'touching') took ??= t
  }
  return { charge, took }
}

test('the target waits with its back turned until someone looks at it, shoots, or hangs about', () => {
  assert.equal(run(120, {}).charge.kind, 'waiting')
  assert.ok(turnedAway(WAITING) > 90)
  assert.equal(run(0.5, { player: AT_DOOR, isSeen: true }).charge.kind, 'waiting')
  for (const now of [{ isSeen: true }, { isAlarmed: true }, { player: AT_DOOR }]) assert.notEqual(run(6, now).charge.kind, 'waiting')
  // Someone on another floor is not at the door.
  assert.equal(run(60, { player: AT_DOOR, isLevel: false }).charge.kind, 'waiting')
})

test('once it notices someone it turns to face them, and reaches them within a few seconds', () => {
  for (const player of [AT_DOOR, { x: 0.5, z: 1 }, { x: -0.6, z: -2 }]) {
    const { took } = run(10, { player, isSeen: true })
    assert.ok(took !== undefined && took > 1.8 && took < 6, `it took ${took}`)
  }
})

test('it goes through the doorway and not the wall', () => {
  let charge: Charge = { kind: 'rushing', speed: 0, for: 0, ...WAITS }
  while (charge.kind === 'rushing') {
    if (charge.z > HALL.back - 0.3 && charge.z < HALL.back + 0.05) assert.ok(Math.abs(charge.x - DOOR.x) < 0.25, `it crossed the wall at ${charge.x}`)
    charge = advance(charge, { seconds: STEP, player: { x: 0.7, z: -2 }, isLevel: true, isSeen: true, isAlarmed: false })
  }
})
