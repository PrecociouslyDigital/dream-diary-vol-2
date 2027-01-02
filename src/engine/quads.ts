import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, Vector3, type Material } from 'three'
import { matrix, type Placement } from './kit.ts'
import { rest } from './pace.ts'

type Corner = readonly [x: number, y: number, z: number]
type Pile = { position: number[]; normal: number[]; uv: number[]; colour: number[] }

/** Collects thousands of flat four-sided pieces and draws them with one call per material in each square of the map. Much quicker to fill than a `Batch`. UVs are in metres. */
export class Quads {
  readonly #piles = new Map<Material, Map<string, Pile>>()
  readonly #every: number

  /** `every` is the size of a square of the map, in metres. Squares out of view aren't drawn. */
  constructor(every: number) { this.#every = every }

  /** Adds pieces placed relative to one spot. They are all culled with the square that spot is in. */
  at(placement: Placement) {
    const placed = matrix(placement)
    const square = placement.at.map(n => Math.floor(n / this.#every))
    const pileOf = (material: Material) => {
      const squares = this.#piles.get(material) ?? new Map<string, Pile>()
      this.#piles.set(material, squares)
      const key = `${square[0]},${square[2]}`
      const pile = squares.get(key) ?? { position: [], normal: [], uv: [], colour: [] }
      squares.set(key, pile)
      return pile
    }
    const add = (isJoined: boolean, material: Material, colour: Color, corners: readonly [Corner, Corner, Corner, Corner]) => {
      const pile = pileOf(material)
      const [a, b, , d] = corners.map(c => new Vector3(...c)) as [Vector3, Vector3, Vector3, Vector3]
      const flat = corners.map(c => new Vector3(...c))
      const along = b.clone().sub(a).normalize()
      const out = along.clone().cross(d.clone().sub(a)).normalize()
      if (isJoined) along.set(0, 1, 0).cross(out).normalize()
      const up = out.clone().cross(along)
      const normal = out.transformDirection(placed)
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const point = flat[i]!
        const from = isJoined ? point : point.clone().sub(a)
        pile.uv.push(from.dot(along), from.dot(up))
        pile.position.push(...point.clone().applyMatrix4(placed).toArray())
        pile.normal.push(normal.x, normal.y, normal.z)
        pile.colour.push(colour.r, colour.g, colour.b)
      }
    }
    /** Corners go anticlockwise from the bottom left, as seen from the front. Repeat the last one for a triangle. */
    const quad = (material: Material, colour: Color, ...corners: readonly [Corner, Corner, Corner, Corner]) => add(false, material, colour, corners)
    /** An upright piece of a wall, whose texture lines up with the pieces next to it. */
    const wall = (material: Material, colour: Color, ...corners: readonly [Corner, Corner, Corner, Corner]) => add(true, material, colour, corners)
    /** An upright box standing on `y`, without its underside. */
    const box = (material: Material, colour: Color, [x, y, z]: Corner, [wide, tall, deep]: Corner) => {
      const [l, r, b, t, n, f] = [x - wide / 2, x + wide / 2, y, y + tall, z + deep / 2, z - deep / 2]
      quad(material, colour, [l, b, n], [r, b, n], [r, t, n], [l, t, n])
      quad(material, colour, [r, b, f], [l, b, f], [l, t, f], [r, t, f])
      quad(material, colour, [l, b, f], [l, b, n], [l, t, n], [l, t, f])
      quad(material, colour, [r, b, n], [r, b, f], [r, t, f], [r, t, n])
      quad(material, colour, [l, t, n], [r, t, n], [r, t, f], [l, t, f])
    }
    /** A `box` with its underside, for something that can be seen from below. */
    const slab = (material: Material, colour: Color, [x, y, z]: Corner, [wide, tall, deep]: Corner) => {
      box(material, colour, [x, y, z], [wide, tall, deep])
      const [l, r, n, f] = [x - wide / 2, x + wide / 2, z + deep / 2, z - deep / 2]
      quad(material, colour, [l, y, f], [r, y, f], [r, y, n], [l, y, n])
    }
    return {
      quad, wall, box, slab,
      /** Turns a point, or a direction, near this spot into one in the scene. */
      world: (point: Corner) => new Vector3(...point).applyMatrix4(placed),
      way: (direction: Corner) => new Vector3(...direction).transformDirection(placed),
    }
  }

  async build(): Promise<Group> {
    const group = new Group()
    for (const [material, squares] of this.#piles) for (const { position, normal, uv, colour } of squares.values()) {
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
      geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3))
      geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
      geometry.setAttribute('color', new Float32BufferAttribute(colour, 3))
      const mesh = new Mesh(geometry, material)
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
      await rest()
    }
    return group
  }
}
export type Spot = ReturnType<Quads['at']>
