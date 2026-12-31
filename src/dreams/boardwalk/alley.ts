import type { Metres } from '../../engine/dream.ts'
import type { Gate, Solid } from '../../engine/physics.ts'
import { dice, within, type Placement } from '../../engine/kit.ts'
import { BAY, planFacade, STOREY, type Facade, type Front } from './facade.ts'

/** The building runs along x with its front at z = 0. The street is at its left end. */
export const BUILDING = { left: -14, bays: 19, storeys: 9 }
export const RIGHT = BUILDING.left + BUILDING.bays * BAY
export const TOP = BUILDING.storeys * STOREY

/** How far anyone can see along the alley, in metres. */
export const SIGHT = 58
/** The part of the alley that repeats. */
export const REPEAT = { from: BUILDING.left + 11 * BAY, bays: 5, metres: 5 * BAY }
/** Copies of the repeating stretch past `RIGHT`. */
export const STRETCHES = 6
const END = RIGHT + STRETCHES * REPEAT.metres
/** A player who gets this far is moved back by one repeat without noticing. */
export const LOOPS_AT = REPEAT.from + SIGHT + REPEAT.metres
/** The bay that a bay looks like. */
export const likeBay = (bay: number) => bay < 11 ? bay : 11 + (bay - 11) % REPEAT.bays
export const BALCONY = 1.7
export const OPPOSITE = 8.2

/**
 * The alley opens onto a roundabout. The same alley opens off it five times, evenly spaced, and there is no other way out.
 * Only one alley is ever built. The others are drawn and walked into by turning everything around the centre.
 */
export const ROUNDABOUT = { x: -44, z: OPPOSITE / 2, alleys: 5, plaza: 8.5, road: 18.5, front: 26 }
export const TURN = 360 / ROUNDABOUT.alleys
/** Where the alley meets the roundabout. */
export const MOUTH = ROUNDABOUT.x + ROUNDABOUT.front
/** How far the fronts reach on either side before they meet the next alley's. */
const FRONTAGE = ROUNDABOUT.front * Math.tan(Math.PI / ROUNDABOUT.alleys)

export const LANE = 0.95
export const OUTER = BALCONY + LANE

/** The first and last bays you can walk to. */
const ENDS = { left: 0, right: 9 }
/** The balconies are railed off here, before the fog gets too thick to see the last door. */
const RAILED_OFF = BUILDING.left + (ENDS.right + 1) * BAY + 0.3

type ShopSpot = { storey: number; bay: number }
/** The same shop is behind every one of these doors. */
const SHOPS: readonly ShopSpot[] = [
  { storey: 3, bay: 3 },
  ...Array.from({ length: BUILDING.storeys - 2 }, (_, i) => i + 2).flatMap(storey => [{ storey, bay: ENDS.left }, { storey, bay: ENDS.right }]),
]
export const SHOP_DOORS: readonly Metres[] = SHOPS.map(({ storey, bay }) => [BUILDING.left + (bay + 0.5) * BAY, storey * STOREY, 0])

const plain = planFacade(23, BUILDING.bays, BUILDING.storeys, 0.6)
const bays = (from: number, count: number) => Array.from({ length: count }, (_, i) => likeBay(from + i))
/** The fronts of the repeating stretch that starts at `RIGHT`. */
export const stretch: Facade = plain.map(fronts => bays(BUILDING.bays, REPEAT.bays).map(bay => fronts[bay]!))
export const facade: Facade = plain.map(fronts => bays(0, BUILDING.bays).map(bay => fronts[bay]!)).map((fronts, storey) =>
  fronts.map((front, bay): Front => {
    const near = SHOPS.filter(shop => shop.storey === storey && Math.abs(shop.bay - bay) <= 1)
    if (near.some(shop => shop.bay === bay)) return { kind: 'dream shop' }
    // The shop is wider than its bay, so the bays beside it can't have rooms of their own.
    return near.length > 0 ? { kind: 'boarded shop', paint: (storey + bay) % 2 === 0 ? 'walnut' : 'black', seed: storey + bay } : front
  }))

type Span = readonly [low: number, high: number]
const span = (a: number, b: number): Span => [Math.min(a, b), Math.max(a, b)]

/**
 * Flights from the ground up. They swap ends, so you pass every shop on a level before going up.
 * `inset` is how far the flight is from the end of the balcony. Flights that rise `out` climb towards that end.
 */
