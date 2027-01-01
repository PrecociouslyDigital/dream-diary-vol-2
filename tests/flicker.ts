import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector2, Vector3, type Material } from 'three'
import { matrix, type Placement } from '../src/engine/kit.ts'

type Flat = { part: number; corners: [Vector3, Vector3, Vector3]; normal: Vector3; offset: number; area: number }
export type Clash = { at: Vector3; area: number; parts: readonly [string, string] }
type Overlap = { middle: Vector3; normal: Vector3; area: number }

/** Faces closer together than this flicker at a distance. */
const TOUCHING = 0.0015
/** In square metres. Smaller overlaps are too small to see. */
const TOO_SMALL = 2e-5

/** Smaller faces are treated as hiding nothing, which keeps the search quick. */
const HIDES = 1e-3
/** How many overlaps between two parts are checked for being in sight, largest first. */
const CHECKED = 3

/** The outline of the area where two triangles on one plane overlap. */
const overlap = (subject: Vector2[], by: Vector2[]): Vector2[] => {
  const area = (p: Vector2[]) => p.reduce((sum, a, i) => sum + a.cross(p[(i + 1) % p.length]!), 0) / 2
  const edges = area(by) < 0 ? by.toReversed() : by
  return edges.reduce((kept, from, i) => {
    const along = edges[(i + 1) % edges.length]!.clone().sub(from)
    const side = (p: Vector2) => along.cross(p.clone().sub(from))
    return kept.flatMap((a, n) => {
      const b = kept[(n + 1) % kept.length]!
      const [sa, sb] = [side(a), side(b)]
      const crossing = (sa < 0) === (sb < 0) ? [] : [a.clone().lerp(b, sa / (sa - sb))]
      return sa >= 0 ? [a, ...crossing] : crossing
    })
  }, subject)
}

/** Collects shapes, and finds the faces that lie on top of each other and face the same way. */
export class FlickerFinder {
  readonly #names: string[] = []
  readonly #flats: Flat[] = []

  /** Each call adds one part, named after its material. A part is never compared with itself. */
  add(material: Material, geometry: BufferGeometry, placement: Placement) {
    const part = this.#names.push(material.name) - 1
    const [moved, position, index] = [matrix(placement), geometry.getAttribute('position'), geometry.index]
    const corner = (i: number) => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(moved)
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const corners: Flat['corners'] = [corner(i), corner(i + 1), corner(i + 2)]
      const normal = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0]))
      const area = normal.length() / 2
      if (area < TOO_SMALL) continue
      this.#flats.push({ part, corners, area, normal: normal.normalize(), offset: normal.dot(corners[0]) })
    }
  }

  /** Lists the flickering that someone could see from one of these spots. */
  find(eyes: readonly Vector3[]): Clash[] {
    const pairs = new Map<string, { parts: Clash['parts']; overlaps: Overlap[] }>()
    const key = ({ normal: { x, y, z } }: Flat) => [x, y, z].map(n => Math.round(n * 50)).join()
    for (const facing of Map.groupBy(this.#flats, key).values()) {
      const row = facing.toSorted((a, b) => a.offset - b.offset)
      row.forEach((a, i) => {
        for (const b of row.slice(i + 1)) {
          if (b.offset - a.offset > TOUCHING) break
          if (a.part === b.part || b.corners.some(c => Math.abs(a.normal.dot(c) - a.offset) > TOUCHING)) continue
          const across = Math.abs(a.normal.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)
          const u = across.cross(a.normal).normalize()
          const v = a.normal.clone().cross(u)
          const flat = (corners: Flat['corners']) => corners.map(c => new Vector2(c.dot(u), c.dot(v)))
          const shared = overlap(flat(a.corners), flat(b.corners))
          if (shared.length < 3) continue
          const area = Math.abs(shared.reduce((sum, p, n) => sum + p.cross(shared[(n + 1) % shared.length]!), 0)) / 2
          if (area < TOO_SMALL) continue
          const flatMiddle = shared.reduce((sum, p) => sum.add(p), new Vector2()).divideScalar(shared.length)
          const middle = u.clone().multiplyScalar(flatMiddle.x).addScaledVector(v, flatMiddle.y).addScaledVector(a.normal, b.offset)
          const pair = pairs.get(`${a.part},${b.part}`) ?? { parts: [this.#names[a.part]!, this.#names[b.part]!] as const, overlaps: [] }
          pair.overlaps.push({ middle, normal: a.normal, area })
          pairs.set(`${a.part},${b.part}`, pair)
        }
      })
    }
    const walls = this.#flats.filter(({ area }) => area > HIDES)
    const everything = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ side: DoubleSide }))
    everything.geometry.setAttribute('position', new BufferAttribute(new Float32Array(walls.flatMap(({ corners }) => corners.flatMap(c => c.toArray()))), 3))
    const isSeen = ({ middle, normal }: Overlap) => eyes.some(eye => {
      const from = middle.clone().addScaledVector(normal, 0.004)
      const way = eye.clone().sub(from)
      // Seen from too flat an angle, nothing shows.
      if (way.clone().normalize().dot(normal) < 0.05) return false
      return new Raycaster(from, way.clone().normalize(), 0, way.length()).intersectObject(everything).length === 0
    })
    return [...pairs.values()].flatMap(({ parts, overlaps }) => {
      const seen = overlaps.toSorted((a, b) => b.area - a.area).slice(0, CHECKED).filter(isSeen)
      return seen.length === 0 ? [] : [{ parts, at: seen[0]!.middle, area: seen.reduce((sum, { area }) => sum + area, 0) }]
    }).sort((a, b) => b.area - a.area)
  }
}
