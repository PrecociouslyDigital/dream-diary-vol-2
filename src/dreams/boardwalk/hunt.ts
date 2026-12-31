import { type Vector3 } from 'three'
import type { Metres } from '../../engine/dream.ts'
import { cellAt, DECK, doors, findPath, isFloor, type Cell, type Door } from './village.ts'

type Chase = {
  x: number
  z: number
  facing: number
  speed: number
  path: readonly Cell[]
  /** Seconds until he looks for a new way to the player. */
  rethink: number
  opening?: Door
}
type Stride =
  /** Seconds until he gives up walking and runs. */
  | { kind: 'walking'; patience: number }
  | { kind: 'running' }
export type Hunt = { kind: 'not here yet' } | (Stride & Chase)

type Now = { seconds: number; time: number; home: Metres; player: Vector3; pig: Vector3; explored: boolean }

const PACE = { walk: 2.4, run: 4.9, most: 6.4, gain: 0.12 }
/** He starts beyond the fog. */
const [APPEARS, RUNS, PATIENCE] = [66, 27, 14]
const ENDS = [DECK.far + 2, DECK.near - 2] as const
const RETHINK = 0.35

const EXPLORING = { seconds: 26, metresAway: 75, atMost: 55, metresWalked: 9 }
type Wandering = { time: number; metresAway: number; metresWalked: number }
/** How far the player is through looking around, from 0 to 1. Walking away from home fills it sooner. */
export const explored = ({ time, metresAway }: Wandering): number => Math.min(1, Math.max(time / EXPLORING.seconds, metresAway / EXPLORING.metresAway))
/** Whether the pig man should appear. */
export const isTimeForHim = (wandering: Wandering): boolean =>
  explored(wandering) === 1 && wandering.metresWalked > EXPLORING.metresWalked || wandering.time > EXPLORING.atMost

const appear = ({ player, home }: Now): Hunt => {
  const heading = player.z - home[2]
  const ahead = player.z + (heading > 0.5 ? 1 : -1) * APPEARS
  // Someone near the end of the deck has no room ahead of them, so he comes from behind.
  const z = ahead < ENDS[0] || ahead > ENDS[1] ? 2 * player.z - ahead : ahead
  return { kind: 'walking', patience: PATIENCE, x: 0, z, facing: 0, speed: PACE.walk, path: [], rethink: 0 }
}

type Spot = { x: number; z: number }
const SHOULDER = 0.35
/** Whether he could walk straight there, with room for his shoulders. */
export const isClear = (from: Spot, to: Spot): boolean => {
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  if (length < 0.01) return true
  const [ux, uz] = [(to.x - from.x) / length, (to.z - from.z) / length]
  for (let out = 0; out <= length; out += 0.2) for (const side of [-SHOULDER, SHOULDER]) {
    const cell = cellAt({ x: from.x + ux * out - uz * side, z: from.z + uz * out + ux * side })
    if (!isFloor(cell) || doors.some(d => !d.isOpen && d.x === cell.x && d.z === cell.z)) return false
  }
  return true
}

const nextStride = (hunt: Stride, metresAway: number, seconds: number): Stride => {
  if (hunt.kind === 'running' || metresAway < RUNS || hunt.patience <= seconds) return { kind: 'running' }
  return { kind: 'walking', patience: hunt.patience - seconds }
}

const chase = (now: Now, hunt: Stride & Chase): Hunt => {
  const { seconds, player } = now
  const seesYou = isClear(hunt, player)
  const isLost = hunt.path.length === 0
  const rethink = !seesYou && isLost ? 0 : hunt.rethink - seconds
  const path = seesYou ? [] : rethink > 0 ? hunt.path : findPath(cellAt(hunt), cellAt(player)).slice(1)
  const [next, ...later] = path
  const goal = next && later.length > 0 ? { x: next.x + 0.5, z: next.z + 0.5 } : player
  const [dx, dz] = [goal.x - hunt.x, goal.z - hunt.z]
  const gap = Math.hypot(dx, dz)

  const stride = nextStride(hunt, Math.hypot(player.x - hunt.x, player.z - hunt.z), seconds)
  const speed = stride.kind === 'walking' ? PACE.walk : Math.min(PACE.most, Math.max(PACE.run, hunt.speed) + PACE.gain * seconds)
  const step = Math.min(gap, speed * seconds)
  const door = next && doors.find(d => d.x === next.x && d.z === next.z && !d.isOpen)
  const turn = Math.atan2(dx, dz)
  const facing = hunt.facing + Math.atan2(Math.sin(turn - hunt.facing), Math.cos(turn - hunt.facing)) * (1 - Math.exp(-10 * seconds))
  return {
    ...stride, speed, facing,
    x: hunt.x + (gap > 0 ? dx / gap * step : 0),
    z: hunt.z + (gap > 0 ? dz / gap * step : 0),
    path: gap - step < 0.05 ? later : path,
    rethink: rethink > 0 ? rethink : RETHINK,
    ...door && gap < 1.2 ? { opening: door } : {},
  }
}

/** What the pig man does next. He waits until the player has had a look around. */
export const nextHunt = (hunt: Hunt, now: Now): Hunt => {
  if (hunt.kind === 'not here yet') return now.explored ? appear(now) : hunt
  return chase(now, hunt)
}
