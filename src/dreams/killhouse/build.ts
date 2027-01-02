import { CapsuleGeometry, CircleGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3, type BufferGeometry, type Material, type Object3D } from 'three'
import { material, model } from '../../engine/assets.ts'
import { Batch, block, cable, dice, within, type Placement } from '../../engine/kit.ts'
import { growRings, printLines } from './grain.ts'
import { DOOR, HEIGHT, PLY, rightOf, stretches, WALL, wallsOf, type Doorway, type Room, type WallPlan } from './plan.ts'

/** A 2x4, and the 2x6 joists that hold up the ceiling. */
const STUD = { thick: 0.038, deep: 0.089 }
const JOIST = 0.14
const ROOF = HEIGHT + JOIST
const SHEET = 1.22
const GLASS = 'bulb glass'
/** Metres between studs. */
const SPACING = 0.61
/** The spacing of the nailing lines printed on sheathing, which is 16 inches. */
const PRINTED = SHEET / 3
/** The gap between two sheets. */
const SEAM = 0.005

/** `isUpright` means the strands in the texture run vertically. */
type Stock = { paint: MeshStandardMaterial; isUpright: boolean }
export type Lumber = { sheets: readonly [Stock, ...Stock[]]; lumber: readonly [Stock]; lamp: Object3D; lit: Material; unlit: Material; flex: MeshStandardMaterial; steel: MeshStandardMaterial }

/** Loads what every room is built from. */
export const loadLumber = async (): Promise<Lumber> => {
  const [osb, osbBroad, osbFine, lumber, lamp, flex] = await Promise.all([
    material('osb', { vertexColors: true }), material('osbBroad', { vertexColors: true }), material('osbFine', { vertexColors: true }), material('lumber', { vertexColors: true }), model('cagedBulb'),
    material('lumber', { color: '#15130f', map: null, normalMap: null }),
  ])
  printLines(osb, { apart: PRINTED, usual: new Color('#bc9973'), contrast: 1.25 })
  printLines(osbBroad, { apart: PRINTED, usual: new Color('#d2a874'), contrast: 1.6 })
  printLines(osbFine, { apart: PRINTED, usual: new Color('#caa473'), contrast: 1.5 })
  growRings(lumber, { early: new Color('#f0d9ac'), late: new Color('#dcb683'), wide: 0.05, wander: 0.3, knots: 0.15 })
  const steel = new MeshStandardMaterial({ color: '#4a463f', roughness: 0.6, metalness: 0.5 })
  const [bulb, holder] = [lamp.getObjectByName('Circle014')!, lamp.getObjectByName('Circle002')!]
  bulb.position.y -= 0.135
  const [lit, unlit] = [new MeshBasicMaterial({ color: new Color(9, 7.6, 5.6) }), new MeshStandardMaterial({ color: '#b9b4a8', roughness: 0.35 })]
  const glass = new Mesh(new CapsuleGeometry(0.048, 0.11, 6, 20), lit)
  glass.name = GLASS
  glass.position.set(0, 0.185, -0.023)
  const hung = new Group()
  hung.add(bulb, glass, holder)
  // The model is a wall light. Turned over, it hangs from the ceiling.
  hung.rotation.x = Math.PI
  hung.scale.setScalar(0.72)
  const whole = new Group()
  whole.add(hung)
  return {
    sheets: [{ paint: osb, isUpright: false }, { paint: osbBroad, isUpright: true }, { paint: osbFine, isUpright: true }],
    lumber: [{ paint: lumber, isUpright: false }], lamp: whole, lit, unlit, flex, steel,
  }
}

type Dice = ReturnType<typeof dice>
/** A random UV offset in whole printed squares, so that the lines stay level with the edges of the sheet. */
const patchOfGrain = (random: Dice) => Math.floor(random.between(0, 150)) * PRINTED

const grained = (size: readonly [number, number, number], isTurned: boolean, shade: Color, random: Dice): BufferGeometry => {
  const shape = block(...size)
  const [uv, count] = [shape.getAttribute('uv'), shape.getAttribute('position').count]
  const [u, v] = [patchOfGrain(random), patchOfGrain(random)]
  for (let i = 0; i < count; i++) {
    const [x, y] = isTurned ? [uv.getY(i), uv.getX(i)] : [uv.getX(i), uv.getY(i)]
    uv.setXY(i, x + u, y + v)
  }
  return shape.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => shade.toArray()).flat(), 3))
}
const SHADES = ['#ffffff', '#f4ecdf', '#fff6e6', '#eadfce', '#fbf0dc'] as const

