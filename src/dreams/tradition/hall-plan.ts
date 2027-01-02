import { MathUtils } from 'three'
import type { Metres } from '../../engine/dream.ts'
import type { Mound, Solid } from '../../engine/physics.ts'

// Every floor of the building is the same. Heights are from the floor of a storey, and distances are in metres.
// The stairs climb towards -z along the left wall. They come out on a landing, and the hall leads from there back to the foot of the next flight.
export const STAIRS = { left: -1.15, right: -0.03, foot: 0, steps: 17, rise: 0.176, tread: 0.27, thick: 0.24 } as const
export const STOREY = STAIRS.steps * STAIRS.rise
/** Where the last riser is. */
export const TOP = STAIRS.foot - (STAIRS.steps - 1) * STAIRS.tread
export const SLAB = 0.3
export const HALL = { left: STAIRS.left, right: 1.2, back: -6.3, front: 2.4, ceiling: STOREY - SLAB } as const
/** The floor is open over the flight below, from the top step to here. */
export const WELL_ENDS = -0.1
export const WALL = 0.16
/** The studio behind the open door. */
export const ROOM = { left: -2.7, right: 1.9, near: HALL.back - WALL, far: -11.5 } as const
/** The open door, seen from the hall. Its hinges are on the right, and it opens into the room. */
export const DOOR = { x: -0.34, wide: 0.956, tall: 2.026, ajar: 31, flung: 104 } as const
export const HINGE = { x: DOOR.x + DOOR.wide / 2, z: HALL.back - 0.06 } as const
export const WINDOW = { x: -0.75, wide: 1.25, sill: 0.72, head: 2.25 } as const
/** Doors that stay shut. `turn` is the way each faces, in degrees. */
export const SHUT: readonly { at: Metres; turn: number }[] = [{ at: [HALL.right, 0, -3.5], turn: -90 }, { at: [HALL.right, 0, 0.7], turn: -90 }]

/** The storeys that exist, by number. The player starts on 0, and the door stands open on 1. */
export const STOREYS = [-1, 0, 1, 2] as const
export const FLOOR = STOREY
export const START = { feet: [-0.55, 0, 1.45] as Metres, yaw: 0, pitch: 14, fov: 64 }
/** Where the target stands until it notices someone. */
export const WAITS = { x: -1.12, z: ROOM.far + 1.15 } as const

/** How far to move someone up or down so that they never leave the second floor, in metres. `hasArrived` is whether they have been there yet. Each storey looks the same, so they can't tell. */
export const lapFrom = (height: number, hasArrived: boolean): number => {
  if (!hasArrived) return height < -0.6 * STOREY ? STOREY : 0
  return height > 1.5 * STOREY ? -STOREY : height < 0.4 * STOREY ? STOREY : 0
}

/** The storey whose open door the player could be looking at. From the stairs above the second floor, they only see the one above it. */
export const facedFrom = (height: number): 1 | 2 => height > 1.15 * STOREY ? 2 : 1

/** How high the stairs are at some point along them. */
export const climbAt = (z: number) => MathUtils.clamp((STAIRS.foot + STAIRS.tread - z) / STAIRS.tread * STAIRS.rise, 0, STOREY)

/** The door as a solid. `open` is in degrees. */
export const doorAt = (open: number): Solid => {
  const angle = MathUtils.degToRad(open)
  const half = DOOR.wide / 2
  return { centre: [HINGE.x - Math.cos(angle) * half, FLOOR + DOOR.tall / 2, HINGE.z - Math.sin(angle) * half], size: [DOOR.wide, DOOR.tall, 0.05], turn: [0, -open, 0] }
}

const box = (from: Metres, to: Metres): Solid => ({ centre: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], size: [to[0] - from[0], to[1] - from[1], to[2] - from[2]] })
/** A solid that slopes up with the stairs. `low` and `high` are its underside and top, measured from the slope. */
const sloped = (left: number, right: number, low: number, high: number): Mound => {
  const foot = STAIRS.foot + STAIRS.tread
  return { corners: [left, right].flatMap(x => [low, high].flatMap((y): Metres[] => [[x, y, foot], [x, STOREY + y, TOP]])) }
}

const storey: readonly (Solid | Mound)[] = (() => {
  const { left, right, back, front } = HALL
  const out = 0.3
  const beside = { left: DOOR.x - DOOR.wide / 2, right: DOOR.x + DOOR.wide / 2 }
  const rail = STAIRS.right
  return [
    box([left - out, -SLAB, back], [right + out, 0, TOP]), box([rail, -SLAB, TOP], [right + out, 0, front]), box([left - out, -SLAB, WELL_ENDS], [rail, 0, front]),
    sloped(left, rail, -STAIRS.thick, 0),
    sloped(rail - 0.03, rail + 0.03, -STAIRS.thick, 1),
    box([rail - 0.03, 0, TOP], [rail + 0.03, 1, -0.6]),
    box([left - out, 0, back], [left, STOREY, front]), box([right, 0, back], [right + out, STOREY, front]), box([left - out, 0, front], [right + out, STOREY, front + out]),
    box([left - out, 0, back - WALL], [beside.left, STOREY, back]), box([beside.right, 0, back - WALL], [right + out, STOREY, back]), box([beside.left, DOOR.tall, back - WALL], [beside.right, STOREY, back]),
    box([ROOM.left - out, -SLAB, ROOM.far - out], [ROOM.right + out, 0, back]), box([ROOM.left - out, 0, ROOM.far - out], [ROOM.right + out, STOREY, ROOM.far]),
    box([ROOM.left - out, 0, ROOM.far], [ROOM.left, STOREY, ROOM.near]), box([ROOM.right, 0, ROOM.far], [ROOM.right + out, STOREY, ROOM.near]),
  ]
})()
const raise = (solid: Solid | Mound, by: number): Solid | Mound => 'corners' in solid
  ? { corners: solid.corners.map(([x, y, z]): Metres => [x, y + by, z]) }
  : { ...solid, centre: [solid.centre[0], solid.centre[1] + by, solid.centre[2]] }
export const solids: readonly (Solid | Mound)[] = [
  ...STOREYS.flatMap(n => storey.map(solid => raise(solid, n * STOREY))),
  // Shut doors fill the doorways of the other storeys.
  ...STOREYS.filter(n => n !== 1).map(n => raise(box([DOOR.x - DOOR.wide / 2, 0, HALL.back - WALL], [DOOR.x + DOOR.wide / 2, DOOR.tall, HALL.back - 0.02]), n * STOREY)),
]
