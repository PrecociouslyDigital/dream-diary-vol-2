import { BufferAttribute, BufferGeometry, CircleGeometry, Color, Euler, Matrix4, SphereGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Metres } from '../../engine/dream.ts'
import { bowl, SPAN } from './syrup.ts'

/** How far the food slides when the pan is fully tilted, in metres. */
export const SLIDE = 0.011

const ARC = 3.9
const CURL = 0.021

/** A point along a curled shrimp, from its cut end at 0 to its tail at 1. */
const spine = (t: number): Vector3 => {
  const radius = CURL * (1.05 - 0.3 * t)
  return new Vector3(Math.cos(t * ARC) * radius, 0, Math.sin(t * ARC) * radius)
}
const girth = (t: number) => 0.0098 * (1 - 0.58 * t) * Math.min(1, 0.45 + t * 9) * (1 + 0.07 * Math.abs(Math.sin(t * Math.PI * 6)))

const coloured = (geometry: BufferGeometry, colour: (i: number) => Color) => {
  const colours = new Float32Array(geometry.getAttribute('position').count * 3)
  for (let i = 0; i < colours.length / 3; i++) colour(i).toArray(colours, i * 3)
  return geometry.setAttribute('color', new BufferAttribute(colours, 3))
}

/** Peeled, with the head off and the tail on. */
export const shrimp = (): BufferGeometry => {
  const [RINGS, AROUND] = [44, 12]
  const positions: number[] = []
  const indices: number[] = []
  for (let ring = 0; ring <= RINGS; ring++) {
    const t = ring / RINGS
    const centre = spine(t)
    const outward = centre.clone().normalize()
    for (let i = 0; i <= AROUND; i++) {
      const angle = i / AROUND * Math.PI * 2
      positions.push(...centre.clone().addScaledVector(outward, Math.cos(angle) * girth(t) * 1.12).add(new Vector3(0, Math.sin(angle) * girth(t), 0)).toArray())
      if (ring < RINGS && i < AROUND) {
        const [a, b] = [ring * (AROUND + 1) + i, (ring + 1) * (AROUND + 1) + i]
        indices.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
  }
  const flesh = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(positions), 3)).setIndex(indices)
  flesh.computeVertexNormals()
  const [pale, orange, red] = [new Color('#f6cdb2'), new Color('#ea7a42'), new Color('#c5401d')]
  coloured(flesh, i => pale.clone().lerp(orange, 0.5 + 0.5 * Math.sin(Math.floor(i / (AROUND + 1)) / RINGS * Math.PI * 12)))

  const [end, before] = [spine(1), spine(0.95)]
  const heading = Math.atan2(end.x - before.x, end.z - before.z)
  const fins = [-0.55, 0, 0.55].map(spread => {
    const fin = new SphereGeometry(1, 10, 8).scale(0.0042, 0.0014, 0.0105).translate(0, 0, 0.0095)
    return coloured(fin.rotateY(heading + spread).translate(end.x, end.y, end.z), () => red)
  })
  const cut = new CircleGeometry(girth(0.02), 14).translate(spine(0).x, 0, 0)
  return mergeGeometries([flesh, ...fins, coloured(cut, () => pale)].map(part => {
    const loose = part.toNonIndexed()
    loose.deleteAttribute('uv')
    return loose
  }))
}

const CHIP = { radius: 0.027, rings: 9, around: 40 }
/** A curved, blistered crisp. Its UVs lay a square picture over the whole slice. */
export const chip = (): BufferGeometry => {
  const { radius, rings, around } = CHIP
  const [positions, uvs, indices]: [number[], number[], number[]] = [[0, 0, 0], [0.5, 0.5], []]
  for (let ring = 1; ring <= rings; ring++) for (let i = 0; i < around; i++) {
    const [out, angle] = [ring / rings, i / around * Math.PI * 2]
    const reach = radius * out * (1 + 0.035 * Math.sin(angle * 3 + 1) + 0.02 * Math.sin(angle * 7))
    const [x, y] = [Math.cos(angle) * reach * 1.2, Math.sin(angle) * reach * 0.95]
    const blisters = 0.0009 * Math.sin(x * 420 + 1) * Math.cos(y * 380) + 0.0006 * Math.sin(x * 800 + y * 640)
    positions.push(x, y, 11 * (x * x - y * y) + blisters)
    uvs.push(0.5 + Math.cos(angle) * out / 2, 0.5 + Math.sin(angle) * out / 2)
    const [here, next] = [(ring - 1) * around + 1 + i, (ring - 1) * around + 1 + (i + 1) % around]
    if (ring === 1) indices.push(0, here, next)
    else indices.push(here - around, here, next, here - around, next, next - around)
  }
  const slice = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    .setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
    .setIndex(indices)
  slice.computeVertexNormals()
  return slice.rotateX(-Math.PI / 2)
}

