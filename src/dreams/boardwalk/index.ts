import type { Dream } from '../../engine/dream.ts'
import { boardwalk } from './boardwalk.ts'
import { street } from './street.ts'
import { shop } from './shop.ts'

/** Ends when the pig man touches you. */
export const pigMan: Dream = { name: 'pig man', scenes: [boardwalk], sounds: ['doorOpen', 'doorClose', 'blockHit', 'woodStep'] }
/** Ends when you leave the shop. */
export const souvenirs: Dream = { name: 'souvenirs', scenes: [street, shop], isShared: true, sounds: ['parisNight', 'moped', 'car', 'carHorn', 'churchBell', 'simmer', 'bubbles', 'clatter'] }
