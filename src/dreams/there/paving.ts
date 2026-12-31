import { BufferAttribute, BufferGeometry, PlaneGeometry, Vector3 } from 'three'
import type { Metres } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'
import { rootAngles } from '../../engine/roots.ts'
import { BLOCK, PIT, SIDES, SQUARE, TO_FENCE, TO_KERB, toBlock, type Side, type Spot } from './block.ts'

/** How high a root lifts the pavement, how wide the hump is, and how far out it goes. */
const LIFT = { height: 0.17, width: 0.3, reach: 3.1, mound: 0.05 }
/** How closely a slab follows the root under it. At 0 slabs stay flat and only tilt. */
const BEND = 0.12
const DETAIL = 3
/** Metres between a slab and its neighbour. */
const GAP = 0.009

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

/** Finds how high one tree has lifted the ground at a spot in front of the houses. */
export const lifter = (tree: Spot, seed: number) => {
  const { at: [treeX, , treeZ], turn } = toBlock(tree)
  const angles = rootAngles(seed).map(angle => angle - turn![1] * Math.PI / 180)
  return (along: number, out: number) => {
    const { at: [x, , z] } = toBlock({ side: tree.side, along, out })
    return push(angles, x - treeX, z - treeZ)
  }
}

type Corner = { along: number; out: number }
/** A flat panel between four corners, given left to right and then down. */
const panel = (corners: readonly [Vector3, Vector3, Vector3, Vector3], uvs: readonly (readonly [number, number])[]) => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners.flatMap(c => c.toArray())), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs.flat()), 2))
  geometry.setIndex([0, 2, 1, 1, 2, 3])
  geometry.computeVertexNormals()
  return geometry
}

/** Lights an edge as if it were worn round, so that it is not black when it faces away from the sun. */
const catchSky = (edge: BufferGeometry) => {
  const normal = edge.getAttribute('normal')
  for (let i = 0; i < normal.count; i++) {
    const { x, y, z } = new Vector3().fromBufferAttribute(normal, i).add(new Vector3(0, 1, 0)).normalize()
    normal.setXYZ(i, x, y, z)
  }
}

/** The slabs that the roots of a tree have lifted and tilted. */
export const heave = (tree: Spot, seed: number): BufferGeometry[] => {
  const lift = lifter(tree, seed)
  const column = Math.floor(tree.along / SQUARE.along)
  const pieces: BufferGeometry[] = []
  for (let i = column - 2; i <= column + 2; i++) for (const row of [0, 1]) {
    if (i === column && row === 1) continue
    const from: Corner = { along: i * SQUARE.along + GAP / 2, out: TO_FENCE + row * SQUARE.deep + GAP / 2 }
    const [wide, deep] = [SQUARE.along - GAP, SQUARE.deep - GAP]
    const at = (u: number, v: number): Corner => ({ along: from.along + u * wide, out: from.out + v * deep })
    const [a, b, c, d] = ([[0, 0], [1, 0], [0, 1], [1, 1]] as const).map(([u, v]) => { const p = at(u, v); return lift(p.along, p.out) }) as [number, number, number, number]
    if (Math.max(a, b, c, d) < 0.006) continue
    const [middle, tiltAlong, tiltDeep] = [(a + b + c + d) / 4, (b + d - a - c) / 2, (c + d - a - b) / 2]
    const height = (u: number, v: number) => {
      const p = at(u, v)
      const flat = middle + tiltAlong * (u - 0.5) + tiltDeep * (v - 0.5)
      return 0.003 + Math.max(0, flat + (lift(p.along, p.out) - flat) * BEND)
    }
    const point = (u: number, v: number, up = height(u, v)) => {
      const p = at(u, v)
      const { at: [x, , z] } = toBlock({ side: tree.side, ...p })
      return new Vector3(x, up, z)
    }
    const top = new PlaneGeometry(1, 1, DETAIL, DETAIL)
    const [position, uv] = [top.getAttribute('position'), top.getAttribute('uv')]
    for (let n = 0; n < position.count; n++) {
      const spot = point(position.getX(n) + 0.5, 0.5 - position.getY(n))
      position.setXYZ(n, spot.x, spot.y, spot.z)
      uv.setXY(n, spot.x, -spot.z)
    }
    top.computeVertexNormals()
    pieces.push(top)
    const edges = [[[0, 1], [1, 1]], [[1, 1], [1, 0]], [[1, 0], [0, 0]], [[0, 0], [0, 1]]] as const
    for (const [[u0, v0], [u1, v1]] of edges) {
      const [near, far] = [point(u0, v0), point(u1, v1)]
      const long = near.distanceTo(far)
      const side = panel([near, far, point(u0, v0, -0.03), point(u1, v1, -0.03)], [[0, near.y], [long, far.y], [0, 0], [long, 0]])
      catchSky(side)
      pieces.push(side)
    }
  }
  return pieces
}

