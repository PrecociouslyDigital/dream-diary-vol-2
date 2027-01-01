import type { Dream } from '../../engine/dream.ts'
import { plaza } from './cafe.ts'
import { ride } from './gondola.ts'
import { mall } from './mall.ts'
import { metro } from './metro.ts'

/** Ends when someone settles down to look at the view. */
export const ouagadougou: Dream = { name: 'ouagadougou', scenes: [metro, mall, plaza], sounds: ['trainArrives', 'trainRide', 'river', 'cityRoar', 'shipHorn'] }
/** The same valley from the river. */
export const gondola: Dream = { name: 'gondola', scenes: [ride], sounds: ['river', 'oars', 'cityRoar', 'shipHorn'] }
