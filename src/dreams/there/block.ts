import type { Metres } from '../../engine/dream.ts'
import { dice, type Placement } from '../../engine/kit.ts'
import { rest } from '../../engine/pace.ts'
import type { Solid } from '../../engine/physics.ts'

/** Distances from the middle of the street, in metres. The pavement is at height 0. */
export const STREET = { kerb: 4.6, fence: 8, front: 10.6 } as const
export const HOUSE = { width: 6, depth: 11 } as const
export const KERB_HEIGHT = 0.15
const HOUSES = 10
/** One square block of houses. Each row stops short of the corner, where the end wall of the next row begins. */
export const BLOCK = HOUSES * HOUSE.width + HOUSE.depth
/** The neighbourhood repeats after this many metres, both ways. */
export const PERIOD = BLOCK + STREET.front * 2
const HALF = BLOCK / 2
/** How far the kerb and the fence are from the front of a house. */
export const TO_KERB = STREET.front - STREET.kerb
export const TO_FENCE = STREET.front - STREET.fence

/** The paving squares between the fence and the kerbstones. A whole number of them fits along each side. */
export const KERBSTONE = 0.17
export const SQUARE = { along: (BLOCK / 2 + TO_FENCE) / 24, deep: (TO_KERB - KERBSTONE - TO_FENCE) / 2 } as const
/** The bed of soil around each tree takes the place of one square by the kerb. */
export const PIT = { from: TO_FENCE + SQUARE.deep, to: TO_KERB - KERBSTONE } as const

export const SIDES = [0, 1, 2, 3] as const
export type Side = typeof SIDES[number]
export const forSides = <T>(make: (side: Side) => T): Record<Side, T> => ({ 0: make(0), 1: make(1), 2: make(2), 3: make(3) })
/** `forSides` for slow work. It calls `rest` between sides. */
export const forSidesSlowly = async <T>(make: (side: Side) => T | Promise<T>): Promise<Record<Side, T>> => {
  const turn = async (side: Side) => {
    await rest()
    return make(side)
  }
  return { 0: await turn(0), 1: await turn(1), 2: await turn(2), 3: await turn(3) }
}

/** A spot in front of one side of the block. `along` runs left to right as you face away from the houses, and `out` is metres in front of them. */
export type Spot = { side: Side; along: number; out: number; up?: number; turn?: number; scale?: number }
export const toBlock = ({ side, along, out, up = 0, turn = 0, scale = 1 }: Spot): Placement & { at: Metres } => {
  const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][side]! as [number, number]
  const deep = HALF + out
  return { at: [along * cos + deep * sin, up, -along * sin + deep * cos], turn: [0, side * 90 + turn, 0], scale }
}

/** Where a point is, as seen from one side. The reverse of `toBlock`. */
export const fromBlock = (side: Side, x: number, z: number): { along: number; out: number } => {
  const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][side]! as [number, number]
  return { along: x * cos - z * sin, out: x * sin + z * cos - HALF }
}

const CLOSE = 48
/** How to draw one side of a block, seen from a point measured from the block's middle. Its trees stick out past the corners, so it is only hidden from directly behind its houses. */
export const viewOfSide = (side: Side, x: number, z: number): 'near' | 'far' | 'hidden' => {
  const { along, out } = fromBlock(side, x, z)
  const beyond = Math.max(0, Math.abs(along) - HALF)
  if (out <= -1 && beyond === 0) return 'hidden'
  // From behind a corner only the edges of the trees show, so 'far' is good enough sooner.
  return Math.hypot(beyond, Math.max(0, -out * 3, out - STREET.front)) < CLOSE ? 'near' : 'far'
}

export const FLOORS = { parlour: 1.62, second: 5.2, third: 8.3, fourth: 11.2, top: { low: 11.2, tall: 13.9 } } as const
export const STOOP = { steps: 9, run: 2.61, width: 1.9, wall: 0.24 } as const

