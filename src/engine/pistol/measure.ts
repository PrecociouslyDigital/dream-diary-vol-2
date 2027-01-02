import { Vector3 } from 'three'
import type { Solid } from '../physics.ts'

// Metres from the grip of the pistol, which points along -z.

export const FULL = 17
export const MUZZLE = new Vector3(0, 0.0294, -0.135)
/** The height of the sights, and how far behind the grip the rear one is. */
export const SIGHTS = new Vector3(0, 0.0443, 0.04)
/** The middle of the magazine when it is in the grip. */
export const SEATED = new Vector3(0, -0.0362, 0.0143)
/** The pistol as a few boxes, for when it falls: the slide, the trigger guard and the grip. */
export const PISTOL_BOXES: readonly Solid[] = [
  { centre: [0, 0.02, -0.042], size: [0.026, 0.04, 0.184] },
  { centre: [0, -0.01, -0.032], size: [0.02, 0.024, 0.06] },
  { centre: [0, -0.042, 0.034], size: [0.03, 0.1, 0.055], turn: [-15, 0, 0] },
]
/** The same for the magazine, from its own middle. */
export const MAGAZINE_BOXES: readonly Solid[] = [{ centre: [0, 0, 0], size: [0.024, 0.118, 0.034], turn: [-18, 0, 0] }]
/** Where the spent case comes out. */
export const PORT = new Vector3(0.013, 0.032, -0.03)
