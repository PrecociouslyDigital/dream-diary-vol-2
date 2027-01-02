import type { Metres } from '../../engine/dream.ts'
import type { Solid } from '../../engine/physics.ts'

type Dice = { between(min: number, max: number): number; pick<const T extends readonly [unknown, ...unknown[]]>(options: T): T[number] }
/** A spot on the floor, or a direction along it. Facing -z, +x is to the right. */
export type Spot = { x: number; z: number }

/** A wall is a 2x4 frame with boards on both sides. */
export const WALL = 0.125
export const PLY = 0.018
/** To the bottom of the ceiling joists. */
export const HEIGHT = 2.44
export const DOOR = { width: 0.92, height: 2.06 }
/** Room to stand beside a doorway, on both sides of it. */
const FLANK = 0.95
/** Someone waiting beside a doorway would stand here, measured from its edge and from the wall. */
const WAITING = { aside: 0.45, inside: 0.4, height: 1.3 }

export const ROOMS = 30
/** Entering this room ends the dream. No room before it has a view of the last one. */
export const LAST_ENTERED = ROOMS - 3
/** How many rooms ahead or behind anyone can ever see. */
export const IN_SIGHT = 2

/** `way` points through the doorway, in the direction of the maze. `at` is in the middle of the wall. */
export type Doorway = { at: Spot; way: Spot }
/** The inside faces of its walls. `seed` picks how its wood looks. */
export type Room = { west: number; east: number; north: number; south: number; seed: number }
/** `doors[i]` leads from `rooms[i]` to `rooms[i + 1]`. */
export type Maze = { rooms: readonly Room[]; doors: readonly Doorway[]; /** Only a sound, with nothing to see. */ generator: Spot }

const NORTH: Spot = { x: 0, z: -1 }
const [EAST, WEST]: [Spot, Spot] = [{ x: 1, z: 0 }, { x: -1, z: 0 }]
/** The direction to the right of someone facing `x`, `z`. */
export const rightOf = ({ x, z }: Spot): Spot => ({ x: -z, z: x })
const along = (from: Spot, way: Spot, metres: number): Spot => ({ x: from.x + way.x * metres, z: from.z + way.z * metres })

/** The room behind a doorway, with the doorway `left` metres from its left wall. */
const roomBehind = ({ at, way }: Doorway, { wide, deep, left, seed }: { wide: number; deep: number; left: number; seed: number }): Room => {
  const corners = [along(along(at, way, WALL / 2), rightOf(way), -left), along(along(at, way, WALL / 2 + deep), rightOf(way), wide - left)]
  const [xs, zs] = [corners.map(c => c.x), corners.map(c => c.z)]
  return { west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...zs), south: Math.max(...zs), seed }
}

const middle = ({ west, east, north, south }: Room): Spot => ({ x: (west + east) / 2, z: (north + south) / 2 })
/** Metres from the middle of a room to its wall on one side. */
const reach = ({ west, east, north, south }: Room, { x }: Spot) => (x === 0 ? south - north : east - west) / 2

/** Whether a spot is between the walls of a room. */
export const isInside = ({ west, east, north, south }: Room, { x, z }: Spot) => x > west && x < east && z > north && z < south

const isApart = (a: Room, b: Room) => {
  const gap = WALL * 2
  return a.east + gap < b.west || b.east + gap < a.west || a.south + gap < b.north || b.south + gap < a.north
}

const SAMPLES = Array.from({ length: 15 }, (_, i) => (i / 14 - 0.5) * DOOR.width)
/** Whether a straight line goes through all of these doorways. */
const isInLine = (doors: readonly Doorway[]): boolean => {
  const [first, last] = [doors[0]!, doors.at(-1)!]
  const edge = ({ at, way }: Doorway, aside: number) => along(at, rightOf(way), aside)
  return SAMPLES.some(a => SAMPLES.some(b => {
    const [from, to] = [edge(first, a), edge(last, b)]
    return doors.slice(1, -1).every(({ at, way }) => {
      const [before, after] = [from, to].map(p => (p.x - at.x) * way.x + (p.z - at.z) * way.z) as [number, number]
      if (before >= 0 || after <= 0) return false
      const share = before / (before - after)
      const right = rightOf(way)
      return Math.abs((from.x + (to.x - from.x) * share - at.x) * right.x + (from.z + (to.z - from.z) * share - at.z) * right.z) < DOOR.width / 2 + 0.05
    })
  }))
}

const SHEETS = [3, 3, 4, 4, 5] as const
const SHEET = 1.22
const TRIES = 60

/** Most players who take care get this far. */
const NEXT_TO_GENERATOR = { from: 3, to: 12 }
const BEHIND = 0.9

const behindWalls = (rooms: readonly Room[], doors: readonly Doorway[]): Spot[] => rooms.flatMap((room, i) => {
  if (i < NEXT_TO_GENERATOR.from || i > NEXT_TO_GENERATOR.to) return []
  const spots = wallsOf(room, [doors[i - 1], doors[i]]).filter(({ gaps }) => gaps.length === 0)
    .map(({ from, right, out, length }) => along(along(from, right, length / 2), out, BEHIND))
  return spots.filter(({ x, z }) => !rooms.some(({ west, east, north, south }) => isInside({ west: west - 0.4, east: east + 0.4, north: north - 0.4, south: south + 0.4, seed: 0 }, { x, z })))
})