/** The earth around a trunk, which the roots have pushed up as well. */
export const mound = (tree: Spot, seed: number): BufferGeometry => {
  const lift = lifter(tree, seed)
  const [along, deep] = [Math.floor(tree.along / SQUARE.along) * SQUARE.along, PIT.to - PIT.from]
  const top = new PlaneGeometry(1, 1, 14, 14)
  const [position, uv] = [top.getAttribute('position'), top.getAttribute('uv')]
  for (let n = 0; n < position.count; n++) {
    const spot = { along: along + (position.getX(n) + 0.5) * SQUARE.along, out: PIT.from + (0.5 - position.getY(n)) * deep }
    const { at: [x, , z] } = toBlock({ side: tree.side, ...spot })
    position.setXYZ(n, x, 0.008 + lift(spot.along, spot.out) * 0.5, z)
    uv.setXY(n, x, -z)
  }
  top.computeVertexNormals()
  return top
}

export type Slab = { at: Metres; size: Metres; turn: Metres; shade: number }
export const planSlabs = (): Slab[] => SIDES.flatMap(side => {
  const random = dice(900 + side)
  return Array.from({ length: 48 }, (_, i) => i - 24).flatMap(i => [0, 1].map((row): Slab => {
    const { at, turn } = toBlock({ side, along: (i + 0.5) * SQUARE.along, out: TO_FENCE + (row + 0.5) * SQUARE.deep, up: -0.004 })
    return { at, turn: turn!, size: [SQUARE.along, 0.01, SQUARE.deep], shade: random.between(0.8, 1.04) * (random.chance(0.08) ? 1.12 : 1) }
  }))
})

/** A line between slabs or kerbstones, as the middle and size of a thin box. */
export type Joint = { at: Metres; size: Metres; turn: Metres }
const JOINT = 0.02
const joint = (side: Side, along: readonly [number, number], out: readonly [number, number], up = 0): Joint => {
  const { at, turn } = toBlock({ side, along: (along[0] + along[1]) / 2, out: (out[0] + out[1]) / 2, up })
  return { at, turn: turn!, size: [along[1] - along[0], 0.012, out[1] - out[0]] }
}

/** The lines tooled into the concrete, and the gaps between kerbstones. */
export const planJoints = (): Joint[] => SIDES.flatMap(side => {
  const end = BLOCK / 2 + TO_FENCE
  const across = Array.from({ length: 49 }, (_, i) => (i - 24) * SQUARE.along)
  return [
    ...[TO_FENCE, TO_FENCE + SQUARE.deep].map((out, i) => joint(side, [-end - (i === 0 ? 3.1 : 2.8), end + (i === 0 ? 3.1 : 2.8)], [out - JOINT / 2, out + JOINT / 2])),
    ...across.map(along => joint(side, [along - JOINT / 2, along + JOINT / 2], [TO_FENCE, PIT.to])),
    ...across.map(along => joint(side, [along + 0.4 - 0.004, along + 0.4 + 0.004], [PIT.to, TO_KERB + 0.001], -0.003)),
  ]
})
