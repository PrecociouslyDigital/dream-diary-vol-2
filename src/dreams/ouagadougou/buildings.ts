import { Color, Vector3, type Material } from 'three'
import { dice } from '../../engine/kit.ts'
import type { Tuft } from '../../engine/leaves.ts'
import type { Quads, Spot } from '../../engine/quads.ts'
import { BAY } from './facade.ts'
import type { Building, Kind } from './valley.ts'

/** `forest` collects the leaves of distant trees, and `tufts` all other leaves. */
export type BuildingKit = { quads: Quads; plaster: Material; concrete: Material; tin: Material; plain: Material; sheet: Material; facade: Material; tufts: Tuft[]; forest: Tuft[] }
type Dice = ReturnType<typeof dice>
type Parts = { kit: BuildingKit; spot: Spot; building: Building; random: Dice; wall: Color }

const FLATS = ['#e6d3b8', '#e9c9ab', '#dcd6ca', '#d9b598', '#cfc8bb', '#e8dcc0', '#c9a58c', '#bfc3c0', '#ead9a8'] as const
const CONCRETE = ['#a9a8a4', '#bab6ad', '#98999a', '#c2bdb2'] as const
const SHEETS = ['#7f9a8a', '#8aa0ac', '#a7a49c', '#b08a70', '#c4bfb4', '#6f8f96'] as const
const ROOFS = ['#5f7a66', '#8d8c88', '#a39c90', '#6f7f78', '#94857a'] as const
const GREENS = ['#4c6a2c', '#5b7a33', '#3e5a2b', '#6c8438', '#48622f'] as const

const FLOOR = BAY.tall
/** Walls reach this far into the slope. */
const FOOT = FLOOR * 4
/** Past these distances, buildings lose their small parts, and their windows are only painted on. */
const FAR = { details: 420, clutter: 650 } as const

const GLASS = new Color('#252c32')
const PALE = new Color('#d9d4c8')

/** The front, back and two ends. `put` turns metres across, metres up and metres out from a wall into a place on the building. */
const facesOf = ({ wide, deep }: Building) => ([[wide, deep / 2, 0, 1], [wide, deep / 2, 0, -1], [deep, wide / 2, 1, 1], [deep, wide / 2, 1, -1]] as const).map(([long, out, isEnd, way]) => ({
  long, isEnd: isEnd === 1,
  put: (across: number, up: number, by: number) => isEnd ? [way * (out + by), up, -way * across] as const : [way * across, up, way * (out + by)] as const,
}))

const windowsInRows = ({ kit: { plain }, spot: { quad, box }, building, random }: Parts) => {
  if (building.away > FAR.details) return
  for (const { long, isEnd, put } of facesOf(building)) {
    if (isEnd && random.chance(0.45)) continue
    const gap = random.pick([2.6, 3, 3.4])
    const columns = Math.floor((long - 1.5) / gap)
    const pane = (across: number, half: number, low: number, high: number, by: number, colour: Color) => quad(plain, colour, put(across - half, low, by), put(across + half, low, by), put(across + half, high, by), put(across - half, high, by))
    for (let floor = 0; (floor + 1) * FLOOR <= building.tall + 0.1; floor++) for (let column = 0; column < columns; column++) {
      const [across, up] = [(column - (columns - 1) / 2) * gap, floor * FLOOR + 0.95]
      pane(across, gap * 0.34, up - 0.08, up + 1.58, 0.05, PALE)
      pane(across, gap * 0.3, up, up + 1.5, 0.1, GLASS)
      if (random.chance(0.3)) {
        // Air conditioners hang under the windows.
        box(plain, PALE, put(across + gap * 0.2, up - 0.75, 0.3), [0.7, 0.55, 0.7])
      }
    }
  }
}
/** Long open balconies on the front, with a solid wall at the edge of each. */
const balconies = ({ kit: { concrete, plain }, spot: { box }, building: { wide, deep, tall } }: Parts, colour: Color) => {
  for (let floor = 1; (floor + 1) * FLOOR <= tall + 0.1; floor++) {
    box(concrete, colour, [0, floor * FLOOR - 0.1, deep / 2 + 0.6], [wide - 1, 0.2, 1.2])
    box(concrete, colour, [0, floor * FLOOR + 0.1, deep / 2 + 1.15], [wide - 1, 0.95, 0.12])
  }
  for (let x = -wide / 2 + 0.5; x <= wide / 2; x += (wide - 1) / 4) box(plain, colour, [x, 0, deep / 2 + 0.65], [0.16, tall, 1.1])
}

