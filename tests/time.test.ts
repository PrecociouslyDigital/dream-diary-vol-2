import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Vector3 } from 'three'
import { planSolids as alley } from '../src/dreams/boardwalk/alley.ts'
import { planSolids as shop } from '../src/dreams/boardwalk/shop-plan.ts'
import { DECK, planSolids as village } from '../src/dreams/boardwalk/village.ts'
import { RESTING, startSwing, swingAt, tickSwing } from '../src/dreams/boardwalk/hands.ts'
import { dice } from '../src/engine/kit.ts'
import { Body, startPhysics } from '../src/engine/physics.ts'
import { frameSeconds } from '../src/engine/time.ts'

const random = dice(5)
before(startPhysics)

test('you stay on the ground however unevenly the frames arrive', () => {
  const places = [[alley(), [-11.6, 0, 6.3]], [shop(), [1, 0, -0.55]], [village(), [0.4, DECK.y, 8]]] as const
  for (const [solids, feet] of places) for (let run = 0; run < 20; run++) {
    const body = new Body(solids, feet)
    let clock = 0
    for (let i = 0; i < 90; i++) {
      const now = clock + random.between(-3000, 3000)
      body.walk(new Vector3(), frameSeconds(clock, now))
      clock = now
    }
    assert.ok(Math.abs(body.feet.y - feet[1]) < 0.05, `ended at ${body.feet.y}`)
    body.dispose()
  }
})

test('holding the button swings the arm over and over, without jumping', () => {
  let swing = RESTING
  let last = 0
  let swings = 0
  for (let tick = 0; tick < 60; tick++) {
    swing = tickSwing(startSwing(swing))
    for (const partial of [0, 0.25, 0.5, 0.75]) {
      const at = swingAt(swing, partial)
      const step = Math.abs(at - last)
      assert.ok(Math.min(step, 1 - step) < 0.2, `jumped from ${last} to ${at}`)
      if (at < last) swings++
      last = at
    }
  }
  assert.ok(swings > 8, `only ${swings} swings`)
})
