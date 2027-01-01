import type { Dream } from '../../engine/dream.ts'
import { plaza } from './cafe.ts'
import { ride } from './gondola.ts'

/** Ends when someone settles down to look at the view. */
export const ouagadougou: Dream = { name: 'ouagadougou', scenes: [plaza], sounds: [] }
/** The same valley from the river. */
export const gondola: Dream = { name: 'gondola', scenes: [ride], sounds: [] }
