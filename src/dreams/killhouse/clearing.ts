import { Vector3 } from 'three'
import { DOOR, FLANKS, isInside, LAST_ENTERED, rightOf, through, waitingAt, WALL, type Flank, type Maze, type Spot } from './plan.ts'

/** How close to the middle of the view counts as looking at something, in radians. */
const LOOKED = 0.6
/** How far to either side still counts as facing straight through a doorway, in radians. */
const STRAIGHT = 3 * Math.PI / 180
/** Metres past the wall before someone is through a doorway. They can stop in it and look both ways. */
const THROUGH = 0.3

/** `room` is the furthest room the player has reached. `seen` is what they have looked at beside its way out. */
export type Clearing = { room: number; seen: Readonly<Record<Flank, boolean>> }
export const ARRIVED: Clearing = { room: 0, seen: { left: false, right: false } }

export type Eye = { at: Vector3; looking: Vector3 }

/** Whether one spot can be seen from another through the doorway. `from` is before or in the doorway, and `to` is past it. */
const isOpenBetween = (door: Maze['doors'][number], from: Spot, to: Spot) => {
  const [a, b] = [through(door, from), through(door, to)]
  return [-WALL / 2, WALL / 2].every(face => a.past >= face || Math.abs(a.aside + (b.aside - a.aside) * (face - a.past) / (b.past - a.past)) < DOOR.width / 2)
}

const sees = ({ at, looking }: Eye, door: Maze['doors'][number], flank: Flank): boolean => {
  const spot = new Vector3(...waitingAt(door, flank))
  return looking.angleTo(spot.clone().sub(at)) < LOOKED && isOpenBetween(door, at, spot)
}

/** The side they are turned away from. If they face straight through the doorway, `luck` picks one. */
const behindThem = ({ way }: Maze['doors'][number], { looking }: Eye, luck: number): Flank => {
  const right = rightOf(way)
  const turned = Math.atan2(looking.x * right.x + looking.z * right.z, looking.x * way.x + looking.z * way.z)
  return (Math.abs(turned) < STRAIGHT ? luck < 0.5 : turned > 0) ? 'left' : 'right'
}

export type Outcome = { kind: 'clearing'; clearing: Clearing } | { kind: 'tackled'; from: Flank; room: number } | { kind: 'over' }

/** Watches the player at the next doorway. Something tackles them if they go through without checking both sides of it. Call it every frame with the last `clearing`. `luck` is from 0 up to 1. */
export const clear = ({ room, seen }: Clearing, { rooms, doors }: Maze, eye: Eye, feet: Spot, luck: number): Outcome => {
  const door = doors[room]!
  const { past, aside } = through(door, feet)
  // Leaning can put their eyes in the doorway before their feet.
  const isNear = isInside(rooms[room]!, eye.at) || Math.max(past, through(door, eye.at).past) > -WALL / 2
  const now = { left: seen.left || (isNear && sees(eye, door, 'left')), right: seen.right || (isNear && sees(eye, door, 'right')) }
  const isThrough = past > WALL / 2 + THROUGH && past < 2 && Math.abs(aside) < DOOR.width
  if (!isThrough) return { kind: 'clearing', clearing: { room, seen: now } }
  const missed = FLANKS.filter(flank => !now[flank])
  const from = missed.length === 2 ? behindThem(door, eye, luck) : missed[0]
  if (from) return { kind: 'tackled', from, room: room + 1 }
  return room + 1 >= LAST_ENTERED ? { kind: 'over' } : { kind: 'clearing', clearing: { ...ARRIVED, room: room + 1 } }
}
