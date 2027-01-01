import { BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, MathUtils, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry, type CatmullRomCurve3, type Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { dice } from '../../engine/kit.ts'
import type { Quads } from '../../engine/quads.ts'
import { ARCH, EXPRESSWAY, FREEWAY, fromPlayer, fromRiver, ground } from './valley.ts'

/** A road in the air. `halfWide` is half its width, and `span` is how far apart its piers are. `scale` makes its traffic, rails and road markings bigger than life, so that they show from far away. */
type Road = { course: CatmullRomCurve3; length: number; halfWide: number; span: number; thick: number; scale: number; step: number }
const road = (course: CatmullRomCurve3, halfWide: number, span: number, thick: number, scale: number): Road => {
  course.arcLengthDivisions = 3000
  return { course, length: course.getLength(), halfWide, span, thick, scale, step: 7 * scale }
}
const freeway = road(FREEWAY, ARCH.thick / 2 + 3, 84, 22, 6)
const expressway = road(EXPRESSWAY, 11, 34, 3.2, 1)
const roads = [freeway, expressway] as const

const UP = new Vector3(0, 1, 0)
const frameAt = ({ course, length }: Road, along: number) => {
  const t = MathUtils.clamp(along / length, 0, 1)
  const ahead = course.getTangentAt(t)
  return { at: course.getPointAt(t), ahead, right: ahead.clone().cross(UP).normalize() }
}

/** Concrete road decks and their piers. */
export const buildRoads = (quads: Quads, { concrete, plain }: { concrete: Material; plain: Material }) => {
  const [side, asphalt, paint] = [new Color('#b7b4ad'), new Color('#4b4a4a'), new Color('#d8d4c6')]
  for (const way of roads) {
    const { length, halfWide, span, thick, scale, step: STEP } = way
    const spot = (along: number, across: number, up: number) => {
      const { at, right } = frameAt(way, along)
      return [at.x + right.x * across, at.y + up, at.z + right.z * across] as const
    }
    const { quad } = quads.at({ at: [0, 0, 0] })
    /** How far down the deck reaches. It is deepest over each pier. The freeway has no piers, so its depth is even. */
    const depth = (along: number) => way === freeway ? thick : thick * (0.5 + 0.9 * Math.abs(Math.cos(along / span * Math.PI)) ** 3)
    for (let along = 0; along < length - STEP; along += STEP) {
      const [from, to] = [along, along + STEP]
      const { at } = frameAt(way, along)
      const over = quads.at({ at: [at.x, at.y, at.z] })
      const near = (corner: readonly [number, number, number]) => [corner[0] - at.x, corner[1] - at.y, corner[2] - at.z] as const
      const strip = (material: Material, colour: Color, ...corners: Parameters<typeof quad> extends [unknown, unknown, ...infer Rest] ? Rest : never) =>
        over.quad(material, colour, ...corners.map(near) as unknown as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]])
      strip(plain, asphalt, spot(from, -halfWide, 0), spot(from, halfWide, 0), spot(to, halfWide, 0), spot(to, -halfWide, 0))
      for (const end of [-1, 1]) {
        const [a, b] = end > 0 ? [from, to] : [to, from]
        const x = end * halfWide
        strip(concrete, side, spot(a, x, -depth(a)), spot(b, x, -depth(b)), spot(b, x, 0.55 * scale), spot(a, x, 0.55 * scale))
        strip(concrete, side, spot(b, x - end * 0.3 * scale, 0), spot(a, x - end * 0.3 * scale, 0), spot(a, x - end * 0.3 * scale, 0.55 * scale), spot(b, x - end * 0.3 * scale, 0.55 * scale))
        strip(concrete, side, spot(a, x, 0.55 * scale), spot(b, x, 0.55 * scale), spot(b, x - end * 0.3 * scale, 0.55 * scale), spot(a, x - end * 0.3 * scale, 0.55 * scale))
        // A thin rail on top keeps the traffic in view.
        strip(plain, paint, spot(a, x, scale), spot(b, x, scale), spot(b, x, 1.12 * scale), spot(a, x, 1.12 * scale))
      }
      strip(concrete, side, spot(to, -halfWide, -depth(to)), spot(to, halfWide, -depth(to)), spot(from, halfWide, -depth(from)), spot(from, -halfWide, -depth(from)))
      strip(concrete, side, spot(from, -0.4 * scale, 0.9 * scale), spot(from, 0.4 * scale, 0.9 * scale), spot(to, 0.4 * scale, 0.9 * scale), spot(to, -0.4 * scale, 0.9 * scale))
      for (const end of [-1, 1]) {
        const [a, b] = end > 0 ? [from, to] : [to, from]
        strip(concrete, side, spot(a, end * 0.4 * scale, 0), spot(b, end * 0.4 * scale, 0), spot(b, end * 0.4 * scale, 0.9 * scale), spot(a, end * 0.4 * scale, 0.9 * scale))
        if (along % (STEP * 2) === 0) for (const lane of [3.6, 7.1]) strip(plain, paint, spot(from, end * lane * scale - 0.09 * scale, 0.05 * scale), spot(from, end * lane * scale + 0.09 * scale, 0.05 * scale), spot(from + 3.5 * scale, end * lane * scale + 0.09 * scale, 0.05 * scale), spot(from + 3.5 * scale, end * lane * scale - 0.09 * scale, 0.05 * scale))
      }
    }
    if (way === freeway) continue
    for (let along = 0; along < length; along += span) {
      const { at, ahead } = frameAt(way, along)
      if (fromRiver(at.x, at.z).inland < 4) continue
      const foot = ground(at.x, at.z) - 4
      const [tall, turn] = [at.y - thick * 1.35 - foot, MathUtils.radToDeg(Math.atan2(ahead.x, ahead.z))]
      const { box } = quads.at({ at: [at.x, foot, at.z], turn: [0, turn, 0] })
      for (const x of [-4.4, 4.4]) box(concrete, side, [x, 0, 0], [2.2, tall, 2.2])
      box(concrete, side, [0, tall - 1.8, 0], [halfWide * 1.5, 1.9, 2.8])
    }
  }
}

