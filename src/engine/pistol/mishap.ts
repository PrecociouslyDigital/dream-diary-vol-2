import type { Vector3 } from 'three'

/** How suddenly the pistol has to stop, along its barrel, in metres a second. */
const SUDDEN = 4
const CHANCE = 0.6

/**
 * Whether a knock sets off a dropped pistol. Landing on its muzzle stops everything but the firing pin, which carries on forwards.
 * A real Glock has a catch that prevents this. `luck` is from 0 up to 1.
 */
export const goesOff = (change: Vector3, ahead: Vector3, luck: number) => -change.dot(ahead) > SUDDEN && luck < CHANCE
