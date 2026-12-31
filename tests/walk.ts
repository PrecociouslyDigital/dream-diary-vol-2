import { Vector3 } from 'three'
import type { Body } from '../src/engine/physics.ts'

const STEP = 1 / 60
export const WALK = 2.6

export type Stop = readonly [x: number, z: number]

/** Walks straight at each stop in turn, and gives up on one that takes too long. Returns the seconds walked. */
export const walk = (body: Body, stops: readonly Stop[]): number => {
  let seconds = 0
  for (const [x, z] of stops) for (let t = 0; t < 25; t += STEP) {
    const way = new Vector3(x - body.feet.x, 0, z - body.feet.z)
    if (way.length() < 0.08) break
    body.walk(way.setLength(WALK), STEP)
    seconds += STEP
  }
  return seconds
}
