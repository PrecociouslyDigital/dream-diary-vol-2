import { Box3, DoubleSide, InstancedMesh, LOD, Matrix4, Mesh, Vector3, type Material, type Object3D } from 'three'

/** Closer than this, two surfaces flicker. In metres. */
const TOUCHING = 0.0015
/** How finely overlaps are measured, in metres. */
const CELL = 0.05
/** Flat pieces smaller than this don't show. In square metres. */
const SMALLEST = 0.0015

/** Two surfaces in the same place. `area` is how much of them overlaps, in square metres. */
export type Overlap = { first: string; second: string; area: number; at: readonly [number, number, number]; facing: string }

/** Across, up and out from a plane. */
type Spot = readonly [number, number, number]
type Flat = { part: string; a: Vector3; b: Vector3; c: Vector3; out: Vector3; isTwoSided: boolean }

const nameOf = (part: Object3D, material: Material): string => {
  for (let at: Object3D | null = part; at; at = at.parent) if (at.name) return `${at.name} (${material.name || material.type})`
  return `${material.name || material.type} #${material.id}`
}

const flatsIn = (root: Object3D, near: Box3): Flat[] => {
  const flats: Flat[] = []
  const gather = (part: Object3D): void => {
    if (!part.visible) return
    if (part instanceof LOD) return part.levels.slice(0, 1).forEach(level => gather(level.object))
    part.children.forEach(gather)
    if (!(part instanceof Mesh)) return
    const { geometry } = part
    const materials = [part.material].flat() as Material[]
    if (materials.every(m => m.transparent || m.alphaTest > 0 || !m.depthWrite)) return
    geometry.computeBoundingBox()
    const [position, index] = [geometry.getAttribute('position'), geometry.getIndex()]
    if (!position) return
    const at = (i: number) => index ? index.getX(i) : i
    const total = Math.min(index?.count ?? position.count, geometry.drawRange.count)
    for (let copy = 0; copy < (part instanceof InstancedMesh ? part.count : 1); copy++) {
      const placed = part.matrixWorld.clone()
      if (part instanceof InstancedMesh) { const own = new Matrix4(); part.getMatrixAt(copy, own); placed.multiply(own) }
      if (!geometry.boundingBox!.clone().applyMatrix4(placed).intersectsBox(near)) continue
      const name = nameOf(part, materials[0]!)
      for (let i = 0; i + 2 < total; i += 3) {
        const [a, b, c] = [0, 1, 2].map(n => new Vector3().fromBufferAttribute(position, at(i + n)).applyMatrix4(placed)) as [Vector3, Vector3, Vector3]
        const out = b.clone().sub(a).cross(c.clone().sub(a))
        const area = out.length() / 2
        if (area < SMALLEST || !near.containsPoint(a)) continue
        flats.push({ part: name, a, b, c, out: out.divideScalar(area * 2), isTwoSided: materials.some(m => m.side === DoubleSide) })
      }
    }
  }
  gather(root)
  return flats
}

/** Finds solid surfaces that lie in the same place, which flicker as the player moves. It only looks inside `near`. */
export const findOverlaps = (root: Object3D, near: Box3): Overlap[] => {
  root.updateMatrixWorld(true)
  const planes = new Map<string, Flat[]>()
  for (const flat of flatsIn(root, near)) {
    // Opposite sides of one plane go together.
    const { x, y, z } = flat.out
    const sign = Math.sign(Math.abs(x) > 0.01 ? x : Math.abs(y) > 0.01 ? y : z)
    const key = [x, y, z].map(n => Math.round(n * sign * 200)).join()
    const same = planes.get(key)
    if (same) same.push(flat)
    else planes.set(key, [flat])
  }
  const found = new Map<string, Overlap>()
  for (const flats of planes.values()) {
    const { out } = flats[0]!
    const u = Math.abs(out.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0).cross(out).normalize()
    const v = out.clone().cross(u)
    const sorted = flats.map(flat => ({ flat, depth: out.dot(flat.a) })).toSorted((a, b) => a.depth - b.depth)
    for (let from = 0; from < sorted.length;) {
      let to = from + 1
      while (to < sorted.length && sorted[to]!.depth - sorted[to - 1]!.depth < 0.03) to++
      const layer = sorted.slice(from, to).map(s => s.flat)
      from = to
      if (layer.length < 2) continue
      const cells = new Map<string, { flat: Flat; depth: number }[]>()
      for (const flat of layer) {
        const [p, q, r] = [flat.a, flat.b, flat.c].map(k => [u.dot(k), v.dot(k), out.dot(k)] as const) as [Spot, Spot, Spot]
        const size = (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1])
        const [x0, x1] = [Math.min(p[0], q[0], r[0]), Math.max(p[0], q[0], r[0])]
        const [y0, y1] = [Math.min(p[1], q[1], r[1]), Math.max(p[1], q[1], r[1])]
        for (let i = Math.ceil(x0 / CELL); i * CELL < x1; i++) for (let j = Math.ceil(y0 / CELL); j * CELL < y1; j++) {
          const [x, y] = [i * CELL + 0.00071, j * CELL + 0.00053]
          const s = ((q[1] - r[1]) * (x - r[0]) + (r[0] - q[0]) * (y - r[1])) / size
          const t = ((r[1] - p[1]) * (x - r[0]) + (p[0] - r[0]) * (y - r[1])) / size
          if (s <= 0.001 || t <= 0.001 || s + t >= 0.999) continue
          const depth = s * p[2] + t * q[2] + (1 - s - t) * r[2]
          const cell = `${i},${j}`
          const here = cells.get(cell) ?? []
          cells.set(cell, here)
          // Surfaces that face away from each other don't flicker, unless one has two sides.
          const other = here.find(o => Math.abs(o.depth - depth) < TOUCHING && (flat.out.dot(o.flat.out) > 0 || flat.isTwoSided || o.flat.isTwoSided))?.flat
          here.push({ flat, depth })
          if (!other) continue
          const facing = flat.out.toArray().map(n => n.toFixed(1)).join()
          const spot = u.clone().multiplyScalar(x).addScaledVector(v, y).addScaledVector(out, depth)
          const key = [other.part, flat.part, facing, Math.round(depth * 20), Math.round(spot.x / 3), Math.round(spot.z / 3)].join('|')
          const known = found.get(key)
          if (known) known.area += CELL ** 2
          else found.set(key, { first: other.part, second: flat.part, area: CELL ** 2, at: spot.toArray(), facing })
        }
      }
    }
  }
  return [...found.values()].toSorted((a, b) => b.area - a.area)
}
