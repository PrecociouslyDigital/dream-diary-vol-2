import { Euler, MathUtils, Quaternion, Vector3 } from 'three'

/** Seconds from the tackle until the dream cuts out. */
export const FALL = 0.95
const LANDS = 0.6
/** Seconds that the head snaps away from the blow, before it turns to look. */
const SNAPS = 0.26
/** How much further than the edge of the view the attacker stays, in radians. This covers the width of a person up close. */
const HIDDEN = 0.5
/** The height of their eyes once they are down, in metres. */
const LYING = 0.24
const SHOVE = 0.35
/** How far someone's eyes move sideways when they fall over. */
const TOPPLE = 1.35

export type Tackle = {
  /** Where the player's eyes were. */
  eye: Vector3
  /** In radians, unlike the player's pose. */
  yaw: number
  /** Also in radians. */
  pitch: number
  /** Level, and away from whatever hit them. */
  push: Vector3
  /** Metres to the nearest thing in the way of the fall. */
  space: number
  /** Half the width of the view, in radians. */
  halfView: number
}

const turnBetween = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** The direction of the attacker, as a yaw. */
export const attackerYaw = ({ push }: Tackle) => Math.atan2(push.x, push.z)

/** Where the player's eyes are, this many seconds after the tackle. They go down away from the attacker, and turn to face them without ever getting them in view. */
export const fallen = (tackle: Tackle, seconds: number): { eye: Vector3; turn: Quaternion } => {
  const { eye, yaw, pitch, push, space, halfView } = tackle
  const drop = Math.min(1, seconds / LANDS) ** 2
  const lean = drop * Math.PI / 2
  const bounce = seconds > LANDS ? Math.sin(Math.min(1, (seconds - LANDS) / 0.16) * Math.PI) * 0.05 : 0
  const across = Math.min(TOPPLE * Math.sin(lean) + SHOVE * Math.min(1, seconds / 0.3), Math.max(0, space))
  const height = MathUtils.lerp(LYING, eye.y, Math.cos(lean)) + bounce

  const ahead = attackerYaw(tackle)
  const from = turnBetween(ahead, yaw)
  const edge = Math.min(halfView + HIDDEN, Math.PI * 0.9)
  const furthest = Math.min(Math.PI, Math.max(Math.abs(from) + 0.35, edge + 0.6))
  const away = seconds < SNAPS
    ? MathUtils.lerp(Math.abs(from), furthest, Math.sin(seconds / SNAPS * Math.PI / 2))
    : MathUtils.lerp(furthest, edge, Math.min(1, (seconds - SNAPS) / (FALL - SNAPS)) ** 1.7)
  const facing = ahead + Math.sign(from || 1) * away

  const right = new Vector3(Math.cos(facing), 0, -Math.sin(facing))
  const roll = -0.8 * Math.sin(lean) * right.dot(push)
  return {
    eye: eye.clone().addScaledVector(push, across).setY(height),
    turn: new Quaternion().setFromEuler(new Euler(MathUtils.lerp(pitch, 0.22, MathUtils.smoothstep(seconds, 0.05, LANDS)), facing, roll, 'YXZ')),
  }
}