type Kind = 'sheets' | 'lumber'
const addBoard = (batch: Batch, stock: Lumber, kind: Kind, size: readonly [number, number, number], grain: 'along' | 'up', random: Dice, placement: Placement) => {
  const { paint, isUpright } = random.pick(stock[kind])
  const shade = new Color(random.pick(SHADES)).multiplyScalar(random.between(0.86, 1))
  batch.add(paint, grained(size, (grain === 'up') !== isUpright, shade, random), placement)
}

/** A wall's own space. x runs along it, y up it, and z out of its face into the room. */
const placeWall = ({ from, right }: WallPlan): Placement => ({ at: [from.x, 0, from.z], turn: [0, Math.atan2(-right.z, right.x) * 180 / Math.PI, 0] })

/** Adds one board. `along`, `up` and `deep` are each a start and an end, with `deep` going back from the face of the wall. */
type Put = (kind: Kind, along: readonly [number, number], up: readonly [number, number], deep: readonly [number, number]) => void

/** Sheets of board that start `deep` metres behind the face of the wall. */
const hangSheets = (put: Put, wall: WallPlan, deep: number, overlap: number) => {
  const { length, gaps } = wall
  for (const { from, to } of stretches(wall)) {
    const seams = [from, ...Array.from({ length: Math.ceil(length / SHEET) }, (_, i) => i * SHEET).filter(at => at > from + 0.02 && at < to - 0.02), to]
    seams.slice(1).forEach((end, i) => {
      const start = seams[i]!
      put('sheets', [start === 0 ? -overlap : start, end === length ? end + overlap : end - SEAM], [0.004, ROOF], [deep, deep + PLY])
      // The stud behind each seam.
      if (deep === 0 && end < to) put('lumber', [end - STUD.thick / 2, end + STUD.thick / 2], [0, ROOF], [PLY, PLY + 0.01])
    })
  }
  for (const gap of gaps) put('sheets', [gap, gap + DOOR.width], [DOOR.height, ROOF], [deep, deep + PLY])
}

/** A wall with no boards on this side, which leaves its studs showing. */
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

const SCREW = new CircleGeometry(0.0045, 8)
/** Where a wall's boards are screwed to the studs behind it. */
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

const roofOver = (batch: Batch, stock: Lumber, { west, east, north, south }: Room, random: Dice) => {
  const [wide, deep] = [east - west, south - north]
  const isLong = wide > deep
  const [span, run] = isLong ? [deep, wide] : [wide, deep]
  const [x, z] = [(west + east) / 2, (north + south) / 2]
  const turn = [0, isLong ? 90 : 0, 0] as const
  for (let at = STUD.thick; at < run; at += SPACING) {
    const along = at - run / 2
    addBoard(batch, stock, 'lumber', [span, JOIST, STUD.thick], 'along', random, { at: isLong ? [x + along, HEIGHT + JOIST / 2, z] : [x, HEIGHT + JOIST / 2, z + along], turn })
  }
  for (let at = 0; at < run + WALL - 0.01; at += SHEET) {
    const width = Math.min(SHEET, run + WALL - at)
    const along = at + width / 2 - (run + WALL) / 2
    addBoard(batch, stock, 'sheets', [span + WALL, PLY, width - SEAM], 'along', random, { at: isLong ? [x + along, ROOF + PLY / 2, z] : [x, ROOF + PLY / 2, z + along], turn })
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
      addBoard(batch, stock, kind, [length, height, thick], height > length ? 'up' : 'along', random,
        within(outer, { at: [(along[0] + along[1]) / 2, (up[0] + up[1]) / 2, -(deep[0] + deep[1]) / 2] }))
    }
    const isWayIn = doors[0] !== undefined && wall.out.x === -doors[0].way.x && wall.out.z === -doors[0].way.z
    const isWayOut = wall.out.x === doors[1].way.x && wall.out.z === doors[1].way.z
    // Bare studs would reach into the room before, so the way in always has boards.
    if (!isWayIn && random.chance(0.3)) standStuds(put, wall)
    else {
      hangSheets(put, wall, 0, PLY)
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

/** Turns the bulb in a room on or off. Its light is separate. */
export const switchLamp = ({ lit, unlit }: Lumber, room: Group, isOn: boolean) => {
  const glass = room.getObjectByName(GLASS)
  if (glass instanceof Mesh) glass.material = isOn ? lit : unlit
}

/** Frees a room's own shapes. The lamp stays, because every room shares it. */
export const tearDown = (group: Group) => { for (const part of group.children) if (part instanceof Mesh) part.geometry.dispose() }