const STAIRS = [
  { end: 'right', inset: 1.3, rises: 'out' }, { end: 'left', inset: 0.3, rises: 'in' },
  { end: 'right', inset: 2.1, rises: 'in' }, { end: 'left', inset: 4.4, rises: 'out' },
  { end: 'right', inset: 0.5, rises: 'out' }, { end: 'left', inset: 0.9, rises: 'in' },
  { end: 'right', inset: 2.4, rises: 'out' }, { end: 'left', inset: 1.7, rises: 'in' },
] as const
const [RUN, LANDING] = [3.8, 0.9]

/** Stairs from one storey to the next, with a landing at each end. */
export type Flight = { from: number; to: number; bottom: number; z: number; foot: Span; head: Span }
export const flights: readonly Flight[] = STAIRS.map(({ end, inset, rises }, storey) => {
  const outward = end === 'right' ? 1 : -1
  const outer = end === 'right' ? RAILED_OFF - inset : BUILDING.left + inset
  const way = rises === 'out' ? outward : -outward
  const start = rises === 'out' ? outer - outward * (RUN + LANDING * 2) : outer
  const from = start + way * LANDING
  const to = from + way * RUN
  return { from, to, bottom: storey * STOREY, z: BALCONY + LANE / 2, foot: span(start, from), head: span(to, to + way * LANDING) }
})

export const middle = ([low, high]: Span) => (low + high) / 2

/** The landings that stick out from a storey's balcony. `open` is the end where the stairs are. */
const landings = (storey: number): { gap: Span; open: number }[] => [
  ...storey > 0 ? [{ gap: flights[storey - 1]!.head, open: flights[storey - 1]!.to }] : [],
  ...flights[storey] ? [{ gap: flights[storey].foot, open: flights[storey].from }] : [],
]

/** The x of each scaffolding pole along the front of the balconies. */
export const POLES: readonly number[] = Array.from({ length: (END - BUILDING.left) / BAY + 1 }, (_, bay) => BUILDING.left + bay * BAY)

export type Balcony = { y: number; landings: readonly Span[]; railings: readonly (readonly [from: Metres, to: Metres])[] }
export const balconies: readonly Balcony[] = Array.from({ length: BUILDING.storeys - 1 }, (_, i) => {
  const storey = i + 1
  const y = storey * STOREY
  const outriggers = landings(storey).toSorted((a, b) => a.gap[0] - b.gap[0])
  const edges = [BUILDING.left, ...outriggers.flatMap(l => [...l.gap]), RIGHT]
  const front = Array.from({ length: edges.length / 2 }, (_, n) => [[edges[n * 2]!, y, BALCONY], [edges[n * 2 + 1]!, y, BALCONY]] as const)
  const around = outriggers.flatMap(({ gap: [low, high], open }) => {
    const shut = open === low ? high : low
    return [[[low, y, OUTER], [high, y, OUTER]], [[shut, y, BALCONY], [shut, y, OUTER]]] as const
  })
  const ends = [BUILDING.left, RAILED_OFF].map(x => [[x, y, 0], [x, y, BALCONY]] as const)
  return { y, landings: outriggers.map(l => l.gap), railings: [...front, ...around, ...ends] }
})

const railing = ([from, to]: readonly [Metres, Metres]): Solid => ({
  centre: [(from[0] + to[0]) / 2, from[1] + 0.8, (from[2] + to[2]) / 2],
  size: [Math.abs(to[0] - from[0]) + 0.06, 1.6, Math.abs(to[2] - from[2]) + 0.06],
})

const balcony = ({ y, landings, railings }: Balcony): Solid[] => [
  { centre: [(BUILDING.left + RIGHT) / 2, y - 0.05, BALCONY / 2], size: [RIGHT - BUILDING.left, 0.1, BALCONY] },
  ...landings.map((gap): Solid => ({ centre: [middle(gap), y - 0.05, (BALCONY + OUTER) / 2], size: [gap[1] - gap[0], 0.1, LANE] })),
  ...railings.map(railing),
]

const stairs = ({ from, to, bottom, z }: Flight): Solid[] => {
  const run = to - from
  const slope = Math.atan(STOREY / run) * 180 / Math.PI
  const ramp = (offset: number, height: number, depth: number, thick: number, shorter = 0): Solid => ({
    centre: [(from + to) / 2, bottom + STOREY / 2 + height, z + offset], size: [Math.hypot(run, STOREY) - shorter, thick, depth], turn: [0, 0, slope],
  })
  // The handrails stop short, or their slanted ends would block the landings.
  return [ramp(0, -0.07, LANE, 0.1), ...[-1, 1].map(side => ramp(side * LANE / 2, 0.85, 0.04, 0.8, 1))]
}

