import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { planSolids } from '../src/dreams/boardwalk/shop-plan.ts'
import { Body, startPhysics } from '../src/engine/physics.ts'
import { walk } from './walk.ts'

before(startPhysics)

test('you can weave between the shelves to the pan', () => {
  const body = new Body(planSolids(), [1, 0, -0.55])
  walk(body, [[-2.35, -3], [-2.3, -4.1], [-2.1, -5.3], [2.3, -5.3], [2.25, -6.5], [2, -7.65], [-0.75, -7.65], [-0.7, -8.8], [-0.35, -9.8], [1, -10.8]])
  const away = Math.hypot(body.feet.x - 1, body.feet.z + 10.8)
  assert.ok(away < 0.15, `stopped at ${body.feet.toArray().map(n => n.toFixed(2))}`)
  body.dispose()
})