/** Dark glass behind tall concrete fins. */
const fins = ({ kit: { concrete, plain }, spot: { box, quad }, building }: Parts, colour: Color) => {
  const { tall } = building
  for (const { long, isEnd, put } of facesOf(building)) {
    if (isEnd) continue
    const [low, high, half] = [1.2, tall - 1.1, long / 2 - 0.8]
    quad(plain, GLASS, put(-half, low, 0.06), put(half, low, 0.06), put(half, high, 0.06), put(-half, high, 0.06))
    for (let across = -half; across <= half + 0.01; across += half / Math.round(half / 1.3)) {
      box(concrete, colour, put(across, 0, 0.6), [0.24, tall, 1.3])
    }
    for (let up = FLOOR; up < high; up += FLOOR) box(concrete, colour, put(0, up, 0.2), [half * 2, 0.5, 0.5])
  }
}

/** Steel frames bolted to the front against earthquakes. */
const braces = ({ kit: { plain }, spot: { quad }, building: { wide, deep, tall } }: Parts, colour: Color) => {
  const steel = colour.clone().multiplyScalar(0.86)
  const z = deep / 2 + 0.5
  const bar = (ax: number, ay: number, bx: number, by: number, thick: number) => {
    const long = Math.hypot(bx - ax, by - ay)
    const [nx, ny] = [-(by - ay) / long * thick / 2, (bx - ax) / long * thick / 2]
    quad(plain, steel, [ax - nx, ay - ny, z], [bx - nx, by - ny, z], [bx + nx, by + ny, z], [ax + nx, ay + ny, z])
  }
  const bays = Math.round(wide / 5)
  for (let bay = 0; bay < bays; bay++) for (let floor = 0; (floor + 1) * FLOOR <= tall + 0.1; floor++) {
    const [l, r, low, high] = [-wide / 2 + bay * wide / bays, -wide / 2 + (bay + 1) * wide / bays, floor * FLOOR, (floor + 1) * FLOOR]
    bar(l, high, r, high, 0.45)
    bar(l, low, l, high, 0.45)
    bar(r, low, r, high, 0.45)
    bar(l, low, (l + r) / 2, high, 0.32)
    bar(r, low, (l + r) / 2, high, 0.32)
  }
}

/** Zigzag stairs up one end, out in the open. */
const outsideStairs = ({ kit: { plain, concrete }, spot: { box, quad }, building: { wide, deep, tall } }: Parts, colour: Color) => {
  const steel = new Color('#6f6a64')
  const x = wide / 2 + 1.3
  for (let floor = 1; floor * FLOOR <= tall + 0.1; floor++) {
    const [y, way] = [floor * FLOOR, floor % 2 ? 1 : -1]
    box(concrete, colour, [x, y - 0.15, way * deep * 0.3], [2.4, 0.15, 2])
    box(plain, steel, [x + 1.15, y, way * deep * 0.3], [0.08, 1, 2])
    const [from, to] = [-way * deep * 0.25, way * deep * 0.25]
    quad(plain, steel, [x + 0.9, y - FLOOR, from], [x + 0.9, y - FLOOR + 1, from], [x + 0.9, y + 1, to], [x + 0.9, y, to])
  }
}

