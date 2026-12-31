import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { BoxGeometry, Mesh, Vector3 } from 'three'
import { cornersOf, planFood, pokesOut } from '../src/dreams/boardwalk/morsels.ts'
import { BESIDE_PAN, COUNTER, isBehindShelves, PAN, planSolids } from '../src/dreams/boardwalk/shop-plan.ts'
import { Syrup } from '../src/dreams/boardwalk/syrup.ts'
import { Body, startPhysics } from '../src/engine/physics.ts'
import { walk } from './walk.ts'

before(startPhysics)

test('you can weave between the shelves to the pan', () => {
  const body = new Body(planSolids(), [1, 0, -0.55])
  walk(body, [[-1.6, -2.7], [-2.35, -3.3], [-2.3, -4.1], [-2.1, -5.3], [2.3, -5.3], [2.25, -6.5], [2, -7.65], [-0.75, -7.65], [-0.7, -8.8], [-0.35, -9.8], [1, -10.8]])
  const away = Math.hypot(body.feet.x - 1, body.feet.z + 10.8)
  assert.ok(away < 0.15, `stopped at ${body.feet.toArray().map(n => n.toFixed(2))}`)
  body.dispose()
})

test('the shelves hide the woman with the pan once you round the corner, and never before', () => {
  const her = [BESIDE_PAN[0], BESIDE_PAN[2]] as const
  for (const inSight of [[1, -10.8], [PAN[0], PAN[2] + 0.8], [0.4, -10.2], [-0.35, -9.8], [-0.6, -8.8], [-0.7, -7.9]] as const) assert.ok(!isBehindShelves(inSight, her), `gone at ${inSight}`)
  for (const past of [[0.6, -7.65], [2, -7.65], [2.25, -6.5], [-2.1, -5.3], [1, -0.55]] as const) assert.ok(isBehindShelves(past, her), `still there at ${past}`)
})

test('there is no way behind the counter', () => {
  const spots = [[1, -0.55], [-1.5, -0.6], [-1.6, -2.7], [-2.35, -3.3], [-3, -3.4]] as const
  const behind = [[-3.3, -0.6], [-3, -1.5], [-3.4, -2.2], [-4.2, -0.4]] as const
  for (const [x, z] of spots) for (const goal of behind) {
    const body = new Body(planSolids(), [x, 0, z])
    walk(body, [goal])
    assert.ok(body.feet.x > COUNTER.left || body.feet.z < COUNTER.back, `got to ${body.feet.toArray().map(n => n.toFixed(2))}`)
    body.dispose()
  }
})

test('walking into the sign knocks it over with a clatter, and never blocks the way', () => {
  for (let degrees = 0; degrees < 360; degrees += 45) {
    const prop = new Mesh(new BoxGeometry(0.3, 0.63, 0.2).translate(0, 0.315, 0))
    prop.position.set(0, 0, -2)
    prop.rotation.y = degrees * Math.PI / 180
    const knocks: number[] = []
    const body = new Body([{ centre: [0, -0.5, 0], size: [20, 1, 20] }], [0, 0, 0], [], [{ prop, kilograms: 0.9, onKnock: speed => knocks.push(speed) }])
    walk(body, [[0, -0.5]])
    const up = () => new Vector3(0, 1, 0).applyQuaternion(prop.quaternion).y
    assert.ok(up() > 0.99 && knocks.length === 0, 'it moved before anyone touched it')
    walk(body, [[0, -4]])
    for (let i = 0; i < 120; i++) body.walk(new Vector3(), 1 / 60)
    assert.ok(up() < 0.5, `still standing at ${degrees} degrees`)
    assert.ok(knocks.length > 0 && prop.position.y > -0.05 && prop.position.length() < 9)
    assert.ok(body.feet.z < -3.8)
    body.dispose()
  }
})

test('the food stays inside the pan', () => {
  for (const { kind, geometry, morsel } of planFood()) {
    const poke = pokesOut(cornersOf(geometry, morsel))
    assert.ok(poke <= 0, `a ${kind} pokes out by ${(poke * 1000).toFixed(1)} mm`)
  }
})

test('tilting the pan never loses any syrup', () => {
  const syrup = new Syrup((x, z) => Math.hypot(x, z) < 0.02 ? 0.01 : 0, (x, z) => Math.hypot(x, z) < 0.06 ? 0.006 : 0)
  const poured = syrup.volume
  for (const angle of [1.05, 0, 0.6]) for (let i = 0; i < 90; i++) syrup.update(1 / 30, angle, angle * 0.01)
  assert.ok(Math.abs(syrup.volume / poured - 1) < 0.001 && syrup.depth.every(d => d >= 0))
})
