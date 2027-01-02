import { Vector3 } from 'three'

// Metres from the grip of the pistol, which points along -z.

export const FULL = 17
export const MUZZLE = new Vector3(0, 0.0294, -0.135)
/** The height of the sights, and how far behind the grip the rear one is. */
export const SIGHTS = new Vector3(0, 0.0443, 0.04)
/** The middle of the magazine when it is in the grip. */
export const SEATED = new Vector3(0, -0.0362, 0.0143)
/** Where the spent case comes out. */
export const PORT = new Vector3(0.013, 0.032, -0.03)
