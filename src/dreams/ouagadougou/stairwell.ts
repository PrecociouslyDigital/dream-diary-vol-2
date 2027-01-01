import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import type { Metres, Shot } from '../../engine/dream.ts'
import { matrix } from '../../engine/kit.ts'
import type { Solid } from '../../engine/physics.ts'

/** Two flights of stairs side by side, with a landing between them where you turn around. Measured from the middle of the landing's near edge, with both flights running along +z. The lower one is at +x. */
export const STAIRS = { wide: 3, wall: 0.3, run: 6.6, rise: 3.6, steps: 22, deep: 2.6, head: 2.9 } as const
/** The middle of each flight along x. */
export const LOWER = (STAIRS.wall + STAIRS.wide) / 2
export const UPPER = -LOWER
const SIDE = STAIRS.wall / 2 + STAIRS.wide

/** Where a stairwell stands. Two scenes that share one each have it in their own place. `turn` is in degrees. */
export type Stairwell = { at: Metres; turn: number }

/** The stairwell that comes out at `at`, going up or down along `turn` from there. */
export const stairwellBelow = ([x, y, z]: Metres, turn: number): Stairwell => stairwellBy(UPPER, y - STAIRS.rise, [x, z], turn)
export const stairwellAbove = ([x, y, z]: Metres, turn: number): Stairwell => stairwellBy(LOWER, y + STAIRS.rise, [x, z], turn)
const stairwellBy = (flight: number, y: number, [x, z]: readonly [number, number], turn: number): Stairwell => {
  const out = new Vector3(flight, 0, STAIRS.run).applyAxisAngle(new Vector3(0, 1, 0), MathUtils.degToRad(turn))
  return { at: [x - out.x, y, z - out.z], turn }
}

const frame = ({ at, turn }: Stairwell) => matrix({ at, turn: [0, turn, 0] })
/** Where a spot is, measured from a stairwell. */
export const inStairwell = (stairwell: Stairwell, { x, y, z }: { x: number; y: number; z: number }): Vector3 => new Vector3(x, y, z).applyMatrix4(frame(stairwell).invert())

/** The same spot in another scene's copy of the stairwell. */
export const carryOver = (shot: Shot, from: Stairwell, to: Stairwell): Shot => {
  const [x, y, z] = shot.feet
  return { ...shot, feet: inStairwell(from, { x, y, z }).applyMatrix4(frame(to)).toArray(), yaw: shot.yaw + to.turn - from.turn }
}

const placeSolid = (at: Matrix4, { centre, size, turn = [0, 0, 0] }: Solid): Solid => {
  const turned = new Quaternion().setFromRotationMatrix(at).multiply(new Quaternion().setFromEuler(new Euler(...turn.map(MathUtils.degToRad) as [number, number, number])))
  const { x, y, z } = new Euler().setFromQuaternion(turned)
  return { centre: new Vector3(...centre).applyMatrix4(at).toArray(), size, turn: [x, y, z].map(MathUtils.radToDeg) as [number, number, number] }
}

/** Everything in a stairwell that you can bump into. The sides end at the top of the upper flight. */
export const planStairwell = (stairwell: Stairwell): Solid[] => {
  const { wide, wall, run, rise, deep } = STAIRS
  const slope = Math.atan(rise / run)
  const thick = 0.4
  const ramp = (x: number, down: 1 | -1): Solid => ({ centre: [x, -down * rise / 2 - thick / 2 / Math.cos(slope), run / 2], size: [wide, thick, Math.hypot(run, rise)], turn: [down * MathUtils.radToDeg(slope), 0, 0] })
  const upright = (x: number, z0: number, z1: number, thick: number): Solid => ({ centre: [x, 0, (z0 + z1) / 2], size: [thick, rise * 2, z1 - z0] })
  const solids: Solid[] = [
    { centre: [0, -0.5, -deep / 2], size: [SIDE * 2, 1, deep] }, ramp(LOWER, 1), ramp(UPPER, -1),
    upright(SIDE + 0.25, -deep, run, 0.5), upright(-SIDE - 0.25, -deep, run, 0.5), upright(0, 0, run, wall), { centre: [0, 0, -deep - 0.25], size: [SIDE * 2 + 1, rise * 2, 0.5] },
  ]
  return solids.map(solid => placeSolid(frame(stairwell), solid))
}
