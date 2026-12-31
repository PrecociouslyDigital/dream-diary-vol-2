import { Vector3 } from 'three'
import type { Body } from '../src/engine/physics.ts'

const STEP = 1 / 60
const WALK = 2.6

export type Stop = readonly [x: number, z: number]

/** Walks straight at each stop in turn, and gives up on one after ten seconds. */
export const walk = (body: Body, stops: readonly Stop[]) => {
  for (const [x, z] of stops) for (let t = 0; t < 10; t += STEP) {
    const way = new Vector3(x - body.feet.x, 0, z - body.feet.z)
    if (way.length() < 0.08) break
    body.walk(way.setLength(WALK), STEP)
  }
}
