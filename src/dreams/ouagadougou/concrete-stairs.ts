import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three'
import { material } from '../../engine/assets.ts'
import type { Metres } from '../../engine/dream.ts'
import { wrapped } from '../../engine/light.ts'
import { Painted, type Curve } from '../../engine/painted.ts'
import type { Balance } from '../../engine/stage.ts'
import { glimpseMaterial, type Glimpse } from './glimpse.ts'
import { LOWER, OPENS_AT, STAIRS, UPPER, VAULT, type Stairwell } from './stairwell.ts'

const { wide, wall, run, rise, steps, head } = STAIRS
const SIDE = wall / 2 + wide

type Film = { exposure: number; balance?: Balance }
/** The light that comes in at the bottom and the top of the stairs. */
export type StairLight = { below: Color; above: Color }
/** The light at an end of the stairs, named for what is there: DAYLIGHT is the mall, SUNSET the plaza and UNDERGROUND the station. */
export const DAYLIGHT = new Color(0.9, 1, 1.12).multiplyScalar(5)
export const SUNSET = new Color(1.2, 0.98, 0.9).multiplyScalar(4.4)
export const UNDERGROUND = new Color(1, 0.97, 0.94).multiplyScalar(3.4)
const LAMP = { at: new Vector3(0, 2.2, -SIDE + 0.32), colour: new Color(1, 0.96, 0.9).multiplyScalar(5.5) } as const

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

