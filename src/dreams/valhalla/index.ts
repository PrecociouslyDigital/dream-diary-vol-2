import type { Dream } from '../../engine/dream.ts'
import { meadHall } from './hall.ts'

/** An old viking sits over a salad in Valhalla. The dream ends soon after his last line. */
export const valhalla: Dream = { name: 'valhalla', scenes: [meadHall], sounds: ['hearth', 'farBattle'] }
