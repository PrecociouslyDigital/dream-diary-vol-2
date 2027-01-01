import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Vector3 } from 'three'
import { isClear, isTimeForHim, nextHunt, type Hunt } from '../src/dreams/boardwalk/hunt.ts'
import { DECK, doors, fencePosts, findPath, isFence, isFloor, isShopWall, planSolids, randomFloor, SHOPFRONT, shops } from '../src/dreams/boardwalk/village.ts'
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

test('he comes straight at you when nothing is in the way', () => {
  for (let i = 0; i < 40; i++) {
    for (const door of doors) door.isOpen = false
    const [a, b] = [randomFloor(random), randomFloor(random)]
    const player = new Vector3(a.x + 0.5, DECK.y, a.z + 0.5)
    const start = { x: b.x + 0.5, z: b.z + 0.5 }
    const away = Math.hypot(player.x - start.x, player.z - start.z)
    if (away < 3 || !isClear(start, player)) continue
    let hunt: Hunt = { kind: 'running', ...start, facing: 0, speed: 4.9, path: [], rethink: 0 }
    for (let time = 0; time < 0.8; time += STEP) hunt = nextHunt(hunt, { seconds: STEP, time, home: [0, DECK.y, 0], player, pig: player, explored: true })
    if (hunt.kind === 'not here yet') continue
    const off = Math.abs((hunt.x - start.x) * (player.z - start.z) - (hunt.z - start.z) * (player.x - start.x)) / away
    assert.ok(off < 0.01, `strayed ${off.toFixed(2)} metres from a straight line`)
  }
})

test('he never walks through a wall, a fence or a shut door', () => {
  for (let i = 0; i < 25; i++) {
    for (const door of doors) door.isOpen = false
    const [a, b] = [randomFloor(random), randomFloor(random)]
    const player = new Vector3(a.x + 0.5, DECK.y, a.z + 0.5)
    let hunt: Hunt = { kind: 'running', x: b.x + 0.5, z: b.z + 0.5, facing: 0, speed: 4.9, path: [], rethink: 0 }
    for (let time = 0; time < 40; time += STEP) {
      hunt = nextHunt(hunt, { seconds: STEP, time, home: [0, DECK.y, 0], player, pig: player, explored: true })
      if (hunt.kind === 'not here yet') break
      if (hunt.opening) hunt.opening.isOpen = true
      const cell = { x: Math.floor(hunt.x), z: Math.floor(hunt.z) }
      assert.ok(isFloor(cell), `stood in a wall at ${hunt.x.toFixed(2)}, ${hunt.z.toFixed(2)}`)
      assert.ok(!doors.some(d => !d.isOpen && d.x === cell.x && d.z === cell.z), 'walked through a shut door')
      if (Math.hypot(hunt.x - player.x, hunt.z - player.z) < 0.85) break
    }
  }
})

test('he catches someone who keeps sprinting away from him', () => {
  const SPRINT = 5.612
  for (const door of doors) door.isOpen = false
  // A deck with no end, so that only his speed can save him.
  const player = new Vector3(0.5, DECK.y, DECK.near - 90)
  let hunt: Hunt = { kind: 'walking', patience: 14, x: 0.5, z: DECK.near - 24, facing: 0, speed: 2.4, path: [], rethink: 1e9 }
  let time = 0
  for (; time < 240; time += STEP) {
    player.z -= SPRINT * STEP
    hunt = nextHunt(hunt, { seconds: STEP, time, home: [0, DECK.y, 0], player, pig: player, explored: true })
    if (hunt.kind !== 'not here yet' && Math.hypot(hunt.x - player.x, hunt.z - player.z) < 0.85) break
  }
  assert.ok(time < 180, `still running after ${time} seconds`)
})

test('something you can see stands at every edge of the floor', () => {
  for (let x = -12; x <= 4; x++) for (let z = DECK.far - 1; z <= DECK.near; z++) {
    if (!isFloor({ x, z })) continue
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const beside = { x: x + dx, z: z + dz }
      assert.ok(isFloor(beside) || isFence(beside) || isShopWall(beside), `nothing at ${beside.x}, ${beside.z}`)
    }
  }
})

