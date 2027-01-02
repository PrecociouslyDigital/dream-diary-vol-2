import { MathUtils } from 'three'
import type { Solid } from '../../engine/physics.ts'
import { planStairwell, stairwellAbove, STAIRS } from './stairwell.ts'

/** The station is one long vault. The train stands along x at `track`, and its doors open towards +z. Everything is in metres, with the platform at height 0. */
export const STATION = { left: -32, right: 24, track: -2.15, edge: -0.43, back: 7.6, far: -5, springing: 3.5, crown: 8.4 } as const
export const CAR = { length: 22.6, inside: 1.42, doors: [-8.315, -2.785, 2.745, 8.255], leaf: 0.57, apart: 23.3 } as const
/** The middle of each car along x. The dream starts in the middle one. The others reach into the tunnels, so the train fills the platform. */
export const cars = [0, -CAR.apart, CAR.apart] as const
export const TO_MALL = stairwellAbove([STATION.right, 0, 4.4], -90)

/** When the reminder comes and goes, in seconds. */
export const REMINDER = { from: 5, to: 12 } as const
/** The train runs through the tunnel at full speed for a while after the reminder has gone, and then brakes to a stop. In metres and seconds. */
const [SPEED, BRAKING] = [15, 1.5]
export const CRUISES = REMINDER.to + 25
export const STOPS_AT = CRUISES + SPEED / BRAKING
export const DOORS = { open: STOPS_AT + 1.1, take: 1.3 } as const
/** How far the train still has to go. */
export const leftToGo = (clock: number): number => {
  if (clock >= STOPS_AT) return 0
  const braking = Math.max(0, clock - CRUISES)
  return SPEED ** 2 / (2 * BRAKING) + SPEED * (CRUISES - Math.min(clock, CRUISES)) - SPEED * braking + BRAKING * braking ** 2 / 2
}
export const speedAt = (clock: number): number => clock >= STOPS_AT ? 0 : SPEED - BRAKING * Math.max(0, clock - CRUISES)
/** Braking as the hand straps feel it, in metres per second squared. It eases in, so it is not quite the slope of `speedAt`. */
export const brakingAt = (clock: number): number => clock >= STOPS_AT ? 0 : BRAKING * MathUtils.smoothstep(clock, CRUISES, CRUISES + 1)
/** Rail joints heard in the `trainRide` recording, as [seconds in, loudness]. */
const CLUNKS = [[4.34, 2.4], [4.59, 2.2], [9.74, 3.7], [9.97, 3.7], [10.5, 2.1], [10.76, 2.1], [12.76, 2.7], [13.01, 3.8], [13.54, 3.3], [13.82, 2.9], [14.96, 2.3], [15.25, 2.3], [16.03, 2.7], [16.32, 2.8], [17.29, 3], [17.88, 3.4], [18.15, 2.9], [18.71, 2.1], [19.01, 2.2], [19.41, 2.9], [19.69, 4.8], [20.29, 4.2], [20.6, 2.3]] as const
/** The total loudness of the clunks between two moments in the recording. The sign is the side the car is thrown to. The recording loops, so `to` can come before `from`. */
export const clunkBetween = (from: number, to: number): number => CLUNKS
  .filter(([at]) => from <= to ? at > from && at <= to : at > from || at <= to)
  .reduce((sum, [at, loud]) => sum + loud * (Math.floor(at * 1.7) % 2 === 0 ? 1 : -1), 0)
/** How far the doors are open, from 0 to 1. */
export const doorsAt = (clock: number): number => Math.min(1, Math.max(0, (clock - DOORS.open) / DOORS.take))

const between = (x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]): Solid => ({ centre: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2], size: [x[1] - x[0], y[1] - y[0], z[1] - z[0]] })

/** The closed doors, which keep the player on the train until they open. */
export const planDoors = (): Solid => between([-CAR.apart - CAR.length / 2, CAR.apart + CAR.length / 2], [0, 2.5], [STATION.track + CAR.inside, STATION.track + CAR.inside + 0.12])

/** The walls are divided into bays this wide, with a bench and a mosaic in each. */
export const BAY = 8
export const bays = Array.from({ length: 7 }, (_, i) => STATION.left + (i + 0.5) * BAY)
export const benches = bays.slice(0, -1).map(x => [x, 6.7] as const)
/** Everything in the station and the train that you can bump into. */
export const planStation = (): Solid[] => {
  const { left, right, track, edge, back } = STATION
  const half = CAR.length / 2
  const near = track + CAR.inside
  const mouth = [TO_MALL.at[2] + (STAIRS.wall + STAIRS.wide) / 2 - STAIRS.wide / 2, TO_MALL.at[2] + (STAIRS.wall + STAIRS.wide) / 2 + STAIRS.wide / 2] as const
  return [
    between([left - 4, right + 12], [-1, 0], [track - 1.6, back + 1]), between([left, right], [0, 6], [back, back + 1]),
    between([left - 1, left], [0, 6], [edge, back]), between([right, right + 0.5], [0, 6], [edge, mouth[0]]), between([right, right + 0.5], [0, 6], [mouth[1], back + 1]),
    // The train: its far side with the seats along it, its near side between the doors, and its ends.
    ...cars.flatMap(middle => {
      const gaps = [-half, ...CAR.doors.flatMap(x => [x - CAR.leaf, x + CAR.leaf]), half].map(x => x + middle)
      return [
        between([middle - half, middle + half], [0, 2.5], [track - CAR.inside - 0.1, track - CAR.inside + 0.5]),
        ...Array.from({ length: gaps.length / 2 }, (_, i) => between([gaps[i * 2]!, gaps[i * 2 + 1]!], [0, 2.5], [near - 0.5, near + 0.12])),
        ...[-1, 1].map(side => between([middle + side * (half - 0.5) - 0.5, middle + side * (half - 0.5) + 0.5], [0, 2.5], [track - 1.6, near + 0.12])),
      ]
    }),
    // What joins the cars.
    ...[-1, 1].map(side => between([side * CAR.apart / 2 - 0.5, side * CAR.apart / 2 + 0.5], [0, 2.5], [track - 1.4, near + 0.12])),
    ...benches.map(([x, z]) => between([x - 1.3, x + 1.3], [0, 0.45], [z - 0.3, z + 0.3])),
    ...planStairwell(TO_MALL),
  ]
}
