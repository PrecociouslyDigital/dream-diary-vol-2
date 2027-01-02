import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import { MUZZLE, SEATED, SIGHTS } from './measure.ts'

/** A position in metres, and a rotation. */
export type Pose = { at: Vector3; turn: Quaternion }

/** Degrees of `up` raise the muzzle, `left` swing it left, and `tilt` lean the top of the pistol left. */
const pose = (at: readonly [number, number, number], { up = 0, left = 0, tilt = 0 }): Pose => ({
  at: new Vector3(...at), turn: new Quaternion().setFromEuler(new Euler(...[up, left, tilt].map(MathUtils.degToRad) as [number, number, number], 'YXZ')),
})

const READY = pose([0.1, -0.125, -0.36], { up: 1, left: 2.5 })
const AIMED = pose([0, -SIGHTS.y, -0.36], {})
/** Muzzle up and across, out of the way of the magazine. */
const ASIDE = pose([0.145, -0.07, -0.4], { up: 30, left: 52, tilt: -6 })
/** Tipped back, to look down into the ejection port. */
const OPEN = pose([0.035, -0.085, -0.27], { up: 24, left: 16, tilt: 32 })
/** Upright on the left, turned to show the rounds at the top and through the holes in its back. */
const MAGAZINE = pose([-0.1, -0.035, -0.31], { up: 38, left: -22, tilt: -9 })

/** The way the magazine slides out of the grip. */
const SLIDES_OUT = new Vector3(0, -1, 0.32).normalize().multiplyScalar(0.135)
/** The share of the movement that is spent leaving the grip. */
const LEAVES = 0.45

const blend = (a: Pose, b: Pose, share: number): Pose => ({ at: a.at.clone().lerp(b.at, share), turn: a.turn.clone().slerp(b.turn, share) })
const ease = (share: number) => MathUtils.smootherstep(share, 0, 1)

/** Where the pistol is held, relative to the eye, which looks along -z. `aim`, `out` (of the magazine) and `peek` (press check) run from 0 to 1. */
export const holdAt = ({ aim, out, peek }: { aim: number; out: number; peek: number }): Pose =>
  blend(blend(blend(READY, AIMED, ease(aim)), ASIDE, ease(Math.min(1, out * 1.3))), OPEN, ease(peek))

/** Takes a pose that is relative to `outer` into the space that `outer` is in. */
export const within = (outer: Pose, inner: Pose): Pose => ({ at: inner.at.clone().applyQuaternion(outer.turn).add(outer.at), turn: outer.turn.clone().multiply(inner.turn) })

/** Where the magazine is, given where the pistol is. Both poses are relative to the eye. */
export const magazineAt = (pistol: Pose, out: number): Pose => {
  const slid = within(pistol, { at: SEATED.clone().addScaledVector(SLIDES_OUT, ease(Math.min(1, out / LEAVES))), turn: new Quaternion() })
  return blend(slid, MAGAZINE, ease(Math.max(0, (out - LEAVES) / (1 - LEAVES))))
}

/** Half the thickness of the slide, with a little to spare. */
const ROUND = 0.022
/** Enough to stand the pistol upright when the player is looking down. */
const STEEPEST = MathUtils.degToRad(152)
const STEPS = 38

type Clearance = (from: Vector3, to: Vector3, radius: number) => number
/** Keeps a pistol out of the walls, in world space. `at` pulls the grip back towards the body, and `lift` is how far to raise the muzzle, for `lifted`. */
export const makeRoom = ({ at, turn }: Pose, eye: Vector3, sideways: Vector3, clearance: Clearance): { at: Vector3; lift: number } => {
  const chest = eye.clone().setY(at.y)
  const reach = at.clone().sub(chest)
  const grip = chest.clone().addScaledVector(reach, clearance(chest, at, 0.04) / reach.length())
  const isClear = (lift: number) => {
    const { at: muzzle, turn: raised } = lifted({ at: grip, turn }, sideways, lift)
    const end = MUZZLE.clone().applyQuaternion(raised).add(muzzle)
    return clearance(grip, end, ROUND) >= grip.distanceTo(end) - 1e-4
  }
  const steps = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS * STEEPEST)
  return { at: grip, lift: steps.find(isClear) ?? STEEPEST }
}

/** Raises the muzzle by an angle in radians, turning the pistol about its grip. */
export const lifted = ({ at, turn }: Pose, sideways: Vector3, lift: number): Pose => ({ at, turn: new Quaternion().setFromAxisAngle(sideways, lift).multiply(turn) })