/** Lamps with two globes, down both sides of both roads. */
export const buildLamps = (): Group => {
  const [pole, globe] = [new MeshStandardMaterial({ color: '#8b9094', roughness: 0.5, metalness: 0.5 }), new MeshStandardMaterial({ color: '#fff6e2', emissive: '#ffe2b0', emissiveIntensity: 1.1, roughness: 0.4 })]
  const stem = mergeGeometries([new CylinderGeometry(0.11, 0.17, 9.6, 6).translate(0, 4.8, 0), new BoxGeometry(2.2, 0.12, 0.12).translate(0, 9.6, 0)])
  const globes = mergeGeometries([-1.1, 1.1].map(x => new SphereGeometry(0.5, 10, 7).translate(x, 9.1, 0)))
  const spots = roads.flatMap(way => {
    const places: Matrix4[] = []
    const gap = way === freeway ? 210 : 30
    for (let along = gap / 2; along < way.length; along += gap) for (const side of [-1, 1]) {
      const { at, ahead, right } = frameAt(way, along)
      if (way === expressway && fromPlayer(at.x, at.z) > 2200) continue
      places.push(new Matrix4().compose(at.addScaledVector(right, side * (way.halfWide - 0.7 * way.scale)), new Quaternion().setFromAxisAngle(UP, Math.atan2(ahead.x, ahead.z)), new Vector3(1, 1, 1).multiplyScalar(way === freeway ? 10 : 1)))
    }
    return places
  })
  const lamps = new Group()
  for (const [geometry, material] of [[stem, pole], [globes, globe]] as const) {
    const copies = new InstancedMesh(geometry, material, spots.length)
    spots.forEach((spot, i) => copies.setMatrixAt(i, spot))
    copies.castShadow = true
    copies.computeBoundingSphere()
    lamps.add(copies)
  }
  return lamps
}

const dyed = (geometry: BufferGeometry, colour: string) => {
  const { r, g, b } = new Color(colour)
  geometry.setAttribute('color', new Float32BufferAttribute(Array.from({ length: geometry.getAttribute('position').count }, () => [r, g, b]).flat(), 3))
  return geometry
}
const part = (wide: number, tall: number, long: number, y: number, z: number, colour: string) => dyed(new BoxGeometry(wide, tall, long).translate(0, y + tall / 2, z), colour)
/** Simple shapes, because nobody gets close. They face +z. White parts take the colour of the vehicle. */
const SHAPES = {
  car: { body: [part(1.8, 0.65, 4.3, 0.3, 0, '#ffffff'), part(1.6, 0.55, 2.2, 0.95, -0.25, '#2a3138'), part(1.5, 0.06, 1.8, 1.5, -0.3, '#ffffff')], nose: 2.17, tail: -2.17, lamp: 0.62, half: 0.62 },
  truck: { body: [part(2.4, 2.5, 2.2, 0.5, 4.6, '#e6e2d8'), part(2.3, 0.9, 0.1, 1.9, 5.72, '#2a3138'), part(2.5, 2.9, 8.4, 1.1, -0.9, '#ffffff'), part(2.2, 0.6, 9, 0.4, -0.8, '#2a2a2a')], nose: 5.75, tail: -5.15, lamp: 0.8, half: 0.9 },
  bus: { body: [part(2.5, 2.7, 11.4, 0.4, 0, '#ffffff'), part(2.54, 0.9, 10.6, 1.7, 0, '#2a3138')], nose: 5.75, tail: -5.75, lamp: 0.8, half: 0.9 },
} as const
type Vehicle = keyof typeof SHAPES
const PAINTS = { car: ['#d9d6cf', '#c9c9c9', '#8b1f1a', '#26282c', '#3d566e', '#e0b23c', '#f0ede6', '#5b6b52'], truck: ['#b5482e', '#3a6b8f', '#c98a2e', '#d8d4ca', '#4f7a5a', '#9b9b98'], bus: ['#d9a92e', '#3f7f5f', '#c23b2e', '#e9e4d6'] } as const