export type Wall = 'chocolate' | 'russet' | 'umber' | 'limestone' | 'pink' | 'ochre' | 'cream' | 'brick'
export type Cloth = 'linen' | 'white' | 'rose' | 'sage' | 'ochre' | 'slate'
export type House = {
  wall: Wall
  /** A bay sticks out of the front, all the way up. */
  hasBay: boolean
  isTall: boolean
  /** Which end of the house the stairs and door are at, seen from the street. */
  door: 1 | -1
  /** What is over the front door and the tall windows beside it. */
  hood: 'flat' | 'pointed' | 'arched'
  /** The stone around the tall windows. */
  trim: 'moulded' | 'fluted'
  doorPaint: 'black' | 'mahogany' | 'walnut' | 'green'
  fence: 'spears' | 'hoops'
  yard: 'hedge' | 'shrubs' | 'both'
  cornice: 'black' | 'brown' | 'green'
  cloths: readonly [Cloth, Cloth]
  seed: number
}

/** Neighbouring houses come in matching sets. Only their door paint, yards and curtains differ. */
export const planRow = (seed: number): readonly House[] => {
  const random = dice(seed)
  const row: House[] = []
  while (row.length < HOUSES) {
    const like = {
      wall: random.pick(['chocolate', 'chocolate', 'russet', 'russet', 'umber', 'limestone', 'pink', 'ochre', 'cream', 'brick']),
      hasBay: random.chance(0.4), isTall: random.chance(0.7), door: random.pick([1, -1]), hood: random.pick(['flat', 'pointed', 'arched', 'arched']), fence: random.pick(['spears', 'hoops']), cornice: random.pick(['black', 'brown', 'green']),
    } as const
    const trim = like.hood === 'arched' ? 'moulded' : 'fluted'
    for (let left = random.pick([2, 3, 3, 4]); left > 0 && row.length < HOUSES; left--) row.push({
      ...like, trim,
      doorPaint: random.pick(['black', 'mahogany', 'mahogany', 'walnut', 'green']), yard: random.pick(['hedge', 'shrubs', 'both', 'both']),
      cloths: [random.pick(['linen', 'linen', 'white', 'sage', 'slate']), random.pick(['linen', 'white', 'rose', 'ochre'])],
      seed: Math.floor(random.roll() * 1e6),
    })
  }
  return row
}
export const rows = SIDES.map(side => planRow(41 + side * 7))
export const middleOf = (house: number) => -HALF + (house + 0.5) * HOUSE.width
export const doorAt = ({ door }: House) => door * 1.95

/** The opening for the front doors, with a window across its top. The doors sit `behind` the front of the wall. Their knobs are `knob` above the step. */
export const DOORWAY = { width: 1.5, height: 3.05, transom: 0.55, behind: 0.2, knob: 1.02 } as const
const REACH = 1.9
/** The knob of the front door that someone is looking at, if it is close enough to touch. */
export const doorInReach = (eye: Metres, looking: Metres): Metres | undefined => {
  for (const [i, j] of copies) for (const side of SIDES) {
    const [from, to] = [fromBlock(side, eye[0] - i, eye[2] - j), fromBlock(side, eye[0] + looking[0] - i, eye[2] + looking[2] - j)]
    const distance = (from.out + DOORWAY.behind) / (from.out - to.out)
    if (from.out < 0 || !(distance > 0 && distance < REACH)) continue
    const [along, up] = [from.along + (to.along - from.along) * distance, eye[1] + looking[1] * distance - FLOORS.parlour]
    const house = rows[side]!.findIndex((house, n) => Math.abs(along - middleOf(n) - doorAt(house)) < DOORWAY.width / 2)
    if (house < 0 || up < 0 || up > DOORWAY.height - DOORWAY.transom) continue
    const { at: [x, y, z] } = toBlock({ side, along: middleOf(house) + doorAt(rows[side]![house]!), out: -DOORWAY.behind, up: FLOORS.parlour + DOORWAY.knob })
    return [x + i, y, z + j]
  }
  return undefined
}

export const CARS = ['cutlass', 'crownVic', 'sedan', 'taxi'] as const
export type Car = typeof CARS[number]
const CAR = { width: 1.85, length: 4.9 }
const PARKED = TO_KERB + 0.25 + CAR.width / 2

