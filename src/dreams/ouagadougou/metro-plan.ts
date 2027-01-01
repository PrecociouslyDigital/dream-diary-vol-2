import type { Solid } from '../../engine/physics.ts'
import { planStairwell, stairwellAbove, STAIRS } from './stairwell.ts'

/** The station is one long vault. The train stands along x at `track`, and its doors open towards +z. Everything is in metres, with the platform at height 0. */
export const STATION = { left: -32, right: 24, track: -2.15, edge: -0.5, back: 7.6, far: -5, springing: 3.5, crown: 8.4 } as const
export const CAR = { length: 22.6, inside: 1.42, doors: [-8.315, -2.785, 2.745, 8.255], leaf: 0.57 } as const
/** Going up these leads to the mall. */
export const TO_MALL = stairwellAbove([STATION.right, 0, 4.4], -90)
export const GATES = { x: 18.4, z: [2.25, 6.55] } as const

/** The train comes out of the tunnel at full speed and brakes to a stop. In metres and seconds. */
const [SPEED, BRAKING] = [15, 1.5]
const CRUISES = 3.2
export const STOPS_AT = CRUISES + SPEED / BRAKING
export const DOORS = { open: STOPS_AT + 1.1, take: 1.3 } as const
/** How far the train still has to go. */
export const leftToGo = (clock: number): number => {
  if (clock >= STOPS_AT) return 0
  const braking = Math.max(0, clock - CRUISES)
  return SPEED ** 2 / (2 * BRAKING) + SPEED * (CRUISES - Math.min(clock, CRUISES)) - SPEED * braking + BRAKING * braking ** 2 / 2
}
export const speedAt = (clock: number): number => clock >= STOPS_AT ? 0 : SPEED - BRAKING * Math.max(0, clock - CRUISES)
/** How far the doors are open, from 0 to 1. */
export const doorsAt = (clock: number): number => Math.min(1, Math.max(0, (clock - DOORS.open) / DOORS.take))

const between = (x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]): Solid => ({ centre: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2], size: [x[1] - x[0], y[1] - y[0], z[1] - z[0]] })

/** The closed doors. They stop the player until the train has. */
export const planDoors = (): Solid => between([-CAR.length / 2, CAR.length / 2], [0, 2.5], [STATION.track + CAR.inside, STATION.track + CAR.inside + 0.12])

/** The walls are divided into bays this wide, with a bench and a mosaic in each. */
export const BAY = 8
export const bays = Array.from({ length: 7 }, (_, i) => STATION.left + (i + 0.5) * BAY)
export const benches = bays.slice(0, -1).map(x => [x, 6.7] as const)
/** Everything in the station and the train that you can bump into. */
export const planStation = (): Solid[] => {
  const { left, right, track, edge, back } = STATION
  const half = CAR.length / 2
  const near = track + CAR.inside
  const gaps = [-half, ...CAR.doors.flatMap(x => [x - CAR.leaf, x + CAR.leaf]), half]
  const mouth = [TO_MALL.at[2] + (STAIRS.wall + STAIRS.wide) / 2 - STAIRS.wide / 2, TO_MALL.at[2] + (STAIRS.wall + STAIRS.wide) / 2 + STAIRS.wide / 2] as const
  return [
    between([left, right], [-1, 0], [track - 1.6, back + 1]), between([left, right], [0, 6], [back, back + 1]),
    between([left - 1, left], [0, 6], [-6, back]), between([right, right + 0.5], [0, 6], [-6, mouth[0]]), between([right, right + 0.5], [0, 6], [mouth[1], back + 1]),
    // The train: its far side with the seats along it, its near side between the doors, and its ends.
    between([-half, half], [0, 2.5], [track - CAR.inside - 0.1, track - CAR.inside + 0.5]),
    ...Array.from({ length: gaps.length / 2 }, (_, i) => between([gaps[i * 2]!, gaps[i * 2 + 1]!], [0, 2.5], [near - 0.5, near + 0.12])),
    ...[-1, 1].map(side => between([side * (half - 0.5) - 0.5, side * (half - 0.5) + 0.5], [0, 2.5], [track - 1.6, near + 0.12])),
    // Nobody can fall onto the track past the ends of the train.
    between([left, -half], [0, 3], [edge - 0.3, edge]), between([half, right], [0, 3], [edge - 0.3, edge]),
    ...benches.map(([x, z]) => between([x - 1.3, x + 1.3], [0, 0.45], [z - 0.3, z + 0.3])),
    between([GATES.x - 0.3, GATES.x + 0.3], [0, 2.5], [edge, GATES.z[0]]), between([GATES.x - 0.3, GATES.x + 0.3], [0, 2.5], [GATES.z[1], back]),
    ...gateBodies.map(z => between([GATES.x - 1.04, GATES.x + 1.04], [0, 1.15], [z - 0.14, z + 0.14])),
    ...planStairwell(TO_MALL),
  ]
}
/** The middle of each of the four ticket gates along z. */
export const gateBodies = [2.43, 3.73, 5.07, 6.37] as const
