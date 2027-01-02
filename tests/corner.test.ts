import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Vector3 } from 'three'
import { dice } from '../src/engine/kit.ts'
import { Body, startPhysics, type Solid } from '../src/engine/physics.ts'

before(startPhysics)

const ROOM: Solid[] = [
  { centre: [0, -0.1, 0], size: [6, 0.2, 6] },
  ...[-1, 1].flatMap((side): Solid[] => [{ centre: [side * 2, 1.2, 0], size: [0.1, 2.4, 6] }, { centre: [0, 1.2, side * 2], size: [6, 2.4, 0.1] }]),
]

test('nobody sinks into the floor by running into a corner', () => {
  const random = dice(12)
  const body = new Body(ROOM, [1.6, 0, 1.6])
  const velocity = new Vector3()
  let heading = 0
  let lowest = Infinity
  for (let i = 0; i < 160_000; i++) {
    if (i % 400 === 0) body.moveTo(new Vector3(1.6, 0, 1.6))
    if (random.chance(0.02)) heading = random.between(-0.3, Math.PI / 2 + 0.3)
    velocity.lerp(new Vector3(Math.sin(heading) * 5, 0, Math.cos(heading) * 5), 0.067)
    body.walk(velocity, 1 / 144)
    lowest = Math.min(lowest, body.feet.y)
  }
  body.dispose()
  assert.ok(lowest > -0.001, `sank ${(-lowest * 100).toFixed(1)} cm`)
})
