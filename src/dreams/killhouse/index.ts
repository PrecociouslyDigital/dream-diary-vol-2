import type { Dream } from '../../engine/dream.ts'
import { PISTOL_SOUNDS } from '../../engine/pistol/pistol.ts'
import { rooms } from './rooms.ts'

/** Ends when the player fires, goes through a doorway without checking both sides, or nearly reaches the last room. */
export const killhouse: Dream = { name: 'killhouse', scenes: [rooms], sounds: [...PISTOL_SOUNDS, 'bodyFalls', 'ventilation', 'generator'] }
