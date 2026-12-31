import { BufferAttribute, PlaneGeometry, Vector3, type BufferGeometry } from 'three'
import { rootAngles } from '../../engine/roots.ts'
import { BLOCK, PIT, TO_FENCE, TO_KERB, toBlock, type Spot } from './block.ts'

/** Metres across one paving square. The squares meet at whole metres from the middle of the block. */
export const SQUARE = 1
/** How high a root lifts the pavement, how wide the hump is, and how far out it goes. */
const LIFT = { height: 0.19, width: 0.24, reach: 2.9, mound: 0.05 }
/** How closely a square follows the root under it. At 0 squares stay flat and only tilt. */
const BEND = 0.35
const DETAIL = 7

type Point = readonly [x: number, z: number]

/** How far the roots of one tree push the ground up, `x` and `z` metres from its trunk. */
const push = (angles: readonly number[], x: number, z: number) => {
  const out = Math.hypot(x, z)
  const fade = Math.max(0, 1 - out / LIFT.reach)
  const ridges = angles.reduce((sum, angle, i) => {
    const along = x * Math.cos(angle) + z * Math.sin(angle)
    const across = x * Math.sin(angle) - z * Math.cos(angle)
    return along <= 0 ? sum : sum + Math.exp(-((across / (LIFT.width * (1 + out * 0.35))) ** 2)) * (i % 2 === 0 ? 1 : 0.55)
  }, 0)
  return fade ** 1.3 * (LIFT.height * Math.min(1.2, ridges) + LIFT.mound)
}

/** How high the ground is at a spot in front of the houses, because of one tree. */
export const liftAt = (tree: Spot, seed: number, along: number, out: number) => {
  const { at: [treeX, , treeZ], turn } = toBlock(tree)
  const { at: [x, , z] } = toBlock({ side: tree.side, along, out })
  return push(rootAngles(seed).map(angle => angle - turn![1] * Math.PI / 180), x - treeX, z - treeZ)
}

/** The paving squares around a tree, each tilted by the roots beneath it. */
export const heave = (tree: Spot, seed: number): BufferGeometry[] => {
  const { at: [treeX, , treeZ], turn } = toBlock(tree)
  const angles = rootAngles(seed).map(angle => angle - turn![1] * Math.PI / 180)
  const lift = ([x, z]: Point) => push(angles, x - treeX, z - treeZ)
  const spot = (along: number, deep: number): Point => {
    const { at: [x, , z] } = toBlock({ side: tree.side, along, out: deep - BLOCK / 2 })
    return [x, z]
  }
  const [near, far] = [BLOCK / 2 + TO_FENCE, BLOCK / 2 + TO_KERB - PIT.kerb]
  const squares: BufferGeometry[] = []
  for (let along = tree.along - 4; along < tree.along + 4; along += SQUARE) for (let deep = Math.floor(near); deep < far; deep += SQUARE) {
    if (Math.abs(along + SQUARE / 2 - tree.along) < PIT.along / 2 && deep >= BLOCK / 2 + PIT.from) continue
    const [low, high] = [Math.max(deep, near), Math.min(deep + SQUARE, far)]
    const corners = [spot(along, low), spot(along + SQUARE, low), spot(along, high), spot(along + SQUARE, high)].map(lift) as [number, number, number, number]
    if (Math.max(...corners) < 0.006) continue
    const middle = corners.reduce((a, b) => a + b) / 4
    const [tiltAlong, tiltDeep] = [(corners[1] + corners[3] - corners[0] - corners[2]) / 2, (corners[2] + corners[3] - corners[0] - corners[1]) / 2]

    const square = new PlaneGeometry(1, 1, DETAIL, DETAIL)
    const [position, uv] = [square.getAttribute('position'), square.getAttribute('uv')]
    for (let i = 0; i < position.count; i++) {
      const [u, v] = [position.getX(i), -position.getY(i)]
      const isEdge = Math.max(Math.abs(u), Math.abs(v)) > 0.499
      const place = spot(along + (u + 0.5) * SQUARE, low + (v + 0.5) * (high - low))
      const flat = middle + tiltAlong * u + tiltDeep * v
      // The rim turns down, so that a square lifted above its neighbour has a side.
      const [x, z] = place
      position.setXYZ(i, x, isEdge ? -0.01 : 0.002 + Math.max(0, flat + (lift(place) - flat) * BEND), z)
      uv.setXY(i, x, -z)
    }
    // Pull the ring of points next to the rim out to it, so that the side is steep.
    const inner = 0.5 - 1 / DETAIL
    for (let i = 0; i < position.count; i++) {
      const [u, v] = [(i % (DETAIL + 1)) / DETAIL - 0.5, Math.floor(i / (DETAIL + 1)) / DETAIL - 0.5]
      if (Math.max(Math.abs(u), Math.abs(v)) > 0.499) continue
      const pull = (n: number) => Math.abs(Math.abs(n) - inner) < 0.001 ? Math.sign(n) * 0.488 : n
      const [x, z] = spot(along + (pull(u) + 0.5) * SQUARE, low + (pull(v) + 0.5) * (high - low))
      position.setX(i, x)
      position.setZ(i, z)
      uv.setXY(i, x, -z)
    }
    smooth(square)
    squares.push(square)
  }
  return squares
}

/** Points the normals up from the top of each square, and leaves the rim dark. */
const smooth = (square: BufferGeometry) => {
  square.computeVertexNormals()
  const normal = square.getAttribute('normal') as BufferAttribute
  const up = new Vector3()
  for (let i = 0; i < normal.count; i++) {
    up.fromBufferAttribute(normal, i)
    if (up.y < 0) up.negate()
    normal.setXYZ(i, ...up.toArray())
  }
}
