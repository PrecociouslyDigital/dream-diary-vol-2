import type { SoundId } from '../../../assets.manifest.ts'
import { STREET } from './block.ts'

const BIRDS = [{ id: 'sparrow', volume: 0.3 }, { id: 'cardinal', volume: 0.16 }, { id: 'blueJay', volume: 0.14 }] as const satisfies readonly { id: SoundId; volume: number }[]
/** Metres up, in the crown of a street tree. */
const PERCH = 5.5
const GAP = { soonest: 5, latest: 13 }

export type Call = { id: SoundId; volume: number; at: { x: number; y: number; z: number } }

/** The birds take turns, and so do the two sides of the street. */
export const birdCall = (turn: number, feet: { x: number; z: number }, ahead: number): Call => {
  const across = (turn % 2 === 0 ? -1 : 1) * (STREET.kerb + 1)
  // The street the player is on is the one they are closer to the middle of.
  const isAlongX = Math.abs(feet.z) < Math.abs(feet.x)
  return { ...BIRDS[turn % BIRDS.length]!, at: isAlongX ? { x: feet.x + ahead, y: PERCH, z: across } : { x: across, y: PERCH, z: feet.z + ahead } }
}

export const birdsong = (between: (low: number, high: number) => number) => {
  let [turn, due] = [0, 3]
  return {
    /** Returns the next call when it is due. */
    update(seconds: number, feet: { x: number; z: number }): Call | undefined {
      due -= seconds
      if (due > 0) return undefined
      due = between(GAP.soonest, GAP.latest)
      return birdCall(turn++, feet, between(-14, 14))
    },
  }
}
