import { BoxGeometry, BufferAttribute, BufferGeometry, PlaneGeometry, Vector2 } from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

type Point = readonly [number, number]
/** The outline of a piece of carved stone, cut across. Each point is a distance along the wall and a distance out from it. */
type Profile = readonly Point[]

/** A curve from one point to another. It bulges towards `via`. */
const bend = ([x0, y0]: Point, [x1, y1]: Point, [vx, vy]: Point, steps = 4): Point[] => Array.from({ length: steps + 1 }, (_, i) => {
  const t = i / steps
  const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t ** 2]
  return [a * x0 + b * vx + c * x1, a * y0 + b * vy + c * y1]
})

/** How far carved stone reaches over the edge of an opening. Flush with the wall, the two flicker. */
export const LIP = 0.004

/** A plain frame with a rounded lip and a bead round the outside. */
const MOULDED: Profile = [
  [-LIP, -0.1], ...bend([-LIP, 0.015], [0.02, 0.035], [-LIP, 0.035]), ...bend([0.052, 0.035], [0.08, 0.06], [0.08, 0.035]),
  ...bend([0.08, 0.06], [0.096, 0.074], [0.08, 0.074], 3), ...bend([0.096, 0.074], [0.112, 0.058], [0.112, 0.074], 3), [0.112, 0],
]
/** A flat strip with grooves cut down it. */
const fluted = (wide: number, out: number, grooves: number): Profile => {
  const [edge, ridge] = [wide * 0.12, wide * 0.05]
  const groove = (wide - edge * 2 - ridge * (grooves - 1)) / grooves
  const cuts = Array.from({ length: grooves }, (_, i): Point[] => {
    const [from, to, deep] = [edge + i * (groove + ridge), edge + i * (groove + ridge) + groove, out - groove * 0.45]
    return [...bend([from, out], [(from + to) / 2, deep], [from, deep], 3), ...bend([(from + to) / 2, deep], [to, out], [to, deep], 3).slice(1)]
  })
  return [[-LIP, -0.1], [-LIP, out], ...cuts.flat(), [wide, out], [wide, 0]]
}
/** `CORNICE`, `SILL` and `BAND` are cut from top to bottom, so each point is a distance out from the wall and a height. */
const CORNICE: Profile = [
  [0, 0], [0.03, 0], ...bend([0.03, 0.015], [0.085, 0.055], [0.03, 0.055]), [0.1, 0.055], ...bend([0.1, 0.072], [0.122, 0.1], [0.122, 0.072]), [0.122, 0.108], [0, 0.125],
]
const SILL: Profile = [
  [0, -0.085], [0.03, -0.085], ...bend([0.03, -0.085], [0.046, -0.06], [0.03, -0.06], 3), [0.06, -0.06], ...bend([0.06, -0.06], [0.076, -0.042], [0.076, -0.06], 3), ...bend([0.076, -0.022], [0.052, 0], [0.076, 0], 3), [0, 0],
]
const BAND: Profile = [
  [0, 0], [0.02, 0], ...bend([0.02, 0.018], [0.045, 0.058], [0.02, 0.058]), [0.054, 0.058], ...bend([0.054, 0.058], [0.07, 0.077], [0.07, 0.058], 3), ...bend([0.07, 0.077], [0.054, 0.096], [0.07, 0.096], 3), [0.04, 0.1], [0.04, 0.124], [0, 0.14],
]
const BEAD: Profile = [...bend([0, 0], [0.015, 0.02], [0, 0.02], 3), ...bend([0.015, 0.02], [0.03, 0], [0.03, 0.02], 3)]