/** Concrete with its light painted on, so that it looks the same in both scenes that share it. `film` is what the scene multiplies its colours by. Set `isOpen` if the upper flight comes out through a hole in a floor. `beyond` is what closes off the end that leads into the other scene: a glow above, or a glimpse of the room below. */
export const buildStairwell = async ({ at, turn }: Stairwell, { below, above }: StairLight, film: Film, beyond: 'above' | Glimpse, isOpen = false): Promise<Group> => {
  const rough = await material('concrete')
  const concrete = wrapped(new MeshBasicMaterial({ map: rough.map, vertexColors: true, side: DoubleSide }))
  const plain = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
  const undo = new Color(...(film.balance ?? [1, 1, 1]).map(n => 1 / n / film.exposure) as [number, number, number])
  const glows: Glow[] = [...portal(LOWER, -rise, below), ...portal(UPPER, rise, above), { at: LAMP.at, colour: LAMP.colour }]
  // Stands in for bounced light.
  const murk = (z: number, x: number) => LAMP.colour.clone().multiplyScalar(0.045).add((x > 0 ? below : above).clone().multiplyScalar(0.07 * Math.max(0.15, z / run)))
  const painted = new Painted((at, out) => lightAt(glows, at, out).add(murk(at.z, at.x)).multiply(undo))
  type Corner = readonly [number, number, number]
  const sheet = (surface: MeshBasicMaterial, tint: Color, a: Corner, b: Corner, c: Corner, d: Corner, facing: Corner, every = 0.45) => painted.sheet(surface, tint, [a, b, c, d], facing, every)
  const [grey, steel] = [new Color('#b4c8e6'), new Color('#3c4044')]
  const springing = VAULT[0]![1]
  const roofedTo = (sink: 1 | -1) => sink > 0 && isOpen ? OPENS_AT : run
  const wallAlong = (x: number, facing: 1 | -1, sink: 1 | -1) => {
    const level = (z: number) => sink * z / run * rise
    const roofed = roofedTo(sink)
    sheet(concrete, grey, [x, level(0) - 0.3, 0], [x, level(roofed) - 0.3, roofed], [x, level(roofed) + springing, roofed], [x, level(0) + springing, 0], [facing, 0, 0])
    if (roofed < run) sheet(concrete, grey, [x, level(roofed) - 0.3, roofed], [x, level(run) - 0.3, run], [x, rise, run], [x, rise, roofed], [facing, 0, 0])
  }
  wallAlong(SIDE, -1, -1)
  wallAlong(wall / 2, 1, -1)
  wallAlong(-wall / 2, -1, 1)
  wallAlong(-SIDE, 1, 1)
  // The landing. The same outline as the flights, swept around half a circle.
  const outline = [[-wide / 2, 0], ...VAULT, [wide / 2, 0]] as const
  const TURNS = 44
  const swept = ([across, up]: readonly [number, number], i: number): Corner => {
    const [angle, out] = [Math.PI * i / TURNS, LOWER + across]
    return [Math.cos(angle) * out, up, -Math.sin(angle) * out]
  }
  /** Which way the wall faces at a corner of the outline. */
  const inwards = ([across, up]: readonly [number, number]) => { const rise = Math.max(0, up - springing); const long = Math.hypot(across, rise); return [-across / long, -rise / long] as const }
  for (const [i, from] of outline.slice(0, -1).entries()) {
    const to = outline[i + 1]!
    for (let turn = 0; turn < TURNS; turn++) {
      const [a, b, c, d] = [swept(from, turn), swept(from, turn + 1), swept(to, turn + 1), swept(to, turn)]
      const bent = (spot: readonly [number, number], turn: number): Corner => {
        const [[across, up], angle] = [inwards(spot), Math.PI * turn / TURNS]
        return [Math.cos(angle) * across, up, -Math.sin(angle) * across]
      }
      const middle = swept([0, 1.2], turn + 0.5)
      painted.sheet(concrete, grey, [a, b, c, d], [middle[0] - (a[0] + c[0]) / 2, 1.2 - (a[1] + c[1]) / 2, middle[2] - (a[2] + c[2]) / 2], 0.45, [bent(from, turn), bent(from, turn + 1), bent(to, turn + 1), bent(to, turn)])
    }
  }
  for (let turn = 0; turn < TURNS; turn++) {
    const corners = [swept([-wide / 2, 0], turn), swept([wide / 2, 0], turn), swept([wide / 2, 0], turn + 1), swept([-wide / 2, 0], turn + 1)] as const
    sheet(concrete, grey, ...corners, [0, 1, 0])
  }
  for (const [x, sink] of [[LOWER, -1], [UPPER, 1]] as const) {
    const [l, r] = [x - wide / 2, x + wide / 2]
    for (const [i, [across, up]] of VAULT.slice(0, -1).entries()) {
      const [nextAcross, nextUp] = VAULT[i + 1]!
      const end = roofedTo(sink)
      const at = (across: number, up: number, z: number): Corner => [x + across, up + sink * z / run * rise, z]
      painted.sheet(concrete, grey, [at(across, up, 0), at(across, up, end), at(nextAcross, nextUp, end), at(nextAcross, nextUp, 0)], [-across - nextAcross, -1, 0], 0.45, [[across, up], [across, up], [nextAcross, nextUp], [nextAcross, nextUp]].map(spot => [...inwards(spot as [number, number]), 0]) as unknown as Curve)
      // Closes off the space between the round ceiling and the square hole in the floor.
      if (end < run) sheet(concrete, grey, at(across, up, end), at(nextAcross, nextUp, end), [x + nextAcross, rise, end], [x + across, rise, end], [0, 0, 1])
    }
    for (let i = 0; i < steps; i++) {
      const [z0, z1] = [i / steps * run, (i + 1) / steps * run]
      const [y, before] = sink > 0 ? [(i + 1) / steps * rise, i / steps * rise] : [-(i + 1) / steps * rise, -i / steps * rise]
      const lip = sink > 0 ? z0 : z1
      const [pale, rest] = [lip + sink * 0.05, sink > 0 ? z1 : z0]
      sheet(plain, new Color('#9a9c9a'), [l, y, lip], [r, y, lip], [r, y, pale], [l, y, pale], [0, 1, 0], 1)
      sheet(concrete, grey, [l, y, pale], [r, y, pale], [r, y, rest], [l, y, rest], [0, 1, 0], 1)
      sheet(concrete, grey, [l, before, z0], [r, before, z0], [r, y, z0], [l, y, z0], [0, 0, sink > 0 ? -1 : 1], 1)
    }
    for (const side of [l + 0.09, r - 0.09]) for (const [dy, dx, facing] of [[0.03, 0, [0, 1, 0]], [-0.03, 0, [0, -1, 0]], [0, 0.03, [1, 0, 0]], [0, -0.03, [-1, 0, 0]]] as const) {
      const [half, up] = dx === 0 ? [0.03, 0] : [0, 0.03]
      const at = (z: number, s: 1 | -1): Corner => [side + dx + half * s, 0.92 + dy + up * s + sink * z / run * rise, z]
      sheet(plain, steel, at(0, -1), at(0, 1), at(run, 1), at(run, -1), facing, 1.5)
    }
  }

  const closed = new PlaneGeometry(wide + 0.1, head + 0.1).rotateY(Math.PI)
  const cap = beyond === 'above'
    ? new Mesh(closed.translate(UPPER, rise + head / 2, run - 0.01), new MeshBasicMaterial({ color: above.clone().multiplyScalar(0.3).multiply(undo) }))
    : new Mesh(closed.translate(LOWER, -rise + head / 2, run - 0.01), glimpseMaterial(beyond, below.clone().multiplyScalar(0.3), undo))
  const group = painted.build()
  group.add(cap)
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
  box([0.62, 0.16, 0.08], [0, LAMP.at.y, LAMP.at.z - 0.02], new Color(3, 2.5, 1.8))
  for (const x of [-0.33, -0.11, 0.11, 0.33]) box([0.02, 0.2, 0.13], [x, LAMP.at.y, LAMP.at.z - 0.02], new Color('#17181a'))
  box([0.72, 0.05, 0.14], [0, LAMP.at.y + 0.11, LAMP.at.z - 0.03], new Color('#1d1f22'))
  box([0.72, 0.03, 0.14], [0, LAMP.at.y - 0.1, LAMP.at.z - 0.03], new Color('#1d1f22'))
  return lamp
}