type Driver = { way: Road; along: number; across: number; speed: number }
export type Traffic = { vehicles: Group; drive(seconds: number): void }

/** Cars, lorries and buses on both roads. */
export const startTraffic = (): Traffic => {
  const random = dice(88)
  const drivers: Record<Vehicle, Driver[]> = { car: [], truck: [], bus: [] }
  for (const way of roads) for (const side of [-1, 1]) for (const [lane, speed] of (way === freeway ? [[30, 75], [64, 62], [way.halfWide - 17, 50]] : [[2.1, 24], [5.4, 20], [8.7, 17]]) as [number, number][]) {
    for (let along = random.between(0, 40); along < way.length; along += random.between(26, 96) * way.scale) {
      // Lorries and buses keep to the outside, where they can be seen from below.
      const isOutside = lane > 8 && random.chance(0.55)
      drivers[isOutside ? random.pick(['truck', 'truck', 'bus']) : 'car'].push({ way, along, across: side * lane, speed: side * speed })
    }
  }
  const lights = new MeshBasicMaterial({ vertexColors: true })
  const vehicles = new Group()
  const fleets = (Object.keys(SHAPES) as Vehicle[]).map(kind => {
    const { body, nose, tail, lamp, half } = SHAPES[kind]
    const mine = drivers[kind]
    const bodies = new InstancedMesh(mergeGeometries([...body]), new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 }), mine.length)
    mine.forEach((_, i) => bodies.setColorAt(i, new Color(random.pick(PAINTS[kind]))))
    const lamps = mergeGeometries([-half, half].flatMap(x => [dyed(new BoxGeometry(0.32, 0.2, 0.08).translate(x, lamp, nose), '#fff1cf'), dyed(new BoxGeometry(0.3, 0.2, 0.08).translate(x, lamp, tail), '#ff2a14')]))
    const colours = lamps.getAttribute('color')
    for (let i = 0; i < colours.count; i++) colours.setXYZ(i, colours.getX(i) * 4, colours.getY(i) * 4, colours.getZ(i) * 4)
    const glows = new InstancedMesh(lamps, lights, mine.length)
    glows.instanceMatrix = bodies.instanceMatrix
    bodies.frustumCulled = glows.frustumCulled = false
    vehicles.add(bodies, glows)
    return { mine, bodies }
  })
  const [turn, size, spot] = [new Quaternion(), new Vector3(1, 1, 1), new Matrix4()]
  const forward = new Vector3(0, 0, 1)
  // Sampled once, because asking the curve for every vehicle in every frame would be slow.
  const maps = new Map(roads.map(way => [way, Array.from({ length: Math.ceil(way.length / way.step) + 1 }, (_, i) => frameAt(way, i * way.step))]))
  return {
    vehicles,
    drive(seconds) {
      for (const { mine, bodies } of fleets) {
        mine.forEach((driver, i) => {
          const { way, across, speed } = driver
          driver.along = (driver.along + speed * seconds + way.length) % way.length
          const map = maps.get(way)!
          const step = Math.min(driver.along / way.step, map.length - 2)
          const [a, b] = [map[Math.floor(step)]!, map[Math.floor(step) + 1]!]
          const at = a.at.clone().lerp(b.at, step % 1).addScaledVector(a.right, across)
          turn.setFromUnitVectors(forward, speed > 0 ? a.ahead : a.ahead.clone().negate())
          bodies.setMatrixAt(i, spot.compose(at, turn, size.setScalar(way.scale)))
        })
        bodies.instanceMatrix.needsUpdate = true
      }
    },
  }
}