const flatRoof = ({ kit: { concrete, plain, sheet, tufts }, spot, building, random }: Parts, wall: Color) => {
  const { wide, deep, tall, away } = building
  const { box, quad } = spot
  const [x, z] = [wide / 2, deep / 2]
  quad(concrete, new Color(random.pick(ROOFS)), [-x, tall, z], [x, tall, z], [x, tall, -z], [-x, tall, -z])
  for (const end of [-1, 1]) {
    box(concrete, wall, [0, tall, end * (z - 0.12)], [wide, 1, 0.24])
    box(concrete, wall, [end * (x - 0.12), tall, 0], [0.24, 1, deep])
  }
  if (away > FAR.clutter) return
  const spare = () => [random.between(-0.36, 0.36) * wide, random.between(-0.3, 0.3) * deep] as const
  const [hx, hz] = spare()
  box(concrete, wall, [hx, tall, hz], [random.between(3, 5), random.between(2.6, 3.6), random.between(3, 4.5)])
  for (let i = random.between(2, 7); i > 0; i--) {
    const [px, pz] = spare()
    random.pick([
      () => box(plain, new Color(random.pick(['#8d9296', '#b9b6ad', '#6e757a'])), [px, tall + 0.3, pz], [random.between(1, 2.6), random.between(0.9, 1.7), random.between(0.9, 1.6)]),
      () => box(plain, new Color(random.pick(['#3a6ea5', '#20262b', '#c9c9c4', '#c9c9c4'])), [px, tall + 0.6, pz], [1.5, 1.8, 1.5]),
      () => box(sheet, new Color(random.pick(SHEETS)), [px, tall, pz], [random.between(3, 6), 2.3, random.between(2.5, 4)]),
      () => { for (let n = 0; n < 4; n++) quad(plain, new Color(random.pick(['#e9e4d8', '#b5483a', '#dfae3c', '#3f6a8a'])), [px + n * 1.1, tall + 0.9, pz], [px + n * 1.1 + 0.9, tall + 0.9, pz], [px + n * 1.1 + 0.9, tall + 2, pz], [px + n * 1.1, tall + 2, pz]) },
    ])()
  }
  // Plants spill over the front of some roofs.
  if (random.chance(0.3)) for (let i = 0; i < 46; i++) {
    const over = random.roll() ** 2 * 4
    tufts.push({ at: spot.world([random.between(-x, x * 0.4), tall + 1.3 - over, z + random.between(-0.5, 0.5)]), out: spot.way([0, 0.5, 1]), size: random.between(1.2, 2.5), colour: new Color(random.pick(GREENS)) })
  }
}

const sheetRoof = ({ kit: { sheet: iron, plain }, spot: { quad, box }, building: { wide, deep, tall, away }, random }: Parts) => {
  const sheet = new Color(random.pick(SHEETS)).multiplyScalar(random.between(0.85, 1.1))
  const [x, z, top] = [wide / 2 + 0.5, deep / 2 + 0.5, tall + deep * 0.14]
  quad(iron, sheet, [-x, tall, z], [x, tall, z], [x, top, 0], [-x, top, 0])
  quad(iron, sheet, [x, tall, -z], [-x, tall, -z], [-x, top, 0], [x, top, 0])
  for (const end of [-1, 1]) quad(iron, sheet, [end * (x - 0.5), tall - 0.1, end * (z - 0.5)], [end * (x - 0.5), tall - 0.1, -end * (z - 0.5)], [end * (x - 0.5), top, 0], [end * (x - 0.5), top, 0])
  if (away > FAR.clutter) return
  box(iron, sheet.clone().multiplyScalar(0.8), [0, top - 0.3, 0], [wide * 0.7, 1.1, 1.6])
  for (let bay = -wide / 2 + 3.5; bay < wide / 2 - 2; bay += 6) for (const end of [-1, 1]) {
    const face = end * (deep / 2 + 0.07)
    quad(plain, GLASS, [bay - end * 2, tall - 2.6, face], [bay + end * 2, tall - 2.6, face], [bay + end * 2, tall - 1.1, face], [bay - end * 2, tall - 1.1, face])
  }
}

