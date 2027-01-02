import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Quaternion, Vector3 } from 'three'
import { ARRIVED, clear, type Clearing } from '../src/dreams/killhouse/clearing.ts'
import { attackerYaw, fallen, FALL, LANDS, TURNS, type Tackle } from '../src/dreams/killhouse/fall.ts'
import { DOOR, FLANKS, IN_SIGHT, isInside, LAST_ENTERED, planMaze, rightOf, ROOMS, solidsOf, through, waitingAt, WALL, type Doorway, type Flank, type Maze } from '../src/dreams/killhouse/plan.ts'
import { dice } from '../src/engine/kit.ts'
import { Body, startPhysics } from '../src/engine/physics.ts'
import { walk, type Stop } from './walk.ts'

const EYES = 1.62
const mazes = Array.from({ length: 40 }, (_, seed) => planMaze(dice(seed)))

before(startPhysics)

/** A spot `past` metres through a doorway. */
const beyond = ({ at, way }: Doorway, past: number, aside = 0): { x: number; z: number } => {
  const right = rightOf(way)
  return { x: at.x + way.x * past + right.x * aside, z: at.z + way.z * past + right.z * aside }
}
const eyeAt = ({ x, z }: { x: number; z: number }, towards: readonly number[]) => {
  const at = new Vector3(x, EYES, z)
  return { at, looking: new Vector3(...towards).sub(at).normalize() }
}

test('every maze has all of its rooms, and none of them overlap', () => {
  for (const { rooms, doors } of mazes) {
    assert.equal(rooms.length, ROOMS)
    assert.equal(doors.length, ROOMS - 1)
    rooms.forEach((a, i) => rooms.slice(i + 1).forEach((b, n) => {
      const isClear = a.east <= b.west || b.east <= a.west || a.south <= b.north || b.south <= a.north
      assert.ok(isClear, `rooms ${i} and ${i + n + 1} overlap`)
    }))
  }
})

test('someone could wait on both sides of every doorway', () => {
  for (const { rooms, doors } of mazes) doors.forEach((door, i) => {
    for (const flank of FLANKS) {
      const [x, , z] = waitingAt(door, flank)
      for (const [dx, dz] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]] as const) assert.ok(isInside(rooms[i + 1]!, { x: x + dx, z: z + dz }))
    }
  })
})

test('the generator is behind a wall, and not in any room', () => {
  for (const { rooms, generator: { x, z } } of mazes) {
    assert.ok(!rooms.some(room => isInside(room, { x, z })))
    const away = Math.min(...rooms.map(({ west, east, north, south }) => Math.hypot(Math.max(west - x, 0, x - east), Math.max(north - z, 0, z - south))))
    assert.ok(away > 0.4 && away < 1, `${away.toFixed(2)} metres from the nearest room`)
  }
})

test('the turns differ from one maze to the next', () => {
  const turns = new Set(mazes.map(({ doors }) => doors.map(({ way }) => `${way.x}${way.z}`).join()))
  assert.equal(turns.size, mazes.length)
})

test('you can walk from the first room to the one that ends the dream', () => {
  for (const maze of mazes.slice(0, 6)) {
    const body = new Body(solidsOf(maze), [0, 0, -1])
    const stops = maze.doors.slice(0, LAST_ENTERED).flatMap((door): Stop[] => [-0.6, 0.6].map(past => beyond(door, past)).map(({ x, z }) => [x, z]))
    walk(body, stops)
    assert.ok(isInside(maze.rooms[LAST_ENTERED]!, body.feet), `stopped at ${body.feet.toArray().map(n => n.toFixed(1)).join()}`)
    body.dispose()
  }
})

test('nobody can see the last room, or a room that has not been built', () => {
  for (const maze of mazes.slice(0, 8)) {
    const body = new Body(solidsOf(maze), [0, 0, -1])
    const random = dice(4)
    maze.rooms.slice(0, LAST_ENTERED).forEach((room, i) => {
      const [far, out] = [maze.rooms[i + IN_SIGHT + 1], maze.doors[i]!]
      if (!far) return
      for (let n = 0; n < 250; n++) {
        const inside = { x: random.between(room.west, room.east), z: random.between(room.north, room.south) }
        const spot = n % 2 ? inside : beyond(out, random.between(-0.3, WALL / 2), random.between(-0.4, 0.4))
        const from = new Vector3(spot.x, EYES, spot.z)
        const to = new Vector3(random.between(far.west, far.east), random.between(0.1, 2), random.between(far.north, far.south))
        assert.ok(body.surfaceAlong(from, to.clone().sub(from).normalize(), to.distanceTo(from)), `room ${i} has a view of room ${i + IN_SIGHT + 1}`)
      }
    })
    body.dispose()
  }
})