/** The potted plant's pot sits off to one side of the model's origin. */
const POT = { x: 0.046, z: 0.091, width: 0.47, height: 0.84 }
/** Potted plants along the front of the balconies, clear of the stair landings. */
export const planPlants = (from: number, count: number): Placement[] => balconies.flatMap(({ y, landings }, i) =>
  Array.from({ length: count * 2 }, (_, n): Placement[] => {
    const [bay, side] = [from + Math.floor(n / 2), n % 2]
    const random = dice((i + 1) * 1000 + likeBay(bay) * 2 + side)
    const x = BUILDING.left + 0.7 + (bay + side / 2) * BAY
    if (!random.chance(0.2) || landings.some(([low, high]) => x > low - POT.width && x < high + POT.width)) return []
    return [{ at: [x, y, BALCONY - 0.34], turn: [0, random.between(0, 360), 0], scale: random.between(0.6, 0.95) }]
  }).flat())
export const PLANTS: readonly Placement[] = planPlants(0, BUILDING.bays)

const pot = (plant: Placement): Solid => {
  const { at, turn = [0, 0, 0], scale = 1 } = within(plant, { at: [POT.x, POT.height / 2, POT.z] })
  return { centre: at, size: [POT.width * scale, POT.height * scale, POT.width * scale], turn }
}

const DOORWAY = { width: 0.95, height: 2.1, depth: 1.5 }
/** The front of the building, with a way through at each shop door. */
const frontWall = (): Solid[] => Array.from({ length: BUILDING.storeys }, (_, storey) => {
  const [bottom, top] = [storey * STOREY, (storey + 1) * STOREY]
  const part = (left: number, right: number, low: number): Solid => ({
    centre: [(left + right) / 2, (low + top) / 2, -DOORWAY.depth / 2], size: [right - left, top - low, DOORWAY.depth],
  })
  const doors = SHOP_DOORS.filter(([, y]) => y === bottom).map(([x]): Span => [x - DOORWAY.width / 2, x + DOORWAY.width / 2]).toSorted((a, b) => a[0] - b[0])
  const edges = [MOUTH, ...doors.flat(), END]
  return [
    ...Array.from({ length: edges.length / 2 }, (_, i) => part(edges[i * 2]!, edges[i * 2 + 1]!, bottom)),
    ...doors.map(([low, high]) => part(low, high, bottom + DOORWAY.height)),
  ]
}).flat()

/** The building fronts on the roundabout, for this alley and the ones either side. */
const fronts = (): Solid[] => [-1, 0, 1].flatMap(n => {
  const angle = n * TURN * Math.PI / 180
  const side = (from: number, to: number): Solid => {
    const [x, z] = [ROUNDABOUT.front + 0.5, (from + to) / 2]
    return {
      centre: [ROUNDABOUT.x + x * Math.cos(angle) + z * Math.sin(angle), 6, ROUNDABOUT.z - x * Math.sin(angle) + z * Math.cos(angle)],
      size: [1, 12, to - from], turn: [0, n * TURN, 0],
    }
  }
  return [side(-FRONTAGE, -OPPOSITE / 2), side(OPPOSITE / 2, FRONTAGE)]
})

/** The entrance of the government building, on its side by the roundabout. */
export const MINISTRY = { z: 15.4, width: 9, steps: 8, rise: 0.17, tread: 0.4 }
export const ministrySteps = (): Solid[] => Array.from({ length: MINISTRY.steps }, (_, i) => {
  const out = (MINISTRY.steps - i) * MINISTRY.tread
  return { centre: [MOUTH - out / 2, (i + 0.5) * MINISTRY.rise, MINISTRY.z], size: [out, MINISTRY.rise, MINISTRY.width + (MINISTRY.steps - i) * 0.3] }
})

/** Round, because the middle of the roundabout turns when you walk into the next alley. */
export const PLINTH = { radius: 2.15, height: 1.9 }
const plinth = (): Solid[] => Array.from({ length: 5 }, (_, i) => ({
  centre: [ROUNDABOUT.x, PLINTH.height / 2, ROUNDABOUT.z], size: [PLINTH.radius * 2, PLINTH.height, 2 * PLINTH.radius * Math.tan(Math.PI / 10)], turn: [0, i * 36, 0],
}))

