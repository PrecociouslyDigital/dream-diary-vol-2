import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { material } from '../../engine/assets.ts'
import type { Metres } from '../../engine/dream.ts'
import { Painted } from '../../engine/painted.ts'
import type { Balance } from '../../engine/stage.ts'
import { LOWER, STAIRS, UPPER, type Stairwell } from './stairwell.ts'

const { wide, wall, run, rise, steps, deep, head } = STAIRS
const SIDE = wall / 2 + wide

type Film = { exposure: number; balance?: Balance }
/** The light that comes in at the bottom and the top of the stairs. */
export type StairLight = { below: Color; above: Color }
/** The light at an end of the stairs, named for what is there: DAYLIGHT is the mall, SUNSET the plaza and UNDERGROUND the station. */
export const DAYLIGHT = new Color(0.9, 1, 1.12).multiplyScalar(5)
export const SUNSET = new Color(1.2, 0.98, 0.9).multiplyScalar(4.4)
export const UNDERGROUND = new Color(1, 0.97, 0.94).multiplyScalar(3.4)
const LAMP = { at: new Vector3(0, 2.25, -deep + 0.12), colour: new Color(1, 0.93, 0.82).multiplyScalar(3.4) } as const

type Glow = { at: Vector3; facing?: Vector3; colour: Color }
const portal = (x: number, y: number, colour: Color): Glow[] => [-1, 0, 1].flatMap(i => [0.17, 0.5, 0.83].map(t => ({
  at: new Vector3(x + i * wide / 3, y + t * head, run), facing: new Vector3(0, 0, -1), colour: colour.clone().multiplyScalar(wide * head / 9 / Math.PI),
})))

/** How much light reaches a spot from both ends and the lamp. The wall between the flights blocks it. */
const lightAt = (glows: readonly Glow[], at: Vector3, out: Vector3): Color => {
  const sum = new Color(0, 0, 0)
  for (const { at: from, facing, colour } of glows) {
    const way = from.clone().sub(at)
    const away = way.length()
    way.divideScalar(away)
    if (at.x * from.x < 0) {
      const crossing = at.z + (from.z - at.z) * (at.x / (at.x - from.x))
      if (crossing > 0) continue
    }
    const lit = Math.max(0, way.dot(out) * 0.85 + 0.15) * (facing ? Math.max(0, -way.dot(facing)) : 1)
    sum.add(colour.clone().multiplyScalar(lit / (away ** 2 + 0.6)))
  }
  return sum
}

