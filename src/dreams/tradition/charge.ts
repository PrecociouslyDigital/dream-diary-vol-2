import { match } from 'ts-pattern'
import { MathUtils } from 'three'
import { DOOR, HALL, WAITS } from './hall-plan.ts'

/** Seconds that someone can look at it before it notices. */
const NOTICES = 0.9
/** Seconds to spin round, and then to stand there. */
const TURNS = 0.22
const STARES = 0.5
/** How fast it gets going, in metres per second per second, and the most it reaches. */
const RUSH = { gain: 9, most: 5.2 }
/** It touches the player when their middles are this many metres apart. */
const TOUCHES = 0.72
/** Someone who waits this close to the door for this long is noticed even if they never look inside. */
const LURKING = { metres: 1.3, seconds: 4 }
/** How far it is turned away from the door at first, in degrees. */
export const TURNED_AWAY = 152

type Spot = { x: number; z: number }
export type Charge =
  | { kind: 'waiting'; seen: number; lurked: number }
  | { kind: 'turning' | 'staring'; for: number }
  | ({ kind: 'rushing'; speed: number; for: number } & Spot)
  | { kind: 'touching' }
export const WAITING: Charge = { kind: 'waiting', seen: 0, lurked: 0 }

type Now = { seconds: number; player: Spot; /** The player is on its floor. */ isLevel: boolean; /** The player can see it, and is looking its way. */ isSeen: boolean; /** The player has fired. */ isAlarmed: boolean }

/** Where the target is at some point in its charge. */
export const spotOf = (charge: Charge): Spot => charge.kind === 'rushing' ? { x: charge.x, z: charge.z } : WAITS

const rush = (charge: Charge & { kind: 'rushing' }, { seconds, player }: Now): Charge => {
  // It makes for the doorway first, and then for the player.
  const isInside = charge.z < HALL.back - 0.35
  const goal = isInside ? { x: DOOR.x, z: HALL.back } : player
  const speed = Math.min(RUSH.most, charge.speed + RUSH.gain * seconds)
  const [dx, dz] = [goal.x - charge.x, goal.z - charge.z]
  const far = Math.hypot(dx, dz)
  const step = Math.min(far, speed * seconds)
  const at = far > 0 ? { x: charge.x + dx / far * step, z: charge.z + dz / far * step } : spotOf(charge)
  return Math.hypot(player.x - at.x, player.z - at.z) < TOUCHES ? { kind: 'touching' } : { ...charge, ...at, speed, for: charge.for + seconds }
}

/** What the target does next. */
export const advance = (charge: Charge, now: Now): Charge => match(charge)
  .returnType<Charge>()
  .with({ kind: 'waiting' }, ({ seen, lurked }) => {
    const isNear = now.isLevel && now.player.z - HALL.back < LURKING.metres && Math.abs(now.player.x - DOOR.x) < LURKING.metres
    const next = { seen: now.isSeen ? seen + now.seconds : Math.max(0, seen - now.seconds), lurked: isNear ? lurked + now.seconds : 0 }
    return now.isAlarmed || next.seen >= NOTICES || next.lurked >= LURKING.seconds ? { kind: 'turning', for: 0 } : { kind: 'waiting', ...next }
  })
  .with({ kind: 'turning' }, charge => charge.for >= TURNS ? { kind: 'staring', for: 0 } : { ...charge, for: charge.for + now.seconds })
  .with({ kind: 'staring' }, charge => charge.for >= STARES ? { kind: 'rushing', speed: 0, for: 0, ...WAITS } : { ...charge, for: charge.for + now.seconds })
  .with({ kind: 'rushing' }, charge => rush(charge, now))
  .with({ kind: 'touching' }, charge => charge)
  .exhaustive()

/** How far it still has to turn to face the player, in degrees. */
export const turnedAway = (charge: Charge): number => match(charge)
  .with({ kind: 'waiting' }, () => TURNED_AWAY)
  .with({ kind: 'turning' }, charge => TURNED_AWAY * (1 - MathUtils.smoothstep(charge.for, 0, TURNS)))
  .otherwise(() => 0)