const BENCH: Metres = [1.9, 0.85, 0.68]

type Spot = readonly [x: number, z: number]
const ringSpot = (degrees: number, out: number): Spot => {
  const radians = degrees * Math.PI / 180
  return [ROUNDABOUT.x + out * Math.cos(radians), ROUNDABOUT.z - out * Math.sin(radians)]
}
export const BOLLARDS: readonly Spot[] = [
  ...[-1, 0, 1].map((n): Spot => [MOUTH + 0.8, ROUNDABOUT.z + n * 2]),
  ...[-34, -27, -20, 20, 27, 34].map(degrees => ringSpot(degrees, ROUNDABOUT.road + 0.7)),
]
export const LAMPS = [{ at: ringSpot(-15, ROUNDABOUT.road + 1.6), turn: -15 }, { at: ringSpot(15, ROUNDABOUT.road + 1.6), turn: 195 }]

// The alleys all match. The middle is lopsided so that you can tell when you've come back round.
export const BENCHES = [[18, 5.6], [47, 6.4], [128, 5.4], [205, 6.6], [226, 6.5]] as const
export const TREES = [{ degrees: 84, out: 5.6, preset: 'Ash Medium', scale: 0.17, seed: 11 }, { degrees: 296, out: 4.9, preset: 'Oak Medium', scale: 0.15, seed: 29 }] as const
export const PLANTERS = [{ degrees: 160, out: 6.3, length: 2.4 }, { degrees: 338, out: 6.7, length: 1.5 }] as const

const post = ([x, z]: Spot, width: number, height: number): Solid => ({ centre: [x, height / 2, z], size: [width, height, width] })

/** Gates for the benches, planters and trees, one set for each way the middle can turn. Only the current set is shut. */
export const planFurnishings = (): { gate: Gate; turn: number }[] => Array.from({ length: ROUNDABOUT.alleys }, (_, turn) => {
  const box = (degrees: number, out: number, size: Metres, facing: number): Solid => {
    const [x, z] = ringSpot(degrees + turn * TURN, out)
    return { centre: [x, size[1] / 2, z], size, turn: [0, degrees + turn * TURN + facing, 0] }
  }
  return [
    ...BENCHES.map(([degrees, out]) => box(degrees, out, BENCH, -90)),
    ...PLANTERS.map(({ degrees, out, length }) => box(degrees, out, [0.95, 0.85, length], 0)),
    ...TREES.map(({ degrees, out }) => box(degrees, out, [0.45, 3, 0.45], 0)),
  ].map(solid => ({ gate: { solid, isOpen: turn !== 0 }, turn }))
}).flat()

export const planSolids = (): Solid[] => [
  { centre: [(END - 90) / 2, -0.5, 5], size: [END + 90, 1, 120] },
  ...frontWall(),
  { centre: [(MOUTH + END) / 2, 5, OPPOSITE + 0.5], size: [END - MOUTH, 10, 1] },
  ...fronts(),
  ...ministrySteps(),
  ...plinth(),
  ...BOLLARDS.map(at => post(at, 0.24, 1.05)),
  ...LAMPS.map(({ at }) => post(at, 0.34, 4)),
  ...balconies.flatMap(balcony),
  ...POLES.map(x => post([x, BALCONY], 0.09, TOP)),
  ...PLANTS.map(pot),
  ...flights.flatMap(stairs),
]

export const isInShop = ({ x, y, z }: { x: number; y: number; z: number }) =>
  z < -0.5 && SHOP_DOORS.some(door => Math.abs(x - door[0]) < 0.6 && Math.abs(y - door[1]) < 0.5)

/** The index in `SHOP_DOORS` of the closest door. */
export const nearestDoor = ({ x, y, z }: { x: number; y: number; z: number }): number => {
  const distances = SHOP_DOORS.map(door => Math.hypot(x - door[0], y - door[1], z - door[2]))
  return distances.indexOf(Math.min(...distances))
}

/** How many alleys round the player has wandered from this one: -1, 0 or 1. */
export const alleysAway = ({ x, z }: { x: number; z: number }): number => {
  const [east, south] = [x - ROUNDABOUT.x, z - ROUNDABOUT.z]
  if (Math.hypot(east, south) < 0.01) return 0
  const degrees = Math.atan2(-south, east) * 180 / Math.PI
  return Math.abs(degrees) < TURN / 2 + 0.5 ? 0 : Math.sign(degrees)
}