test('the fences hold', () => {
  for (const { x, z } of fencePosts) {
    const [from] = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dx, dz]) => ({ x: x + dx, z: z + dz })).filter(isFloor)
    if (!from) continue
    const body = new Body(planSolids(), [from.x + 0.5, DECK.y, from.z + 0.5], doors)
    const push = new Vector3(x - from.x, 0, z - from.z).multiplyScalar(5.6)
    for (let i = 0; i < 60; i++) body.walk(push, STEP, { speed: 8.4, gravity: -28 })
    assert.ok(Math.abs(body.feet.x - from.x - 0.5) < 0.9 && Math.abs(body.feet.z - from.z - 0.5) < 0.9, `got past the fence at ${x}, ${z}`)
    body.dispose()
  }
})

test('nobody sprints to either end before he appears', () => {
  const [SPRINT, HOME] = [5.612, 8]
  for (const end of [DECK.far + 1, DECK.near - 1]) {
    const metresAway = Math.abs(end - HOME) - 10
    assert.ok(isTimeForHim({ time: metresAway / SPRINT, metresAway, metresWalked: metresAway }), `reached ${end} without him`)
  }
  assert.ok(!isTimeForHim({ time: 12, metresAway: 40, metresWalked: 60 }), 'he came before anyone had a look around')
})

test('he catches someone who sprints straight to either end and waits there', () => {
  const HOME = 8
  for (const end of [DECK.far + 1, DECK.near - 1]) {
    const player = new Vector3(0.5, DECK.y, HOME)
    let hunt: Hunt = { kind: 'not here yet' }
    let time = 0
    for (; time < 90; time += STEP) {
      player.z += Math.sign(end - player.z) * Math.min(Math.abs(end - player.z), 5.612 * STEP)
      const metresAway = Math.abs(player.z - HOME)
      hunt = nextHunt(hunt, { seconds: STEP, time, home: [0.5, DECK.y, HOME], player, pig: player, explored: isTimeForHim({ time, metresAway, metresWalked: metresAway }) })
      if (hunt.kind !== 'not here yet' && Math.hypot(hunt.x - player.x, hunt.z - player.z) < 0.85) break
    }
    assert.ok(time < 50, `${time.toFixed(0)} seconds at ${end}`)
  }
})

test('he never appears close by', () => {
  for (let z = DECK.far + 1; z < DECK.near - 1; z += 3) for (const heading of [1, -1]) {
    const player = new Vector3(0, DECK.y, z)
    const hunt = nextHunt({ kind: 'not here yet' }, { seconds: STEP, time: 0, home: [0, DECK.y, z - heading * 5], player, pig: player, explored: true })
    assert.ok(hunt.kind !== 'not here yet' && Math.abs(hunt.z - z) > 60 && isFloor({ x: 0, z: Math.floor(hunt.z) }))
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

test('you bump your head on an awning, and can still walk and jump everywhere else', () => {
  const LEAP = { speed: 8.4, gravity: -28 }
  const TALL = 1.7
  const jump = (x: number, z: number) => {
    const body = new Body(planSolids(), [x, DECK.y, z], doors)
    let [highest, airborne] = [0, 0]
    for (let time = 0; time < 1.2; time += 1 / 60) {
      body.walk(new Vector3(), 1 / 60, highest < 0.1 ? LEAP : undefined)
      highest = Math.max(highest, body.feet.y - DECK.y)
      if (body.feet.y - DECK.y > 0.05) airborne += 1 / 60
    }
    body.dispose()
    return { highest, airborne }
  }
  const free = jump(0.5, 0.5)
  assert.ok(free.highest > 1.1)
  for (const { from, width } of shops) for (const [out, underside] of [[1.5, 3], [2.3, 2.5]] as const) for (const z of [from + 0.6, from + width / 2]) {
    const { highest, airborne } = jump(SHOPFRONT + out, z)
    assert.ok(highest + TALL < underside + 0.02, `went ${(highest + TALL - underside).toFixed(2)} into the awning at ${z}`)
    // A full jump only just fits under the higher step.
    if (underside < 3) assert.ok(airborne < free.airborne * 0.85, 'hung in the air under the awning')
  }
})
