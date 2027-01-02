import type { Dream } from '../../engine/dream.ts'
import { PISTOL_SOUNDS } from '../../engine/pistol/pistol.ts'
import { diveBar } from './bar.ts'
import { hallway } from './hallway.ts'

/** A paper target with a knife rushes the player. Ends when they shoot it, or when it reaches them. */
export const secondFloor: Dream = { name: 'second floor', scenes: [hallway], sounds: [...PISTOL_SOUNDS, 'cityRoar', 'targetTurns', 'targetRushes', 'doorFlung'] }
/** The player fills in the report in crayon. Ends when they have signed it. */
export const tradition: Dream = { name: 'tradition', scenes: [diveBar], sounds: ['barMurmur', 'neonBuzz', 'crayonRub', 'crayonDrop'] }