type Kerbside = { trees: Spot[]; lamps: Spot[]; hydrants: Spot[]; bins: Spot[]; bags: Spot[]; cars: { car: Car; spot: Spot }[] }
const planKerb = (side: Side): Kerbside => {
  const random = dice(300 + side)
  const spots = (from: number, gap: number, out: number, stray = 0) => {
    const found: Spot[] = []
    for (let along = from; along < HALF - 3; along += gap) found.push({ side, out, along: along + random.between(-stray, stray), turn: random.between(0, 360) })
    return found
  }
  const trees = spots(-HALF + 5, 11.5, (PIT.from + PIT.to) / 2, 0.8).map(spot => ({ ...spot, along: (Math.floor(spot.along / SQUARE.along) + 0.5) * SQUARE.along, scale: random.between(0.92, 1.1) }))
  const between = (tree: number, by: number) => (trees[tree]?.along ?? 0) + by
  const hydrant = between(2, 4)
  // Traffic runs one way, so cars on both sides of a street face the same way.
  const facing = side < 2 ? 90 : -90
  const cars = spots(-HALF + 4.5, 6, PARKED, 0.3).filter(({ along }) => Math.abs(along - hydrant) > 3.4 && random.chance(0.16))
    .map(spot => ({ car: random.pick(['cutlass', 'crownVic', 'crownVic', 'sedan', 'sedan', 'taxi']), spot: { ...spot, turn: facing + random.between(-1.5, 1.5) } }))
  return {
    trees, cars,
    lamps: [between(1, 5.5), between(4, 5.5)].map(along => ({ side, along, out: TO_KERB - 0.45 })),
    hydrants: [{ side, along: hydrant, out: TO_KERB - 0.5 }],
    bins: [{ side, along: HALF + 1.5, out: TO_KERB - 0.7 }],
    bags: rows[side]!.flatMap((house, i): Spot[] => i % 3 !== 1 ? [] : [0, 0.55, 0.25].map((by, n) => ({
      side, along: middleOf(i) - doorAt(house) + by + 0.4, out: TO_KERB - 0.45 - (n === 2 ? 0.5 : 0), turn: random.between(0, 360), scale: random.between(0.85, 1.2),
    }))),
  }
}
export const kerbs = SIDES.map(planKerb)

/** A box measured from the front of one side of the block. */
type Box = { side: Side; along: readonly [number, number]; up: readonly [number, number]; out: readonly [number, number] }
const solid = ({ side, along, up, out }: Box): Solid => {
  const { at } = toBlock({ side, along: (along[0] + along[1]) / 2, out: (out[0] + out[1]) / 2, up: (up[0] + up[1]) / 2 })
  const [wide, tall, deep] = [along[1] - along[0], up[1] - up[0], out[1] - out[0]]
  return { centre: at, size: side % 2 === 0 ? [wide, tall, deep] : [deep, tall, wide] }
}

/** The planted bed in front of a house, across the yard from the stairs. `from` and `to` bound the soil. `planted` bounds the bushes, leaving room for an urn. */
export type Bed = { side: Side; house: House; from: number; to: number; planted: readonly [number, number]; urn?: Spot }
const URN = 0.72
export const beds: readonly Bed[] = SIDES.flatMap(side => rows[side]!.map((house, i): Bed => {
  const [middle, stairs] = [middleOf(i), STOOP.width / 2 + STOOP.wall + 0.15]
  const [from, to] = house.door === 1
    ? [middle - HOUSE.width / 2 + 0.1, middle + doorAt(house) - stairs]
    : [middle + doorAt(house) + stairs, middle + HOUSE.width / 2 - 0.1]
  if ((side * HOUSES + i) % 4 !== 1) return { side, house, from, to, planted: [from, to] }
  const urn: Spot = { side, along: house.door === 1 ? to - URN / 2 : from + URN / 2, out: TO_FENCE - 0.5, up: 0.055 }
  return { side, house, from, to, urn, planted: house.door === 1 ? [from, to - URN] : [from + URN, to] }
}))

