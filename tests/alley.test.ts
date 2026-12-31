import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Vector3 } from 'three'
import { alleysAway, BALCONY, BOLLARDS, BUILDING, flights, FOG_LOOP, fogOver, isInShop, middle, planFurnishings, planSolids, POLES, ROUNDABOUT, SHOP_DOORS, TURN } from '../src/dreams/boardwalk/alley.ts'
import { STOREY } from '../src/dreams/boardwalk/facade.ts'
import { Body, startPhysics } from '../src/engine/physics.ts'
import { WALK, walk, type Stop } from './walk.ts'

const START = [-11.6, 0, 6.3] as const
const ALONG = BALCONY / 2

const climbTo = (storey: number): Stop[] => flights.slice(0, storey).flatMap(({ foot, head, z, bottom }): Stop[] => [
  [middle(foot), bottom === 0 ? 5 : ALONG], [middle(foot), z], [middle(head), z], [middle(head), ALONG],
])
const report = (body: Body) => `stopped at ${body.feet.toArray().map(n => n.toFixed(2))}`

before(startPhysics)

test('the stairs reach every storey', () => {
  for (let storey = 1; storey < BUILDING.storeys; storey++) {
    const body = new Body(planSolids(), START)
    walk(body, climbTo(storey))
    assert.ok(Math.abs(body.feet.y - storey * STOREY) < 0.1, `storey ${storey}: ${report(body)}`)
    body.dispose()
  }
})

test('stairs are as quick to walk as flat ground, both ways', () => {
  const [{ from, to, z }] = [flights[0]!]
  const body = new Body(planSolids(), [from - 1, 0, z])
  walk(body, [[from, z]])
  for (const way of [[to, z], [from, z]] as const) {
    const pace = Math.abs(to - from) / walk(body, [way])
    assert.ok(pace > WALK * 0.9 && pace < WALK * 1.1, `walked at ${pace.toFixed(2)} metres a second`)
  }
  body.dispose()
})

test('every flight starts at the far end of the balcony from the last one', () => {
  for (const [i, flight] of flights.slice(1).entries()) {
    assert.ok(Math.abs(middle(flight.foot) - middle(flights[i]!.head)) > 4 * 4, `only a short walk to flight ${i + 1}`)
  }
})

test('you can walk from the opening shot into every shop door', () => {
  for (const [x, y] of SHOP_DOORS) {
    const body = new Body(planSolids(), START)
    walk(body, [...climbTo(Math.round(y / STOREY)), [x, ALONG], [x, -0.7]])
    assert.ok(isInShop(body.feet), `door at ${x}, ${y}: ${report(body)}`)
    body.dispose()
  }
})

test('both ends of every balcony stop right by a shop door or some stairs', () => {
  for (let storey = 1; storey < BUILDING.storeys; storey++) for (const far of [-100, 100]) {
    const body = new Body(planSolids(), START)
    walk(body, climbTo(storey))
    walk(body, [[far, ALONG]])
    const { x, y } = body.feet
    const ways = [
      ...SHOP_DOORS.map(([along, up]) => ({ along, up })),
      ...flights.flatMap(({ foot, head, bottom }) => [{ along: middle(foot), up: bottom }, { along: middle(head), up: bottom + STOREY }]),
    ]
    assert.ok(ways.some(({ along, up }) => Math.abs(y - up) < 0.1 && Math.abs(x - along) < 3), report(body))
    body.dispose()
  }
})

test('no pole stands in the way onto the stairs', () => {
  for (const { foot, head } of flights) for (const [low, high] of [foot, head]) {
    assert.ok(!POLES.some(x => x > low - 0.1 && x < high + 0.1), `a pole stands between ${low.toFixed(1)} and ${high.toFixed(1)}`)
  }
})

test('nobody walks through the scaffolding poles', () => {
  for (const x of POLES.filter(x => x < 30)) {
    const body = new Body(planSolids(), [x, 0, 6])
    for (let i = 0; i < 90; i++) {
      body.walk(new Vector3(0, 0, -WALK), 1 / 30)
      assert.ok(Math.hypot(body.feet.x - x, body.feet.z - BALCONY) > 0.3, `walked through the pole at ${x}`)
    }
    body.dispose()
  }
})

test('nobody walks through the bollards, benches, planters or trees, whichever way the middle is turned', () => {
  const furnishings = planFurnishings()
  for (let turned = 0; turned < ROUNDABOUT.alleys; turned++) {
    for (const { gate, turn } of furnishings) gate.isOpen = turn !== turned
    const things = [...BOLLARDS, ...furnishings.filter(f => f.turn === turned).map(({ gate: { solid } }) => [solid.centre[0], solid.centre[2]] as const)]
    for (const [x, z] of things) {
      const out = Math.hypot(x - ROUNDABOUT.x, z - ROUNDABOUT.z)
      const from = (out + 1.6) / out
      const body = new Body(planSolids(), [ROUNDABOUT.x + (x - ROUNDABOUT.x) * from, 0, ROUNDABOUT.z + (z - ROUNDABOUT.z) * from], furnishings.map(f => f.gate))
      for (let i = 0; i < 60; i++) body.walk(new Vector3(x - body.feet.x, 0, z - body.feet.z).setLength(WALK), 1 / 30)
      const away = Math.hypot(body.feet.x - x, body.feet.z - z)
      assert.ok(away > 0.3, `got within ${away.toFixed(2)} metres of the middle of something at ${x.toFixed(1)}, ${z.toFixed(1)}`)
      body.dispose()
    }
  }
})

test('the alley starts again without the fog ever flickering', () => {
  const seen: number[] = []
  let [x, loopedAt]: [number, number | undefined] = [10, undefined]
  for (let walked = 0; walked < 130; walked += 0.1) {
    x += 0.1
    if (x > FOG_LOOP.leaves) x = loopedAt = FOG_LOOP.returns
    const fog = fogOver(x, loopedAt)
    if (fog === 0) loopedAt = undefined
    seen.push(fog)
  }
  assert.ok(seen.includes(0) && seen.includes(1))
  for (const [i, fog] of seen.slice(1).entries()) assert.ok(Math.abs(fog - seen[i]!) < 0.03, `the fog jumped by ${Math.abs(fog - seen[i]!).toFixed(2)}`)
})

test('you can walk all the way into the fog, and out at the start', () => {
  for (const z of [3, 4.5, 6.5]) {
    const body = new Body(planSolids(), [10, 0, z])
    walk(body, [[FOG_LOOP.leaves + 0.5, z]])
    assert.ok(body.feet.x > FOG_LOOP.leaves, report(body))
    body.moveTo(new Vector3(FOG_LOOP.returns, 0, body.feet.z))
    walk(body, [[0, z]])
    assert.ok(Math.abs(body.feet.x) < 0.2, report(body))
    body.dispose()
  }
})

test('wandering round the roundabout always brings you back to the same alley', () => {
  for (let degrees = -180; degrees <= 180; degrees += 7) for (const radius of [5, 12, 24]) {
    const angle = degrees * Math.PI / 180
    const spot = new Vector3(radius * Math.cos(angle), 0, -radius * Math.sin(angle))
    const centre = new Vector3(ROUNDABOUT.x, 0, ROUNDABOUT.z)
    let turns = 0
    while (alleysAway(spot.clone().add(centre)) !== 0 && turns < 5) {
      spot.applyAxisAngle(new Vector3(0, 1, 0), -alleysAway(spot.clone().add(centre)) * TURN * Math.PI / 180)
      turns++
    }
    assert.ok(turns <= 2, `${degrees} degrees round needed ${turns} turns`)
  }
})
