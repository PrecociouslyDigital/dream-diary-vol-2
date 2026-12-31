import {
  BufferAttribute, BufferGeometry, CircleGeometry, Color, DoubleSide, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry, Vector3,
} from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Metres } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'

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
const shrimp = (): BufferGeometry => {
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

const chip = (): BufferGeometry => {
  const slice = new CircleGeometry(0.027, 24)
  const position = slice.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y] = [position.getX(i) * 1.2, position.getY(i) * 0.95]
    position.setXYZ(i, x, y, 11 * (x * x - y * y) + 0.0012 * Math.sin(x * 260) * Math.cos(y * 210))
  }
  slice.computeVertexNormals()
  return slice.rotateX(-Math.PI / 2)
}

type Morsel = { at: Metres; turn: number; tip: number }
const SHRIMP: readonly Morsel[] = [
  { at: [-0.022, 0.017, 0.02], turn: 0.6, tip: 0.16 }, { at: [0.03, 0.02, -0.014], turn: 3.9, tip: -0.2 },
]
const CHIPS: readonly Morsel[] = [
  { at: [-0.044, 0.01, -0.026], turn: 0.7, tip: 0.3 }, { at: [0.002, 0.013, -0.042], turn: 2.1, tip: -0.32 }, { at: [0.05, 0.011, 0.014], turn: 1.2, tip: 0.42 },
  { at: [0.014, 0.01, 0.046], turn: 2.9, tip: -0.2 }, { at: [-0.05, 0.012, 0.03], turn: 4.1, tip: 0.38 }, { at: [-0.006, 0.015, -0.006], turn: 5.2, tip: 0.12 },
  { at: [0.034, 0.018, 0.036], turn: 0.2, tip: -0.45 }, { at: [-0.026, 0.02, -0.02], turn: 1.7, tip: -0.5 },
]

/** The goop is drawn inside a cube this many metres across. */
const SPAN = 0.19
const DEPTH = 0.03
type Blob = { at: Metres; radius: number }

/** Where caramel has pooled in the pan and stuck to the food. */
const planGoop = (): Blob[] => {
  const random = dice(17)
  const pool = Array.from({ length: 34 }, (): Blob => {
    const [out, around] = [Math.sqrt(random.roll()) * 0.06, random.between(0, Math.PI * 2)]
    return { at: [Math.cos(around) * out, -0.004, Math.sin(around) * out], radius: random.between(0.011, 0.017) }
  })
  const clinging = SHRIMP.flatMap(({ at, turn }) => [0.06, 0.24, 0.4, 0.56, 0.74].filter(() => random.chance(0.85)).map((t): Blob => {
    const p = spine(t).applyAxisAngle(new Vector3(0, 1, 0), turn)
    return { at: [at[0] + p.x, at[1] + random.between(0, 0.005), at[2] + p.z], radius: girth(t) * random.between(1.05, 1.5) }
  }))
  const onChips = CHIPS.flatMap(({ at }) => Array.from({ length: 6 }, (): Blob => ({
    at: [at[0] + random.between(-0.017, 0.017), at[1] + random.between(-0.001, 0.003), at[2] + random.between(-0.015, 0.015)], radius: random.between(0.005, 0.0085),
  })))
  return [...pool, ...clinging, ...onChips]
}

type Bubble = { at: Metres; size: number; seconds: number; offset: number }
const planBubbles = (goop: readonly Blob[]): Bubble[] => {
  const random = dice(29)
  return goop.flatMap(({ at, radius }) => random.chance(0.62) ? [{
    at: [at[0] + random.between(-0.006, 0.006), at[1] + radius * 0.82, at[2] + random.between(-0.006, 0.006)] as const,
    size: random.between(0.0028, 0.0062), seconds: random.between(1.1, 3.2), offset: random.between(0, 3),
  }] : [])
}

/** A bubble swells slowly, then pops. */
const swell = ({ size, seconds, offset }: Bubble, time: number) => {
  const age = ((time + offset) % seconds) / seconds
  return age > 0.93 ? 0 : size * Math.sqrt(age)
}

const REDRAWS_PER_SECOND = 20
/** How far things slide when the pan is fully tilted, in metres. Thick caramel takes a few seconds to get there. */
const SLUMP = { goop: 0.011, food: 0.006, seconds: 1.6 }

/** `onPop` hears about each bubble as it bursts, with its size from 0 to 1. */
export const caramelMess = (onPop: (size: number) => void) => {
  const food = new Group()
  const flesh = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: DoubleSide })
  const crisp = new MeshStandardMaterial({ color: '#c98a2c', roughness: 0.6, side: DoubleSide })
  const add = (geometry: BufferGeometry, material: MeshStandardMaterial, { at, turn, tip }: Morsel) => {
    const mesh = new Mesh(geometry, material)
    mesh.position.set(...at)
    mesh.rotation.set(tip, turn, 0, 'YXZ')
    food.add(mesh)
  }
  const [oneShrimp, oneChip] = [shrimp(), chip()]
  for (const morsel of SHRIMP) add(oneShrimp, flesh, morsel)
  for (const morsel of CHIPS) add(oneChip, crisp, morsel)

  const goo = new MarchingCubes(64, new MeshPhysicalMaterial({
    color: '#b4520a', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.8,
  }), false, false, 40_000)
  goo.scale.setScalar(SPAN / 2)
  goo.position.y = SPAN / 2 - DEPTH
  goo.isolation = 80
  const drop = ({ at: [x, y, z], radius }: Blob) => {
    const [subtract, r] = [30, radius / SPAN]
    goo.addBall(x / SPAN + 0.5, (y + DEPTH) / SPAN, z / SPAN + 0.5, r * r * (goo.isolation + subtract), subtract)
  }
  const blobs = planGoop()
  const bubbles = planBubbles(blobs)
  food.add(goo)

  const morsels = food.children.filter(c => c !== goo).map(mesh => ({ mesh, rest: mesh.position.clone() }))

  let time = 0
  let drawn = -1
  let slump = 0
  return {
    food,
    /** `tilt` runs from 0 for a level pan to 1 for one tipped all the way towards +z. */
    cook(seconds: number, tilt: number) {
      for (const bubble of bubbles) if (swell(bubble, time) > 0 && swell(bubble, time + seconds) === 0) onPop((bubble.size - 0.0028) / 0.0034)
      time += seconds
      slump += (tilt - slump) * (1 - Math.exp(-seconds / SLUMP.seconds))
      for (const { mesh, rest } of morsels) mesh.position.z = rest.z + slump * SLUMP.food
      const picture = Math.floor(time * REDRAWS_PER_SECOND)
      if (picture === drawn) return
      drawn = picture
      goo.reset()
      const slide = ([x, y, z]: Metres): Metres => [x, y, z + slump * SLUMP.goop * (y < 0.005 ? 1 : 0.6)]
      for (const blob of blobs) drop({ ...blob, at: slide(blob.at) })
      for (const bubble of bubbles) {
        const radius = swell(bubble, time)
        if (radius > 0) drop({ at: slide(bubble.at), radius })
      }
      goo.update()
    },
  }
}