export type Morsel = { at: Metres; turn: number; tip: number }
const SHRIMP: readonly Morsel[] = [
  { at: [-0.022, 0.017, 0.02], turn: 0.6, tip: 0.16 }, { at: [0.03, 0.02, -0.014], turn: 3.9, tip: -0.2 },
]
const CHIPS: readonly Morsel[] = [
  { at: [-0.044, 0.01, -0.026], turn: 0.7, tip: 0.3 }, { at: [0.002, 0.013, -0.042], turn: 2.1, tip: -0.32 }, { at: [0.05, 0.011, 0.014], turn: 1.2, tip: 0.42 },
  { at: [0.014, 0.01, 0.046], turn: 2.9, tip: -0.2 }, { at: [-0.05, 0.012, 0.03], turn: 4.1, tip: 0.38 }, { at: [-0.006, 0.015, -0.006], turn: 5.2, tip: 0.12 },
  { at: [0.034, 0.018, 0.036], turn: 0.2, tip: -0.45 }, { at: [-0.026, 0.02, -0.02], turn: 1.7, tip: -0.5 },
]

const matrixOf = ({ at, turn, tip }: Morsel) => new Matrix4().makeRotationFromEuler(new Euler(tip, turn, 0, 'YXZ')).setPosition(...at)
export const cornersOf = (geometry: BufferGeometry, morsel: Morsel): Vector3[] => {
  const [position, matrix] = [geometry.getAttribute('position'), matrixOf(morsel)]
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix))
}

const CLEARANCE = 0.0008
/** How far a piece pokes through the pan, at rest or slid all the way. */
export const pokesOut = (corners: readonly Vector3[]) =>
  Math.max(...corners.flatMap(({ x, y, z }) => [0, SLIDE].map(slid => bowl(Math.hypot(x, z + slid)) - y)))

/** Nudges a piece up and in until it fits inside the pan. */
const settle = (geometry: BufferGeometry, morsel: Morsel): Morsel => {
  if (pokesOut(cornersOf(geometry, morsel)) <= -CLEARANCE) return morsel
  const [x, y, z] = morsel.at
  return settle(geometry, { ...morsel, at: [x * 0.98, y + 0.0003, z * 0.98 - 0.0001] })
}

export type Food = { kind: 'shrimp' | 'chip'; geometry: BufferGeometry; morsel: Morsel }
export const planFood = (): Food[] => {
  const [oneShrimp, oneChip] = [shrimp(), chip()]
  return [
    ...SHRIMP.map(morsel => ({ kind: 'shrimp', geometry: oneShrimp, morsel: settle(oneShrimp, morsel) }) as const),
    ...CHIPS.map(morsel => ({ kind: 'chip', geometry: oneChip, morsel: settle(oneChip, morsel) }) as const),
  ]
}

const FINE = 200
/** The height of the food's top at any spot, or 0 where there is none. */
export const topOf = (food: readonly Food[]): ((x: number, z: number) => number) => {
  const tops = new Float32Array(FINE * FINE)
  const column = (metres: number) => (metres / SPAN + 0.5) * FINE - 0.5
  for (const { geometry, morsel } of food) {
    const corners = cornersOf(geometry, morsel)
    const index = geometry.index
    const count = index?.count ?? corners.length
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = [0, 1, 2].map(n => corners[index ? index.getX(i + n) : i + n]!) as [Vector3, Vector3, Vector3]
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)
      if (Math.abs(area) < 1e-12) continue
      const range = (pick: 'x' | 'z') => [Math.max(0, Math.ceil(column(Math.min(a[pick], b[pick], c[pick])))), Math.min(FINE - 1, Math.floor(column(Math.max(a[pick], b[pick], c[pick]))))] as const
      const [[left, right], [far, near]] = [range('x'), range('z')]
      for (let row = far; row <= near; row++) for (let col = left; col <= right; col++) {
        const [x, z] = [((col + 0.5) / FINE - 0.5) * SPAN, ((row + 0.5) / FINE - 0.5) * SPAN]
        const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area
        const v = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area
        if (u < 0 || v < 0 || u + v > 1) continue
        const at = row * FINE + col
        tops[at] = Math.max(tops[at]!, a.y + (b.y - a.y) * u + (c.y - a.y) * v)
      }
    }
  }
  return (x, z) => {
    const [col, row] = [Math.round(column(x)), Math.round(column(z))]
    return col < 0 || row < 0 || col >= FINE || row >= FINE ? 0 : tops[row * FINE + col]!
  }
}