/** Concrete with its light painted on, so that it looks the same in both scenes that share it. `film` is what the scene multiplies its colours by. Set `isOpen` if the upper flight comes out through a hole in a floor. */
export const buildStairwell = async ({ at, turn }: Stairwell, { below, above }: StairLight, film: Film, isOpen = false): Promise<Group> => {
  const rough = await material('concrete')
  const concrete = new MeshBasicMaterial({ map: rough.map, vertexColors: true, side: DoubleSide })
  const plain = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
  const undo = new Color(...(film.balance ?? [1, 1, 1]).map(n => 1 / n / film.exposure) as [number, number, number])
  const glows: Glow[] = [...portal(LOWER, -rise, below), ...portal(UPPER, rise, above), { at: LAMP.at, colour: LAMP.colour }]
  // Stands in for bounced light.
  const murk = (z: number, x: number) => LAMP.colour.clone().multiplyScalar(0.035).add((x > 0 ? below : above).clone().multiplyScalar(0.07 * Math.max(0.15, z / run)))
  const painted = new Painted((at, out) => lightAt(glows, at, out).add(murk(at.z, at.x)).multiply(undo))
  type Corner = readonly [number, number, number]
  const sheet = (surface: MeshBasicMaterial, tint: Color, a: Corner, b: Corner, c: Corner, d: Corner, facing: Corner, every = 0.45) => painted.sheet(surface, tint, [a, b, c, d], facing, every)
  const [grey, steel] = [new Color('#b3c3d6'), new Color('#3c4044')]
  // Where the sloping ceiling would reach the floor above.
  const mouth = isOpen ? (rise - head) / rise * run : run
  const wallAlong = (x: number, facing: 1 | -1, sink: number) => {
    const level = (z: number) => sink * z / run * rise
    const roofed = sink > 0 ? mouth : run
    sheet(concrete, grey, [x, level(0) - 0.3, 0], [x, level(roofed) - 0.3, roofed], [x, level(roofed) + head, roofed], [x, level(0) + head, 0], [facing, 0, 0])
    if (roofed < run) sheet(concrete, grey, [x, level(roofed) - 0.3, roofed], [x, level(run) - 0.3, run], [x, rise, run], [x, rise, roofed], [facing, 0, 0])
  }
  wallAlong(SIDE, -1, -1)
  wallAlong(wall / 2, 1, -1)
  wallAlong(-wall / 2, -1, 1)
  wallAlong(-SIDE, 1, 1)
  sheet(concrete, grey, [-SIDE, 0, -deep], [SIDE, 0, -deep], [SIDE, head, -deep], [-SIDE, head, -deep], [0, 0, 1])
  sheet(concrete, grey, [-wall / 2, 0, 0], [wall / 2, 0, 0], [wall / 2, head, 0], [-wall / 2, head, 0], [0, 0, -1])
  for (const x of [-SIDE, SIDE]) sheet(concrete, grey, [x, 0, -deep], [x, 0, 0], [x, head, 0], [x, head, -deep], [-x, 0, 0])
  sheet(concrete, grey, [-SIDE, 0, -deep], [SIDE, 0, -deep], [SIDE, 0, 0], [-SIDE, 0, 0], [0, 1, 0])
  sheet(concrete, grey, [-SIDE, head, -deep], [SIDE, head, -deep], [SIDE, head, 0], [-SIDE, head, 0], [0, -1, 0])
  for (const [x, sink] of [[LOWER, -1], [UPPER, 1]] as const) {
    const [l, r] = [x - wide / 2, x + wide / 2]
    const roofed = sink > 0 ? mouth : run
    const top = head + sink * roofed / run * rise
    sheet(concrete, grey, [l, head, 0], [r, head, 0], [r, top, roofed], [l, top, roofed], [0, -1, 0])
    for (let i = 0; i < steps; i++) {
      const [z0, z1] = [i / steps * run, (i + 1) / steps * run]
      const [y, before] = sink > 0 ? [(i + 1) / steps * rise, i / steps * rise] : [-(i + 1) / steps * rise, -i / steps * rise]
      sheet(concrete, grey, [l, y, z0], [r, y, z0], [r, y, z1], [l, y, z1], [0, 1, 0], 1)
      const lip = sink > 0 ? z0 : z1
      sheet(plain, new Color('#9a9c9a'), [l, y + 0.002, lip], [r, y + 0.002, lip], [r, y + 0.002, lip + sink * 0.05], [l, y + 0.002, lip + sink * 0.05], [0, 1, 0], 1)
      sheet(concrete, grey, [l, before, z0], [r, before, z0], [r, y, z0], [l, y, z0], [0, 0, sink > 0 ? -1 : 1], 1)
    }
    for (const side of [l + 0.09, r - 0.09]) for (const [dy, dx, facing] of [[0.03, 0, [0, 1, 0]], [-0.03, 0, [0, -1, 0]], [0, 0.03, [1, 0, 0]], [0, -0.03, [-1, 0, 0]]] as const) {
      const [half, up] = dx === 0 ? [0.03, 0] : [0, 0.03]
      const at = (z: number, s: 1 | -1): Corner => [side + dx + half * s, 0.92 + dy + up * s + sink * z / run * rise, z]
      sheet(plain, steel, at(0, -1), at(0, 1), at(run, 1), at(run, -1), facing, 1.5)
    }
  }

  const group = painted.build()
  group.add(buildLamp(undo))
  group.position.set(...at as Metres)
  group.rotation.y = turn * Math.PI / 180
  return group
}

const buildLamp = (undo: Color): Group => {
  const lamp = new Group()
  const box = (size: Metres, at: Metres, colour: Color) => {
    const [w, h, d] = size.map(n => n / 2) as [number, number, number]
    const shape = new BufferGeometry()
    const faces = [[[-w, -h, d], [w, -h, d], [w, h, d], [-w, h, d]], [[-w, -h, -d], [-w, -h, d], [-w, h, d], [-w, h, -d]], [[w, -h, d], [w, -h, -d], [w, h, -d], [w, h, d]], [[-w, h, d], [w, h, d], [w, h, -d], [-w, h, -d]], [[-w, -h, -d], [w, -h, -d], [w, -h, d], [-w, -h, d]]] as const
    shape.setAttribute('position', new Float32BufferAttribute(faces.flatMap(face => [0, 1, 2, 0, 2, 3].flatMap(i => face[i]!)), 3))
    shape.computeVertexNormals()
    const mesh = new Mesh(shape, new MeshBasicMaterial({ color: colour.clone().multiply(undo) }))
    mesh.position.set(...at)
    lamp.add(mesh)
  }
  box([0.62, 0.16, 0.08], [0, LAMP.at.y, -deep + 0.1], new Color(3, 2.5, 1.8))
  for (const x of [-0.33, -0.11, 0.11, 0.33]) box([0.02, 0.2, 0.13], [x, LAMP.at.y, -deep + 0.1], new Color('#17181a'))
  box([0.72, 0.05, 0.14], [0, LAMP.at.y + 0.11, -deep + 0.09], new Color('#1d1f22'))
  box([0.72, 0.03, 0.14], [0, LAMP.at.y - 0.1, -deep + 0.09], new Color('#1d1f22'))
  return lamp
}