const KINDS: Record<Kind, (parts: Parts) => void> = {
  flats(parts) {
    windowsInRows(parts)
    const style = parts.random.roll()
    if (parts.building.away < FAR.details) {
      if (style < 0.35) balconies(parts, parts.wall.clone().multiplyScalar(0.94))
      else if (style < 0.55) braces(parts, parts.wall)
      if (style > 0.25 && style < 0.7) outsideStairs(parts, parts.wall)
    }
    flatRoof(parts, parts.wall)
  },
  works(parts) { sheetRoof(parts) },
  offices(parts) {
    if (parts.building.away < FAR.clutter && parts.random.chance(0.6)) fins(parts, parts.wall)
    else windowsInRows(parts)
    flatRoof(parts, parts.wall)
  },
  /** Distant ridged slabs, with a lift house on each ridge. */
  tower({ kit: { concrete, facade }, spot: { box }, building: { wide, deep, tall }, wall, random }) {
    const ridges = random.pick([2, 3, 4])
    for (let i = 0; i < ridges; i++) {
      const x = (i - (ridges - 1) / 2) * wide / ridges
      box(facade, wall, [x, 0, 0], [wide / ridges * 0.55, tall + 2, deep + 5])
      box(concrete, wall, [x, tall, 0], [wide / ridges * 0.4, 7, 6])
    }
  },
}

/** Adds a building to the kit, with whatever is on its walls and roof. */
export const buildBuilding = (kit: BuildingKit, building: Building) => {
  const random = dice(building.seed)
  const { at, turn, wide, deep, tall, kind } = building
  const spot = kit.quads.at({ at, turn: [0, turn, 0] })
  const wall = new Color(random.pick(kind === 'flats' || kind === 'tower' ? FLATS : CONCRETE)).multiplyScalar(random.between(0.88, 1.05))
  const isPainted = kind === 'tower' || (kind !== 'works' && building.away > FAR.details)
  const skin = isPainted ? kit.facade : kind === 'flats' ? kit.plaster : kind === 'works' && random.chance(0.4) ? kit.tin : kit.concrete
  spot.box(skin, wall, [0, -FOOT, 0], [wide, FOOT + tall, deep])
  KINDS[kind]({ kit, spot, building, random, wall })
}

export type Tree = { at: Building['at']; tall: number; shape: 'round' | 'parasol'; isDistant: boolean }
/** A trunk, and a crown made of a few cards of leaves. */
export const growTree = ({ quads, plain, tufts, forest }: BuildingKit, { at, tall, shape, isDistant }: Tree, seed: number) => {
  const random = dice(seed)
  const thick = tall * 0.045
  if (!isDistant) quads.at({ at }).box(plain, new Color('#6b5540'), [0, -3, 0], [thick, tall * 0.6 + 3, thick])
  const colour = new Color(random.pick(GREENS)).multiplyScalar(isDistant ? random.between(0.5, 0.95) : random.between(0.75, 1))
  const crown = { round: { cards: 30, wide: 0.38, high: 0.3, middle: 0.66, size: 0.36 }, parasol: { cards: 26, wide: 0.5, high: 0.1, middle: 0.86, size: 0.34 } }[shape]
  for (let i = 0; i < (isDistant ? 7 : crown.cards); i++) {
    const [angle, up] = [random.between(0, Math.PI * 2), random.between(-1, 1)]
    const around = Math.sqrt(1 - up * up)
    const out = new Vector3(Math.cos(angle) * around, up, Math.sin(angle) * around)
    ;(isDistant ? forest : tufts).push({ at: new Vector3(at[0] + out.x * crown.wide * tall, at[1] + tall * (crown.middle + up * crown.high), at[2] + out.z * crown.wide * tall), out, size: tall * crown.size * (isDistant ? 1.7 : 1) * random.between(0.8, 1.2), colour })
  }
}
