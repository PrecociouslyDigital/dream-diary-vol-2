import { MathUtils, Vector3 } from 'three'
import { HER, SEAT, TABLE } from './bar-plan.ts'
import { reachFor, type Reach, type Rig, type Side } from './skeleton.ts'

const at = (x: number, y: number, z: number) => new Vector3(x, y, z)
const radians = MathUtils.degToRad
/** How far her wrists are above the table, so that the lowest part of each hand just touches it. */
const LIFT = { left: 0.0725, right: 0.073 }
/** Her hands lie on the table, one towards the other. */
const HANDS: Record<Side, Reach> = {
  left: { wrist: at(0.12, TABLE.top + LIFT.left, -0.3), bend: at(1, -0.5, -0.5), palm: at(0, -1, 0), way: at(-0.9, 0, 0.38), curl: 10 },
  right: { wrist: at(-0.2, TABLE.top + LIFT.right, -0.31), bend: at(-1, -0.5, -0.5), palm: at(0, -1, 0), way: at(0.34, 0, 0.9), curl: 10 },
}

const wander = (time: number, apart: number) => Math.sin(time * 0.43 + apart) * 0.6 + Math.sin(time * 0.91 + apart * 2.3) * 0.4

/** Poses her at the table for a moment in time. `reading` runs from 0 to 1 as the player leans in over the report, and she leans in to watch. */
export const sitAt = (she: Rig, time: number, reading: number) => {
  const { body, bone } = she
  const lean = wander(time, 2) * 1.2 + reading * 4
  const [nod, look, tilt] = [wander(time, 5) * 1.2 + reading * 15, wander(time, 9) * 2.5, wander(time, 14) * 1.5]
  bone('hips').position.set(0, SEAT + 0.105, HER)
  bone('hips').rotation.x = radians(-4)
  bone('spine').rotation.x = radians(8 + lean * 0.5)
  bone('chest').rotation.x = radians(6 + lean * 0.5 - 1.1 * Math.sin(time * 1.5))
  bone('neck').rotation.set(radians(-4 + nod * 0.4), radians(look * 0.4), radians(tilt * 0.4), 'YXZ')
  bone('head').rotation.set(radians(-4 + nod * 0.6), radians(look * 0.6), radians(tilt * 0.6), 'YXZ')
  for (const [side, out] of [['left', 1], ['right', -1]] as const) {
    bone(`${side} hip`).rotation.set(radians(-80), radians(out * 7), 0, 'YXZ')
    bone(`${side} knee`).rotation.x = radians(84)
  }
  body.updateMatrixWorld(true)
  for (const side of ['left', 'right'] as const) reachFor(she, side, HANDS[side])
}
