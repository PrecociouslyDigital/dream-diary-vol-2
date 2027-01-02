import { CapsuleGeometry, CircleGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3, type BufferGeometry, type Object3D } from 'three'
import { material, model } from '../../engine/assets.ts'
import { Batch, block, cable, dice, within, type Placement } from '../../engine/kit.ts'
import { patchOne } from '../../engine/light.ts'
import { DOOR, HEIGHT, PLY, rightOf, stretches, WALL, wallsOf, type Doorway, type Room, type WallPlan } from './plan.ts'

/** A 2x4, and the 2x6 joists that hold up the ceiling. */
const STUD = { thick: 0.038, deep: 0.089 }
const JOIST = 0.14
const ROOF = HEIGHT + JOIST
const SHEET = 1.22
/** Metres between studs. */
const SPACING = 0.61
/** The gap between two sheets. */
const SEAM = 0.005

export type Lumber = { plywood: MeshStandardMaterial; lumber: MeshStandardMaterial; lamp: Object3D; flex: MeshStandardMaterial; steel: MeshStandardMaterial }

/** Deepens the grain in a wood's texture. Planed veneer is smoother than anything on a building site. */
const roughen = (wood: MeshStandardMaterial, usual: Color, by: number) => patchOne(wood, `roughened ${by}`, shader => {
  const middle = usual.toArray().map(n => n.toFixed(3)).join()
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
	diffuseColor.rgb = vec3( ${middle} ) * pow( diffuseColor.rgb / vec3( ${middle} ), vec3( ${by.toFixed(1)} ) );`)
})

/** Loads what every room is built from. */
export const loadLumber = async (): Promise<Lumber> => {
  const [plywood, lumber, lamp, flex] = await Promise.all([
    material('plywood', { vertexColors: true }), material('lumber', { vertexColors: true }), model('cagedBulb'),
    material('lumber', { color: '#15130f', map: null, normalMap: null }),
  ])
  roughen(plywood, new Color('#e3ae78'), 2.6)
  roughen(lumber, new Color('#dfbd90'), 2.4)
  const steel = new MeshStandardMaterial({ color: '#4a463f', roughness: 0.6, metalness: 0.5 })
  const [bulb, holder] = [lamp.getObjectByName('Circle014')!, lamp.getObjectByName('Circle002')!]
  bulb.position.y -= 0.135
  const glass = new Mesh(new CapsuleGeometry(0.048, 0.11, 6, 20), new MeshBasicMaterial({ color: new Color(9, 7.6, 5.6) }))
  glass.position.set(0, 0.185, -0.023)
  const hung = new Group()
  hung.add(bulb, glass, holder)
  // The model is a wall light. Turned over, it hangs from the ceiling.
  hung.rotation.x = Math.PI
  hung.scale.setScalar(0.72)
  const whole = new Group()
  whole.add(hung)
  return { plywood, lumber, lamp: whole, flex, steel }
}

type Dice = ReturnType<typeof dice>
/** A board or sheet with its own patch of grain, which runs along its length or up its height. */
const board = (size: readonly [number, number, number], grain: 'along' | 'up', shade: Color, random: Dice): BufferGeometry => {
  const shape = block(...size)
  const [uv, count] = [shape.getAttribute('uv'), shape.getAttribute('position').count]
  const [u, v] = [random.between(0, 9), random.between(0, 9)]
  for (let i = 0; i < count; i++) {
    const [x, y] = grain === 'up' ? [uv.getY(i), uv.getX(i)] : [uv.getX(i), uv.getY(i)]
    uv.setXY(i, x + u, y + v)
  }
  return shape.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => shade.toArray()).flat(), 3))
}
const PLYWOODS = ['#ebecd0', '#dfdebd', '#f5f2d6', '#d4d2ae', '#e8e2c0'] as const
const LUMBERS = ['#f2ead0', '#e6dcbd', '#fbf3da'] as const
const shade = (random: Dice, among: readonly [string, ...string[]]) => new Color(random.pick(among)).multiplyScalar(random.between(0.86, 1))

/** A wall's own space. x runs along it, y up it, and z out of its face into the room. */
const placeWall = ({ from, right }: WallPlan): Placement => ({ at: [from.x, 0, from.z], turn: [0, Math.atan2(-right.z, right.x) * 180 / Math.PI, 0] })

/** Adds one board. `along`, `up` and `deep` are each a start and an end, with `deep` going back from the face of the wall. */
type Put = (stock: 'plywood' | 'lumber', along: readonly [number, number], up: readonly [number, number], deep: readonly [number, number]) => void

/** Sheets of plywood that start `deep` metres behind the face of the wall. */
const hangSheets = (put: Put, wall: WallPlan, deep: number, overlap: number) => {
  const { length, gaps } = wall
  for (const { from, to } of stretches(wall)) {
    const seams = [from, ...Array.from({ length: Math.ceil(length / SHEET) }, (_, i) => i * SHEET).filter(at => at > from + 0.02 && at < to - 0.02), to]
    seams.slice(1).forEach((end, i) => {
      const start = seams[i]!
      put('plywood', [start === 0 ? -overlap : start, end === length ? end + overlap : end - SEAM], [0.004, ROOF], [deep, deep + PLY])
      // The stud behind each seam.
      if (deep === 0 && end < to) put('lumber', [end - STUD.thick / 2, end + STUD.thick / 2], [0, ROOF], [PLY, PLY + 0.01])
    })
  }
  for (const gap of gaps) put('plywood', [gap, gap + DOOR.width], [DOOR.height, ROOF], [deep, deep + PLY])
}

/** A wall with no plywood on this side, which leaves its studs showing. */
const standStuds = (put: Put, wall: WallPlan) => {
  hangSheets(put, wall, STUD.deep, PLY)
  const [low, high] = [STUD.thick, HEIGHT - STUD.thick * 2]
  const face = [0, STUD.deep] as const
  for (const { from, to } of stretches(wall)) {
    put('lumber', [from, to], [0, low], face)
    const studs = [from, ...Array.from({ length: Math.ceil(wall.length / SPACING) }, (_, i) => i * SPACING - STUD.thick / 2).filter(at => at > from + 0.12 && at < to - 0.16), to - STUD.thick]
    for (const at of studs) put('lumber', [at, at + STUD.thick], [low, high], face)
  }
  put('lumber', [0, wall.length], [high, high + STUD.thick - 0.001], face)
  put('lumber', [0, wall.length], [high + STUD.thick, HEIGHT], face)
  put('lumber', [0, wall.length], [HEIGHT, ROOF], [STUD.thick, STUD.deep])
  for (const gap of wall.gaps) {
    put('lumber', [gap, gap + DOOR.width], [DOOR.height, DOOR.height + 0.14], face)
    put('lumber', [gap + DOOR.width / 2 - STUD.thick / 2, gap + DOOR.width / 2 + STUD.thick / 2], [DOOR.height + 0.14, high], face)
  }
}

/** Mills cut the knots out of plywood, and glue in an oval of other wood. */
const PATCH = new CircleGeometry(1, 20)
const patchKnots = (batch: Batch, { plywood }: Lumber, wall: WallPlan, outer: Placement, random: Dice) => {
  for (const { from, to } of stretches(wall)) for (let i = 0; i < (to - from) * 1.6; i++) {
    const [wide, tall] = [random.between(0.022, 0.034), random.between(0.05, 0.085)]
    const [along, up] = [random.between(from + 0.05, Math.max(from + 0.05, to - 0.05)), random.between(0.1, HEIGHT - 0.1)]
    const oval = PATCH.clone().scale(wide, tall, 1)
    const [uv, place] = [oval.getAttribute('uv'), oval.getAttribute('position')]
    const [u, v] = [random.between(0, 9), random.between(0, 9)]
    for (let n = 0; n < uv.count; n++) uv.setXY(n, place.getY(n) + u, place.getX(n) + v)
    const tone = shade(random, PLYWOODS).multiplyScalar(random.between(0.74, 1.02))
    oval.setAttribute('color', new Float32BufferAttribute(Array.from({ length: uv.count }, () => tone.toArray()).flat(), 3))
    batch.add(plywood, oval, within(outer, { at: [along, up, 0.0004] }))
  }
}

const SCREW = new CircleGeometry(0.0045, 8)
/** Where a wall's plywood is screwed to the studs behind it. */
const screwsIn = (wall: WallPlan): [along: number, up: number][] => stretches(wall).flatMap(({ from, to }) => {
  const studs = [from + 0.02, ...Array.from({ length: Math.ceil(wall.length / SPACING) }, (_, i) => i * SPACING).filter(at => at > from + 0.1 && at < to - 0.1), to - 0.02]
  return studs.flatMap(at => Array.from({ length: 8 }, (_, i): [number, number] => [at + (at % SHEET < 0.01 ? 0.02 : 0), 0.06 + i * 0.33]))
})

/** The framing inside the wall, which shows at the edges of a doorway. */
const lineDoorway = (put: Put, gap: number) => {
  const inside = [PLY, WALL - PLY] as const
  put('lumber', [gap - STUD.thick, gap], [0, DOOR.height + STUD.thick], inside)
  put('lumber', [gap + DOOR.width, gap + DOOR.width + STUD.thick], [0, DOOR.height + STUD.thick], inside)
  put('lumber', [gap, gap + DOOR.width], [DOOR.height, DOOR.height + STUD.thick], inside)
}

const roofOver = (batch: Batch, { lumber, plywood }: Lumber, { west, east, north, south }: Room, random: Dice) => {
  const [wide, deep] = [east - west, south - north]
  const isLong = wide > deep
  const [span, run] = isLong ? [deep, wide] : [wide, deep]
  const [x, z] = [(west + east) / 2, (north + south) / 2]
  const turn = [0, isLong ? 90 : 0, 0] as const
  for (let at = STUD.thick; at < run; at += SPACING) {
    const along = at - run / 2
    batch.add(lumber, board([span, JOIST, STUD.thick], 'along', shade(random, LUMBERS), random), { at: isLong ? [x + along, HEIGHT + JOIST / 2, z] : [x, HEIGHT + JOIST / 2, z + along], turn })
  }
  for (let at = 0; at < run + WALL - 0.01; at += SHEET) {
    const width = Math.min(SHEET, run + WALL - at)
    const along = at + width / 2 - (run + WALL) / 2
    batch.add(plywood, board([span + WALL, PLY, width - SEAM], 'along', shade(random, PLYWOODS), random), { at: isLong ? [x + along, ROOF + PLY / 2, z] : [x, ROOF + PLY / 2, z + along], turn })
  }
}

/** Where the lamp hangs, and where its light comes from. */
export const lampOf = ({ west, east, north, south }: Room): Vector3 => new Vector3((west + east) / 2, HEIGHT - 0.2, (north + south) / 2)

/** One room, with its half of each wall that it shares with the next. */
export const buildRoom = (stock: Lumber, room: Room, doors: readonly [into: Doorway | undefined, out: Doorway]): Group => {
  const random = dice(Math.floor(room.seed))
  const batch = new Batch()
  for (const wall of wallsOf(room, doors)) {
    const outer = placeWall(wall)
    const put: Put = (kind, along, up, deep) => {
      const [length, height, thick] = [along, up, deep].map(([from, to]) => to - from) as [number, number, number]
      const grain = height > length ? 'up' : 'along'
      batch.add(stock[kind], board([length, height, thick], grain, shade(random, kind === 'plywood' ? PLYWOODS : LUMBERS), random),
        within(outer, { at: [(along[0] + along[1]) / 2, (up[0] + up[1]) / 2, -(deep[0] + deep[1]) / 2] }))
    }
    const isWayIn = doors[0] !== undefined && wall.out.x === -doors[0].way.x && wall.out.z === -doors[0].way.z
    const isWayOut = wall.out.x === doors[1].way.x && wall.out.z === doors[1].way.z
    // Bare studs would reach into the room before, so the way in always has plywood.
    if (!isWayIn && random.chance(0.3)) standStuds(put, wall)
    else {
      hangSheets(put, wall, 0, PLY)
      patchKnots(batch, stock, wall, outer, random)
      for (const [along, up] of screwsIn(wall)) batch.add(stock.steel, SCREW, within(outer, { at: [along, up, 0.0006] }))
      if (isWayOut) for (const gap of wall.gaps) lineDoorway(put, gap)
    }
  }
  roofOver(batch, stock, room, random)

  const group = batch.build()
  const lamp = stock.lamp.clone()
  const { x, z } = lampOf(room)
  lamp.position.set(x, HEIGHT, z)
  const way = rightOf(doors[1].way)
  const cord = new Mesh(cable([x, HEIGHT - 0.01, z], [x + way.x * 1.4, HEIGHT - 0.012, z + way.z * 1.4], 0.03, 0.005), stock.flex)
  group.add(lamp, cord)
  return group
}

/** Frees a room's own shapes. The lamp stays, because every room shares it. */
export const tearDown = (group: Group) => { for (const part of group.children) if (part instanceof Mesh) part.geometry.dispose() }