/** Draws a profile along a path across the wall. The profile faces left of the way the path goes, and corners are mitred. */
const sweep = (path: readonly Point[], profile: Profile, isClosed = false): BufferGeometry => {
  const points = path.map(([x, y]) => new Vector2(x, y))
  const facing = (i: number) => {
    const [from, to] = [points[(i + points.length) % points.length]!, points[(i + 1) % points.length]!]
    const along = to.clone().sub(from).normalize()
    return new Vector2(-along.y, along.x)
  }
  const last = points.length - 1
  const rings = isClosed ? [...points.keys(), 0] : [...points.keys()]
  const [spots, uvs, index] = [[] as number[], [] as number[], [] as number[]]
  let along = 0
  rings.forEach((i, ring) => {
    const [before, after] = [facing(isClosed || i > 0 ? i - 1 : 0), facing(isClosed || i < last ? i : last - 1)]
    const mitre = before.clone().add(after).divideScalar(1 + before.dot(after))
    if (ring > 0) along += points[i]!.distanceTo(points[rings[ring - 1]!]!)
    let across = 0
    profile.forEach(([over, out], j) => {
      if (j > 0) across += Math.hypot(over - profile[j - 1]![0], out - profile[j - 1]![1])
      spots.push(points[i]!.x + mitre.x * over, points[i]!.y + mitre.y * over, out)
      uvs.push(along, across)
      if (ring === 0 || j === 0) return
      const [a, b] = [(ring - 1) * profile.length + j - 1, ring * profile.length + j - 1]
      index.push(a, b, a + 1, a + 1, b, b + 1)
    })
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(spots), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  return toCreasedNormals(geometry.setIndex(index), 0.7)
}

/** Draws an outline along a path seen from above. `path` gives distances along the wall and out from it. */
const ledge = (path: readonly Point[], outline: Profile): BufferGeometry =>
  sweep(path, outline.map(([out, up]): Point => [out, -up])).rotateX(Math.PI / 2)
/** A path along the face of a wall that turns back into it at both ends. */
const across = (left: number, right: number, deep = 0.1): Point[] => [[left, -deep], [left, 0], [right, 0], [right, -deep]]

/** A moulded frame around an opening. */
export const frame = (around: readonly Point[]) => sweep(around, MOULDED)
/** A moulded ledge to go over a window or door. */
export const cornice = (left: number, right: number, deep?: number) => ledge(across(left, right, deep), CORNICE)
/** A window sill. */
export const sill = (left: number, right: number) => ledge(across(left, right), SILL)
/** A moulded band of stone. The path is seen from above. */
export const band = (path: readonly Point[]) => ledge(path, BAND)
/** A bead around a rectangle of wall. */
export const panel = (left: number, right: number, low: number, high: number) => sweep([[left, low], [left, high], [right, high], [right, low]], BEAD, true)
/** A grooved strip up one side of an opening whose edge is at `x`. */
export const pilaster = (x: number, side: -1 | 1, low: number, high: number, wide: number, out: number, grooves: number) =>
  sweep(side === -1 ? [[x, low], [x, high]] : [[x, high], [x, low]], fluted(wide, out, grooves))

/** A row of small blocks, as under a cornice. */
export const dentils = (left: number, right: number, low: number, high: number, out: number): BufferGeometry => {
  const count = Math.round((right - left) / 0.085)
  return mergeGeometries(Array.from({ length: count }, (_, i) => new BoxGeometry((right - left) / count * 0.58, high - low, out).translate(left + (right - left) * (i + 0.5) / count, (low + high) / 2, out / 2)))
}

/** A carved flower with a button in the middle, lying on the wall. */
export const rosette = (radius: number, petals = 6): BufferGeometry => {
  const [AROUND, RINGS] = [petals * 4, 5]
  const disc = new PlaneGeometry(1, 1, AROUND, RINGS)
  const [position, uv] = [disc.getAttribute('position'), disc.getAttribute('uv')]
  for (let i = 0; i < position.count; i++) {
    const [angle, r] = [(position.getX(i) + 0.5) * Math.PI * 2, 0.5 - position.getY(i)]
    const petal = Math.abs(Math.cos(angle * petals / 2))
    const reach = radius * r * (0.8 + 0.2 * petal)
    const up = r < 0.3 ? 0.34 : r > 0.95 ? 0 : 0.1 + 0.26 * petal * Math.sin((r - 0.2) / 0.8 * Math.PI)
    position.setXYZ(i, Math.cos(angle) * reach, Math.sin(angle) * reach, up * radius)
    uv.setXY(i, Math.cos(angle) * reach, Math.sin(angle) * reach)
  }
  disc.computeVertexNormals()
  return disc
}
