import { Euler, MathUtils, Quaternion, Vector3 } from 'three'

/** Seconds from the tackle until the dream cuts out. */
export const FALL = 2.15
/** Seconds until they hit the ground. */
export const LANDS = 0.62
/** Seconds that the head takes to snap away from the blow. */
const SNAPS = 0.26
/** Seconds until they start turning to look, after lying there for a moment. */
export const TURNS = 1.15
/** How much further than the edge of the view the attacker stays, in radians. This covers the width of a person up close. */
const HIDDEN = 0.5
/** The height of their eyes once they are down, in metres. */
const LYING = 0.24
const SHOVE = 0.35
/** About the least they turn back before the dream cuts out, in radians. */
const LOOKS_ROUND = 1.05
/** How far someone's eyes move sideways when they fall over. */
const TOPPLE = 1.35

export type Tackle = {
  /** Where the player's eyes were. */
  eye: Vector3
  /** In radians, unlike the player's pose. */
  yaw: number
  /** Also in radians. */
  pitch: number
  /** In radians, from leaning. */
  roll: number
  /** Level, and away from whatever hit them. */
  push: Vector3
  /** Metres to the nearest thing in the way of the fall. */
  space: number
  /** Half the width of the view, in radians. */
  halfView: number
  /** The yaw of something they watch as they go down. */
  watching?: number
}

/** The shortest turn from one yaw to another. */
export const turnBetween = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** The way someone would face to look at a spot, as a yaw. */
export const yawTo = (from: Vector3, to: Vector3) => Math.atan2(from.x - to.x, from.z - to.z)

/** The direction of the attacker, as a yaw. */
export const attackerYaw = ({ push }: Tackle) => Math.atan2(push.x, push.z)

/** Where the player's eyes are, this many seconds after the tackle. They go down away from the attacker, and turn to face them without ever getting them in view. */
export const fallen = (tackle: Tackle, seconds: number): { eye: Vector3; turn: Quaternion } => {
  const { eye, yaw, pitch, roll: leaning, push, space, halfView } = tackle
  const drop = Math.min(1, seconds / LANDS) ** 2
  const lean = drop * Math.PI / 2
  const bounce = seconds > LANDS ? Math.sin(Math.min(1, (seconds - LANDS) / 0.16) * Math.PI) * 0.07 : 0
  const across = Math.min(TOPPLE * Math.sin(lean) + SHOVE * Math.min(1, seconds / 0.3), Math.max(0, space))
  const height = MathUtils.lerp(LYING, eye.y, Math.cos(lean)) + bounce

  const ahead = attackerYaw(tackle)
  const from = turnBetween(ahead, yaw)
  const edge = Math.min(halfView + HIDDEN, Math.PI * 0.9)
  const side = Math.sign(from || 1)
  const snapped = Math.min(Math.PI, Math.max(Math.abs(from) + 0.35, edge + LOOKS_ROUND))
  // Counted up to a full turn from the attacker, so that following something behind the player never swings the view across the attacker.
  const followed = tackle.watching === undefined ? snapped
    : MathUtils.clamp(MathUtils.euclideanModulo(turnBetween(ahead, tackle.watching) * side, Math.PI * 2), edge + LOOKS_ROUND * 0.9, Math.PI * 2 - edge)
  const furthest = MathUtils.lerp(snapped, followed, MathUtils.smoothstep(seconds, 0.15, LANDS))
  const away = seconds < SNAPS
    ? MathUtils.lerp(Math.abs(from), furthest, Math.sin(seconds / SNAPS * Math.PI / 2))
    : MathUtils.lerp(furthest, edge, MathUtils.clamp((seconds - TURNS) / (FALL - TURNS), 0, 1) ** 1.6)
  const facing = ahead + side * away

  // Level while they lie there, and then up at whoever is standing over them.
  const tip = MathUtils.lerp(pitch, 0, MathUtils.smoothstep(seconds, 0.05, LANDS)) + 0.25 * MathUtils.smoothstep(seconds, TURNS, FALL)
  const right = new Vector3(Math.cos(facing), 0, -Math.sin(facing))
  const roll = -0.8 * Math.sin(lean) * right.dot(push) + leaning * (1 - MathUtils.smoothstep(seconds, 0, SNAPS))
  return {
    eye: eye.clone().addScaledVector(push, across).setY(height),
    turn: new Quaternion().setFromEuler(new Euler(tip, facing, roll, 'YXZ')),
  }
}