const CLIMB = FLOORS.parlour / STOOP.run
const stairs = (side: Side, along: number): Solid[] => {
  const slope = Math.atan(CLIMB) * 180 / Math.PI
  const length = Math.hypot(FLOORS.parlour, STOOP.run)
  const thick = 0.3
  const lift = thick / 2 / Math.cos(slope * Math.PI / 180)
  const { at } = toBlock({ side, along, out: STOOP.run / 2, up: FLOORS.parlour / 2 - lift })
  const ramp: Solid = side % 2 === 0
    ? { centre: at, size: [STOOP.width, thick, length], turn: [side === 0 ? slope : -slope, 0, 0] }
    : { centre: at, size: [length, thick, STOOP.width], turn: [0, 0, side === 1 ? -slope : slope] }
  const edge = STOOP.width / 2
  const rails = [-1, 1].map(end => solid({ side, along: end < 0 ? [along - edge - STOOP.wall, along - edge] : [along + edge, along + edge + STOOP.wall], up: [0, 3], out: [0, STOOP.run] }))
  return [ramp, ...rails]
}

const FENCE = { height: 1.05, thick: 0.08 } as const
/** The stretches of fence along one side, with gaps for the stairs. The end wall at the far corner has a fence too. */
export const fences = (side: Side): { from: number; to: number }[] => {
  const gap = STOOP.width / 2 + STOOP.wall
  const doors = rows[side]!.map((house, i) => middleOf(i) + doorAt(house))
  const starts = [-HALF - TO_FENCE, ...doors.map(d => d + gap)]
  const ends = [...doors.map(d => d - gap), HALF + TO_FENCE]
  return starts.map((from, i) => ({ from, to: ends[i]! })).filter(({ from, to }) => to - from > 0.1)
}

const pole = (spot: Spot, radius: number, height: number) =>
  solid({ side: spot.side, along: [spot.along - radius, spot.along + radius], out: [spot.out - radius, spot.out + radius], up: [0, height] })

/** Everything solid on one block, measured from its middle. */
export const planBlock = (): Solid[] => SIDES.flatMap(side => {
  const { trees, lamps, hydrants, bins, bags, cars } = kerbs[side]!
  return [
    solid({ side, along: [-HALF, HALF], up: [0, 14], out: [-1, 0] }),
    ...rows[side]!.flatMap((house, i) => stairs(side, middleOf(i) + doorAt(house))),
    ...fences(side).map(({ from, to }) => solid({ side, along: [from, to], up: [0, FENCE.height], out: [TO_FENCE - FENCE.thick, TO_FENCE] })),
    ...trees.map(t => pole(t, 0.2, 3)), ...lamps.map(l => pole(l, 0.12, 3)), ...hydrants.map(h => pole(h, 0.2, 0.8)), ...bins.map(b => pole(b, 0.3, 1)),
    ...bags.map(b => pole(b, 0.25, 0.45)),
    ...cars.map(({ spot: { along, out } }) => solid({ side, along: [along - CAR.length / 2, along + CAR.length / 2], out: [out - CAR.width / 2, out + CAR.width / 2], up: [-KERB_HEIGHT, 1.4] })),
  ]
}).concat({ centre: [0, -KERB_HEIGHT / 2, 0], size: [BLOCK + TO_KERB * 2, KERB_HEIGHT, BLOCK + TO_KERB * 2] })

const CORNERS = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const
/** The player never leaves the square around one crossing, so only the blocks that meet there need to be solid. */
export const planSolids = (): Solid[] => [
  { centre: [0, -KERB_HEIGHT - 0.5, 0], size: [PERIOD * 2, 1, PERIOD * 2] },
  ...CORNERS.flatMap(([i, j]) => planBlock().map(({ centre: [x, y, z], ...rest }): Solid => ({ ...rest, centre: [x + i * PERIOD / 2, y, z + j * PERIOD / 2] }))),
]

/** How far to move someone who has walked past the middle of a block, so that they are back where they started and see no change. */
export const wayBack = (x: number, z: number): { x: number; z: number } => ({ x: -PERIOD * Math.round(x / PERIOD), z: -PERIOD * Math.round(z / PERIOD) })

/** The blocks that can be seen from around the crossing, before the haze hides the rest. */
export const copies: readonly (readonly [x: number, z: number])[] = [-1.5, -0.5, 0.5, 1.5].flatMap(i => [-1.5, -0.5, 0.5, 1.5].map(j => [i, j] as const))
  .filter(([i, j]) => Math.min(Math.abs(i), Math.abs(j)) < 1)
  .map(([i, j]) => [i * PERIOD, j * PERIOD] as const)
/** The haze has to be solid by here, because someone in the middle of a block can see the last copy end. */
export const SIGHT = PERIOD * 1.5
