import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Vector3 } from 'three'
import { nextHunt, type Hunt } from '../src/dreams/boardwalk/hunt.ts'
import { DECK, doors, findPath, planSolids, randomFloor, shops } from '../src/dreams/boardwalk/village.ts'
import { dice } from '../src/engine/kit.ts'
import { Body, startPhysics } from '../src/engine/physics.ts'
import { walk } from './walk.ts'

const STEP = 1 / 30
const random = dice(99)

before(startPhysics)

const catchPlayer = (player: Vector3, heading: 1 | -1) => {
  let hunt: Hunt = { kind: 'not here yet' }
  const opened: number[] = []
  for (let time = 0; time < 120; time += STEP) {
    hunt = nextHunt(hunt, { seconds: STEP, time, home: [player.x, DECK.y, player.z - heading * 5], player, pig: player, explored: true })
    if (hunt.kind === 'not here yet') continue
    if (hunt.opening) { hunt.opening.isOpen = true; opened.push(hunt.opening.z) }
    if (Math.hypot(hunt.x - player.x, hunt.z - player.z) < 0.85) return { time, opened }
  }
  return undefined
}

test('there is a way between any two spots', () => {
  for (let i = 0; i < 150; i++) {
    const [from, to] = [randomFloor(random), randomFloor(random)]
    assert.ok(findPath(from, to).length > 0, `no way from ${JSON.stringify(from)} to ${JSON.stringify(to)}`)
  }
})

test('he reaches you wherever you stand', () => {
  for (let i = 0; i < 25; i++) {
    for (const door of doors) door.isOpen = false
    const { x, z } = randomFloor(random)
    assert.ok(catchPlayer(new Vector3(x + 0.5, DECK.y, z + 0.5), random.chance(0.5) ? 1 : -1), `never reached ${x}, ${z}`)
  }
})

test('he opens the door if you hide in a shop', () => {
  shops.forEach((shop, i) => {
    for (const door of doors) door.isOpen = false
    const caught = catchPlayer(new Vector3(-7.5, DECK.y, shop.from + Math.floor(shop.width / 2) + 0.5), 1)
    assert.deepEqual(caught?.opened, [doors[i]!.z])
  })
})

test('a shut door stops you and an open one lets you through', () => {
  const door = doors[3]!
  for (const isOpen of [false, true]) {
    door.isOpen = isOpen
    const body = new Body(planSolids(), [0, DECK.y, door.z + 0.5], doors)
    walk(body, [[-6, door.z + 0.5]])
    assert.equal(body.feet.x < -5, isOpen)
    body.dispose()
  }
})