const attempt = (random: Dice): Maze | undefined => {
  const seed = () => random.between(1, 1e6)
  const first: Doorway = { at: { x: 0, z: 0 }, way: NORTH }
  const rooms: Room[] = [roomBehind(first, { wide: SHEET * 3, deep: SHEET * 4, left: SHEET * 1.5, seed: seed() })]
  const doors: Doorway[] = []
  let heading = NORTH
  while (rooms.length < ROOMS) {
    const room = rooms.at(-1)!
    const next = Array.from({ length: TRIES }, () => {
      // The player starts off facing a doorway. The maze never heads south, or straight back the way it came.
      const way = rooms.length === 1 ? NORTH : heading === NORTH ? random.pick([NORTH, EAST, WEST]) : random.pick([NORTH, NORTH, heading])
      const slack = reach(room, rightOf(way)) - DOOR.width / 2 - 0.3
      const door: Doorway = { at: along(along(middle(room), way, reach(room, way) + WALL / 2), rightOf(way), random.between(-slack, slack)), way }
      const [wide, deep] = [SHEET * random.pick(SHEETS), SHEET * random.pick(SHEETS)]
      const edge = DOOR.width / 2 + FLANK
      return { door, room: roomBehind(door, { wide, deep, left: random.between(edge, wide - edge), seed: seed() }) }
    }).find(({ door, room: behind }) => rooms.slice(0, -1).every(other => isApart(other, behind)) && !(doors.length >= IN_SIGHT && isInLine([...doors.slice(-IN_SIGHT), door])))
    if (!next) return undefined
    rooms.push(next.room)
    doors.push(next.door)
    heading = next.door.way
  }
  const [spot, ...spots] = behindWalls(rooms, doors)
  return spot && { rooms, doors, generator: random.pick([spot, ...spots]) }
}

/** A random chain of rooms. The same dice give the same maze. */
export const planMaze = (random: Dice): Maze => {
  for (;;) {
    const maze = attempt(random)
    if (maze) return maze
  }
}

/** How far a spot is through a doorway, from the middle of the wall, and how far to the right of its middle. */
export const through = ({ at, way }: Doorway, { x, z }: Spot): { past: number; aside: number } => {
  const right = rightOf(way)
  return { past: (x - at.x) * way.x + (z - at.z) * way.z, aside: (x - at.x) * right.x + (z - at.z) * right.z }
}

export type Flank = 'left' | 'right'
export const FLANKS = ['left', 'right'] as const
/** Where someone beside the doorway would be, in the room it leads to. */
export const waitingAt = ({ at, way }: Doorway, flank: Flank): Metres => {
  const { x, z } = along(along(at, way, WALL / 2 + WAITING.inside), rightOf(way), (flank === 'right' ? 1 : -1) * (DOOR.width / 2 + WAITING.aside))
  return [x, WAITING.height, z]
}

export type Side = 'north' | 'east' | 'south' | 'west'
export const SIDES = ['north', 'east', 'south', 'west'] as const
const OUT: Record<Side, Spot> = { north: NORTH, east: EAST, south: { x: 0, z: 1 }, west: WEST }
/** One wall of a room, seen from inside it. `from` is its left end, `out` points out of the room, and `gaps` are how far along it the doorways start. */
export type WallPlan = { side: Side; from: Spot; out: Spot; right: Spot; length: number; gaps: readonly number[] }

/** The four walls of a room. `doors` are the ones into and out of it. */
export const wallsOf = (room: Room, doors: readonly (Doorway | undefined)[]): WallPlan[] => SIDES.map(side => {
  const out = OUT[side]
  const right = rightOf(out)
  const half = reach(room, right)
  const from = along(along(middle(room), out, reach(room, out)), right, -half)
  const gaps = doors.flatMap(door => {
    if (!door) return []
    const { x, z } = door.at
    const [away, across] = [(x - from.x) * out.x + (z - from.z) * out.z, (x - from.x) * right.x + (z - from.z) * right.z]
    return Math.abs(away - WALL / 2) < 0.01 && across > 0 && across < half * 2 ? [across - DOOR.width / 2] : []
  })
  return { side, from, out, right, length: half * 2, gaps }
})

/** The stretches of wall beside the doorways. */
export const stretches = ({ length, gaps }: WallPlan): { from: number; to: number }[] => {
  const edges = [0, ...gaps.toSorted((a, b) => a - b).flatMap(gap => [gap, gap + DOOR.width]), length]
  return Array.from({ length: edges.length / 2 }, (_, i) => ({ from: edges[i * 2]!, to: edges[i * 2 + 1]! })).filter(({ from, to }) => to - from > 0.001)
}

/** Everything solid in the maze. */
export const solidsOf = ({ rooms, doors }: Maze): Solid[] => [
  ...rooms.flatMap((room, i) => wallsOf(room, [doors[i - 1], doors[i]]).flatMap((wall): Solid[] => {
    const box = (from: number, to: number, low: number, high: number): Solid => {
      const { x, z } = along(along(wall.from, wall.right, (from + to) / 2), wall.out, WALL / 4)
      const [long, thick] = [to - from, WALL / 2]
      return { centre: [x, (low + high) / 2, z], size: wall.out.x === 0 ? [long, high - low, thick] : [thick, high - low, long] }
    }
    return [...stretches(wall).map(({ from, to }) => box(from - (from === 0 ? WALL / 2 : 0), to + (to === wall.length ? WALL / 2 : 0), 0, HEIGHT)), ...wall.gaps.map(gap => box(gap, gap + DOOR.width, DOOR.height, HEIGHT))]
  })),
  ...rooms.map(({ west, east, north, south }): Solid => ({ centre: [(west + east) / 2, -0.1, (north + south) / 2], size: [east - west + WALL * 2, 0.2, south - north + WALL * 2] })),
  ...rooms.map(({ west, east, north, south }): Solid => ({ centre: [(west + east) / 2, HEIGHT + 0.2, (north + south) / 2], size: [east - west + WALL * 2, 0.1, south - north + WALL * 2] })),
]
