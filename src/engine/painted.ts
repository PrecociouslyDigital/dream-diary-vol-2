import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, Vector3, type Material } from 'three'

type Corner = readonly [x: number, y: number, z: number]
export type Curve = readonly [Corner, Corner, Corner, Corner]
/** How much light reaches a spot on a surface that faces `out`. */
export type Shine = (at: Vector3, out: Vector3) => Color

/** Builds flat pieces with their light painted on. Nothing else in a scene changes how they look, so use it with materials that ignore light. */
export class Painted {
  readonly #piles = new Map<Material, { position: number[]; normal: number[]; uv: number[]; colour: number[] }>()
  readonly #shine: Shine

  constructor(shine: Shine) { this.#shine = shine }

  /** Corners go round in order. `facing` only has to be roughly right. The piece is cut up every `every` metres, which is as fine as its light gets. On a curved surface, `curve` says which way each corner faces. */
  sheet(surface: Material, tint: Color, [a, b, c, d]: readonly [Corner, Corner, Corner, Corner], facing: Corner, every = 0.45, curve?: Curve) {
    const [pa, pb, pc, pd] = [new Vector3(...a), new Vector3(...b), new Vector3(...c), new Vector3(...d)]
    const pile = this.#piles.get(surface) ?? { position: [], normal: [], uv: [], colour: [] }
    this.#piles.set(surface, pile)
    const along = pb.clone().sub(pa).normalize()
    const out = pc.clone().sub(pa).cross(pd.clone().sub(pb)).normalize()
    if (out.dot(new Vector3(...facing)) < 0) out.negate()
    const up = out.clone().cross(along)
    const [m, n] = [Math.ceil(Math.max(pa.distanceTo(pb), pd.distanceTo(pc)) / every), Math.ceil(Math.max(pa.distanceTo(pd), pb.distanceTo(pc)) / every)]
    const spots = Array.from({ length: (m + 1) * (n + 1) }, (_, k) => {
      const [i, j] = [k % (m + 1), Math.floor(k / (m + 1))]
      const at = pa.clone().lerp(pb, i / m).lerp(pd.clone().lerp(pc, i / m), j / n)
      const [fa, fb, fc, fd] = (curve ?? [out, out, out, out].map(o => o.toArray())).map(f => new Vector3(...f as Corner)) as [Vector3, Vector3, Vector3, Vector3]
      const facing = fa.lerp(fb, i / m).lerp(fd.lerp(fc, i / m), j / n).normalize()
      return { at, facing, light: this.#shine(at.clone().addScaledVector(facing, 0.02), facing).multiply(tint) }
    })
    const isFlat = Math.abs(out.y) > 0.6
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
      const { at, facing, light } = spots[i + u + (j + v) * (m + 1)]!
      pile.position.push(at.x, at.y, at.z)
      pile.normal.push(facing.x, facing.y, facing.z)
      // Square walls and floors line up with their neighbours. Slanted ones use their own edges.
      pile.uv.push(...Math.abs(out.y) > 0.99 ? [at.x, at.z] : Math.abs(out.x) > 0.99 ? [at.z, at.y] : Math.abs(out.z) > 0.99 ? [at.x, at.y] : isFlat ? [at.x, at.z] : [at.dot(along), at.dot(up)])
      pile.colour.push(light.r, light.g, light.b)
    }
  }

  build(): Group {
    const group = new Group()
    for (const [surface, { position, normal, uv, colour }] of this.#piles) {
      const shape = new BufferGeometry()
      shape.setAttribute('position', new Float32BufferAttribute(position, 3))
      shape.setAttribute('uv', new Float32BufferAttribute(uv, 2))
      shape.setAttribute('color', new Float32BufferAttribute(colour, 3))
      shape.setAttribute('normal', new Float32BufferAttribute(normal, 3))
      group.add(new Mesh(shape, surface))
    }
    return group
  }
}