/** Goes through one doorway, after looking at some of what is beside it from a spot in front of it. */
const goThrough = (maze: Maze, room: number, looksAt: readonly Flank[], luck = 0) => {
  const door = maze.doors[room]!
  let clearing: Clearing = { ...ARRIVED, room }
  const ahead = (past: number) => { const { x, z } = beyond(door, 5); return eyeAt(beyond(door, past), [x, EYES, z]) }
  const stand = (past: number, eye = ahead(past)) => {
    const outcome = clear(clearing, maze, eye, beyond(door, past), luck)
    if (outcome.kind === 'clearing') clearing = outcome.clearing
    return outcome
  }
  stand(-0.9)
  for (const flank of looksAt) stand(0.2, eyeAt(beyond(door, 0.2), waitingAt(door, flank)))
  stand(0.25)
  return stand(0.5)
}

test('you are safe if you look at both sides, and tackled from the side you missed', () => {
  for (const maze of mazes.slice(0, 10)) for (let room = 0; room < LAST_ENTERED - 1; room++) {
    assert.deepEqual(goThrough(maze, room, ['left', 'right']), { kind: 'clearing', clearing: { ...ARRIVED, room: room + 1 } })
    assert.deepEqual(goThrough(maze, room, ['left']), { kind: 'tackled', from: 'right', room: room + 1 })
    assert.deepEqual(goThrough(maze, room, ['right']), { kind: 'tackled', from: 'left', room: room + 1 })
    for (const [luck, from] of [[0.2, 'left'], [0.8, 'right']] as const) assert.deepEqual(goThrough(maze, room, [], luck), { kind: 'tackled', from, room: room + 1 })
  }
})

test('if you check neither side, you are tackled from the one you face away from, or a random one if you face straight on', () => {
  const maze = mazes[0]!
  for (let room = 0; room < 12; room++) for (const degrees of [-20, -3.5, -2.5, 0, 2.5, 3.5, 20]) for (const luck of [0, 0.3, 0.7, 0.99]) {
    const door = maze.doors[room]!
    const turned = degrees * Math.PI / 180
    const eye = eyeAt(beyond(door, 0.5), [0, EYES, 0])
    const { x, z } = beyond({ ...door, at: { x: 0, z: 0 } }, Math.cos(turned), Math.sin(turned))
    const outcome = clear({ ...ARRIVED, room }, maze, { ...eye, looking: new Vector3(x, 0, z) }, beyond(door, 0.5), luck)
    const from = Math.abs(degrees) < 3 ? luck < 0.5 ? 'left' : 'right' : degrees > 0 ? 'left' : 'right'
    assert.deepEqual(outcome, { kind: 'tackled', from, room: room + 1 })
  }
})

test('both sides of every doorway can be checked from outside it', () => {
  for (const maze of mazes) maze.doors.slice(0, LAST_ENTERED).forEach((door, room) => {
    const { west, east, north, south } = maze.rooms[room]!
    const standing = { west: west + 0.3, east: east - 0.3, north: north + 0.3, south: south - 0.3, seed: 0 }
    const spots = [-0.4, -0.6, -0.8, -1].flatMap(past => [-1.2, -0.9, -0.6, -0.4, 0.4, 0.6, 0.9, 1.2].map(aside => beyond(door, past, aside))).filter(spot => isInside(standing, spot))
    for (const flank of FLANKS) assert.ok(spots.some(spot => {
      const outcome = clear({ ...ARRIVED, room }, maze, eyeAt(spot, waitingAt(door, flank)), spot, 0)
      return outcome.kind === 'clearing' && outcome.clearing.seen[flank]
    }), `the ${flank} of doorway ${room} is hidden`)
  })
})

test('leaning lets someone check both sides of every doorway from straight in front of it', () => {
  for (const maze of mazes) maze.doors.slice(0, LAST_ENTERED).forEach((door, room) => {
    for (const [flank, lean] of [['left', 0.4], ['right', -0.4]] as const) {
      const eye = beyond(door, -0.45, lean)
      const outcome = clear({ ...ARRIVED, room }, maze, eyeAt(eye, waitingAt(door, flank)), beyond(door, -0.45), 0)
      assert.ok(outcome.kind === 'clearing' && outcome.clearing.seen[flank], `the ${flank} of doorway ${room} is hidden`)
    }
  })
})

test('looking at the wall that hides someone does not count', () => {
  for (const maze of mazes) maze.doors.forEach((door, i) => {
    for (const [flank, side] of [['left', -1], ['right', 1]] as const) {
      const spot = beyond(door, -0.8, side * (DOOR.width / 2 + 0.1))
      if (!isInside(maze.rooms[i]!, spot)) continue
      const outcome = clear({ ...ARRIVED, room: i }, maze, eyeAt(spot, waitingAt(door, flank)), spot, 0)
      assert.ok(outcome.kind === 'clearing' && !outcome.clearing.seen[flank])
    }
  })
})

test('the dream ends on the way into the third-to-last room, and going back is safe', () => {
  for (const maze of mazes) {
    assert.equal(goThrough(maze, LAST_ENTERED - 1, ['left', 'right']).kind, 'over')
    const back = clear({ ...ARRIVED, room: 3 }, maze, eyeAt(beyond(maze.doors[1]!, 0), [0, EYES, 0]), beyond(maze.doors[1]!, 0.5), 0)
    assert.equal(back.kind, 'clearing')
  }
})

