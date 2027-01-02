import type { dice } from '../../engine/kit.ts'

const GRAVITY = 9.81
/** How far below the bar a strap's weight sits, in metres. */
const WEIGHT_AT = 0.36
const DAMPING = 2.6
/** Makes the lower half of a strap trail behind the upper half. */
const SPRING = { stiff: 320, damping: 11, lag: 4.5 } as const
const STEP = 1 / 120

/** One direction of swing. `angle` is the lean at the bar and `bend` is the extra lean at the bottom, in radians. */
type Swing = { angle: number; speed: number; bend: number; bendSpeed: number }
/** `loose` scales how hard a jolt throws this strap. */
export type Strap = { along: Swing; across: Swing; loose: number; tremble: number; time: number }
/** What the train does to the straps. `braking` is in metres per second squared. `jolt` is a one-off sideways kick, in metres per second. `rumble` is 1 at full speed. */
export type Push = { braking: number; jolt: number; rumble: number }

const still = (): Swing => ({ angle: 0, speed: 0, bend: 0, bendSpeed: 0 })
/** A strap at rest. */
export const hang = (random: ReturnType<typeof dice>): Strap => ({ along: still(), across: still(), loose: random.between(0.75, 1.25), tremble: random.between(0, 100), time: 0 })

const step = (swing: Swing, push: number) => {
  const turning = (push * Math.cos(swing.angle) - GRAVITY * Math.sin(swing.angle)) / WEIGHT_AT - DAMPING * swing.speed
  swing.speed += turning * STEP
  swing.angle += swing.speed * STEP
  swing.bendSpeed += (-SPRING.stiff * swing.bend - SPRING.damping * swing.bendSpeed - turning * SPRING.lag) * STEP
  swing.bend += swing.bendSpeed * STEP
}

/** Moves a strap on by `seconds`. It swings like a stiff pendulum. */
export const swing = (strap: Strap, seconds: number, { braking, jolt, rumble }: Push) => {
  strap.across.speed += jolt * strap.loose / WEIGHT_AT
  strap.along.speed += Math.abs(jolt) * (strap.loose - 1) / WEIGHT_AT
  for (let left = seconds; left > 1e-6; left -= STEP) {
    strap.time += STEP
    const shake = rumble * Math.sin(strap.time * 31 + strap.tremble) * Math.sin(strap.time * 7.3 + strap.tremble * 2)
    step(strap.along, braking + shake * 0.25)
    step(strap.across, shake * 0.4)
  }
}
