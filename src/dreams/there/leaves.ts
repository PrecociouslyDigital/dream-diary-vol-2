import { dice } from '../../engine/kit.ts'
import { beds, BLOCK, KERB_HEIGHT, kerbs, TO_FENCE, TO_KERB, type Side } from './block.ts'

/** A fallen leaf, measured from the front of the houses. Turns are in radians. */
export type Leaf = { along: number; out: number; up: number; spin: number; pitch: number; roll: number; size: number }
/** How a leaf is moving, in metres a second. */
type Motion = { along: number; out: number; up: number; twirl: number }
export type Loose = { leaf: Leaf; motion: Motion | undefined }

export type Ground = (along: number, out: number) => number
const FLAT = 0.014

const groundUnder = (lift: Ground, along: number, out: number) => out > TO_KERB ? -KERB_HEIGHT : Math.max(0, lift(along, out))

/** How far the middle of a leaf stays from the middle of a trunk, so that no leaf sticks through one. */
const TRUNK = 0.5
const clearTrees = (side: Side, leaf: { along: number; out: number }) => {
  for (const tree of kerbs[side]!.trees) {
    const [x, z] = [leaf.along - tree.along, leaf.out - tree.out]
    const away = Math.hypot(x, z)
    if (away >= TRUNK) continue
    const push = TRUNK / Math.max(away, 0.01)
    leaf.along = tree.along + (away < 0.01 ? TRUNK : x * push)
    leaf.out = tree.out + z * push
  }
}

type Bunch = { along: number; out: number; long: number; count: number }
/** Bunches of leaves along the gutter. */
const planBunches = (random: ReturnType<typeof dice>): Bunch[] =>
  Array.from({ length: 13 }, () => ({ along: random.between(-BLOCK / 2, BLOCK / 2), out: TO_KERB + 0.24, long: random.between(0.7, 2.6), count: random.between(90, 230) }))

/** Scatters points over a unit square without the clumps that plain random numbers leave. */
const spreadEvenly = (count: number, random: ReturnType<typeof dice>) =>
  Array.from({ length: count }, (_, i) => ({ along: (i + random.roll()) / count, across: (i * 0.618034 + random.between(-0.12, 0.12) + 1) % 1 }))

/** Where the leaves lie along one side of the block before anyone kicks them. */
export const planLeaves = (side: Side, lift: Ground): Leaf[] => {
  const random = dice(700 + side)
  const at = (x: number, z: number, above = 0): Leaf => {
    const spot = { along: x, out: z }
    clearTrees(side, spot)
    return {
      ...spot, up: groundUnder(lift, spot.along, spot.out) + FLAT + above, spin: random.between(0, Math.PI * 2),
      pitch: random.between(-0.14, 0.14) * (1 + above * 14), roll: random.between(-0.14, 0.14) * (1 + above * 14), size: random.between(0.14, 0.32),
    }
  }
  const bell = () => (random.roll() + random.roll() + random.roll()) / 1.5 - 1
  return [
    ...spreadEvenly(270, random).map(({ along, across }) => at((along - 0.5) * (BLOCK + 10), TO_FENCE + across * (TO_KERB - TO_FENCE))),
    ...beds.filter(bed => bed.side === side).flatMap(({ from, to }) => Array.from({ length: 24 }, () => at(random.between(from, to), random.between(0.2, TO_FENCE - 0.1), 0.05))),
    ...planBunches(random).flatMap(({ along, out, long, count }) => Array.from({ length: count }, () => {
      const [x, z] = [bell() * long, Math.abs(bell()) * 0.32]
      return at(along + x, out - 0.14 + z, 0.06 * Math.exp(-((x / long) ** 2) * 3 - (z / 0.3) ** 2) * random.roll())
    })),
  ]
}

/** How close a foot has to come to move a leaf. */
const REACH = 0.44
const AIR = { drag: 2.4, gravity: 3.6, fall: 1.1 }

/** Kicks the leaves near someone's feet, and moves the ones already in the air. Returns which leaves moved, and how many were kicked. */
export const stir = (side: Side, leaves: readonly Loose[], feet: { along: number; out: number; up: number }, stride: { along: number; out: number }, seconds: number, lift: Ground, roll: () => number): { moved: number[]; kicked: number } => {
  const speed = Math.hypot(stride.along, stride.out)
  const moved: number[] = []
  let kicked = 0
  leaves.forEach((loose, i) => {
    const { leaf } = loose
    const [x, z] = [leaf.along - feet.along, leaf.out - feet.out]
    const away = Math.hypot(x, z)
    if (speed > 0.4 && away < REACH && leaf.up - feet.up < 0.45 && !loose.motion) {
      const force = speed * (1.15 - away / REACH) * (0.45 + roll() * 0.6)
      loose.motion = {
        along: (x / (away || 1) * 0.65 + stride.along / speed * 0.6) * force, out: (z / (away || 1) * 0.65 + stride.out / speed * 0.6) * force,
        up: 0.35 + roll() * 0.4 * speed, twirl: (roll() - 0.5) * 14,
      }
      kicked++
    }
    const { motion } = loose
    if (!motion) return
    const slow = Math.exp(-AIR.drag * seconds)
    motion.along *= slow
    motion.out *= slow
    motion.up = Math.max(-AIR.fall, motion.up - AIR.gravity * seconds)
    leaf.along += motion.along * seconds
    leaf.out += motion.out * seconds
    leaf.up += motion.up * seconds
    clearTrees(side, leaf)
    leaf.spin += motion.twirl * seconds
    leaf.pitch += motion.twirl * seconds * 0.5
    const floor = groundUnder(lift, leaf.along, leaf.out) + FLAT
    if (leaf.up <= floor && motion.up < 0) {
      leaf.up = floor + roll() * 0.012
      leaf.pitch = (roll() - 0.5) * 0.25
      leaf.roll = (roll() - 0.5) * 0.25
      loose.motion = undefined
    }
    moved.push(i)
  })
  return { moved, kicked }
}