test('the player falls away from the attacker, and never gets them in view', () => {
  const random = dice(9)
  for (let i = 0; i < 300; i++) {
    const angle = random.between(-Math.PI, Math.PI)
    const push = new Vector3(Math.sin(angle), 0, Math.cos(angle))
    const tackle: Tackle = { eye: new Vector3(3, EYES, -4), yaw: random.between(-9, 9), pitch: random.between(-1, 1), roll: random.between(-0.25, 0.25), push, space: random.between(0.1, 3), halfView: random.between(0.6, 1.15), ...random.chance(0.7) ? { watching: random.between(-4, 4) } : {} }
    assert.ok(new Vector3(-Math.sin(attackerYaw(tackle)), 0, -Math.cos(attackerYaw(tackle))).distanceTo(push.clone().negate()) < 1e-9)
    const startsFacingAway = Math.abs(Math.atan2(Math.sin(tackle.yaw - attackerYaw(tackle)), Math.cos(tackle.yaw - attackerYaw(tackle)))) > tackle.halfView
    let last = -1
    for (let t = 0; t <= FALL; t += 1 / 60) {
      const { eye, turn } = fallen(tackle, t)
      const moved = eye.clone().sub(tackle.eye)
      assert.ok(moved.dot(push) >= last - 1e-9 && moved.dot(push) <= tackle.space + 1e-9, 'went back, or into a wall')
      last = moved.dot(push)
      const ahead = new Vector3(0, 0, -1).applyQuaternion(turn).setY(0)
      if (startsFacingAway || t > 0.2) assert.ok(ahead.angleTo(push.clone().negate()) > tackle.halfView, `in view after ${t.toFixed(2)} seconds`)
    }
    const end = fallen(tackle, FALL)
    assert.ok(end.eye.y < 0.35, 'still on their feet')
    const side = new Vector3(0, 1, 0).applyQuaternion(end.turn)
    assert.ok(side.dot(push) > 0, 'their head leans towards the attacker')
  }
})

test('the player lies there for a moment, and then starts to turn round', () => {
  for (const yaw of [-2, 0, 1, 3]) for (const watching of [-2, 0, 2, undefined]) {
    const tackle: Tackle = { eye: new Vector3(0, EYES, 0), yaw, pitch: 0, roll: 0, push: new Vector3(1, 0, 0), space: 2, halfView: 0.88, ...watching === undefined ? {} : { watching } }
    const facing = (seconds: number) => new Vector3(0, 0, -1).applyQuaternion(fallen(tackle, seconds).turn).setY(0)
    assert.ok(TURNS > LANDS + 0.4 && facing(LANDS).angleTo(facing(TURNS)) < 0.01)
    assert.ok(facing(TURNS).angleTo(facing(FALL)) > 0.9, 'hardly turned')
    const halfway = facing((TURNS + FALL) / 2)
    assert.ok(facing(TURNS).angleTo(halfway) > halfway.angleTo(facing(FALL)) * 1.5, 'it does not slow down')
  }
})

test('a tackle carries them sideways at one speed until they land, and their head goes over after the rest of them', () => {
  for (const space of [0.6, 1.2, 4]) {
    const tackle: Tackle = { eye: new Vector3(0, EYES, 0), yaw: 0, pitch: 0, roll: 0, push: new Vector3(1, 0, 0), space, halfView: 0.88 }
    const speeds = [0.05, 0.15, 0.25, 0.32].map(t => (fallen(tackle, t + 0.01).eye.x - fallen(tackle, t).eye.x) / 0.01)
    assert.ok(speeds.every(speed => speed > 0.5 && Math.abs(speed - speeds[0]!) < 1e-6), speeds.join())
    const tilt = (seconds: number) => new Vector3(0, 1, 0).applyQuaternion(fallen(tackle, seconds).turn).x
    assert.ok(tilt(LANDS) < 0.35 && tilt(TURNS) > tilt(LANDS) * 2, `${tilt(LANDS)} then ${tilt(TURNS)}`)
  }
})

test('a fall starts where the player stood', () => {
  const tackle: Tackle = { eye: new Vector3(1, EYES, 2), yaw: 0.4, pitch: -0.1, roll: 0, push: new Vector3(1, 0, 0), space: 2, halfView: 0.9 }
  const { eye, turn } = fallen(tackle, 0)
  const before = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.1))
  assert.ok(eye.distanceTo(tackle.eye) < 1e-9 && turn.angleTo(before) < 1e-6)
})

test('a doorway measures how far through it you are', () => {
  for (const { doors } of mazes) for (const door of doors) {
    const { past, aside } = through(door, beyond(door, WALL, 0.3))
    assert.ok(Math.abs(past - WALL) < 1e-9 && Math.abs(aside - 0.3) < 1e-9)
  }
})
