import type { Metres } from '../../engine/dream.ts'

/** Measured from the model of the hall. */
export const FLOOR = 0.03
export const INSIDE = { left: -8.33, right: 8.1, back: -14.3, front: 14.4 }
export const TABLE_TOP = 0.8
/** The high table is beyond this, along z. It is the only one with drinking horns. */
export const HIGH_TABLE = -10

/** His table is half as deep as the others, so that the two of them sit close. */
export const HIS_TABLE = { from: 0, to: 5.615, left: -4.63, right: -3.475 }
/** He faces -x, towards the windows. `leans` is how far forward his head is. */
export const HIM = { x: -3.1, z: 1.45, head: 1.17, leans: 0.33 }
/** The player sits by the wall, with him 45 degrees to their left. */
export const PLAYER = { x: -4.85, z: 2.87, eyes: 1.15, turns: 80 }

export type Box = { from: Metres; to: Metres }
/** The other half of his table and the bench on that side, which are cut out of the model. */
export const TAKEN_OUT: Box = { from: [HIS_TABLE.right, 0, HIS_TABLE.from + 0.005], to: [-1.38, 1.3, HIS_TABLE.to - 0.005] }
/** That bench is put back, moved this far towards the table. He sits on it. */
export const BENCH_MOVES = -1.2
/** Where the place settings are removed, around the two of them. */
export const CLEARED: Box = { from: [HIS_TABLE.left, TABLE_TOP - 0.1, HIM.z - 0.9], to: [HIS_TABLE.right, 1.3, PLAYER.z + 1.1] }

const TORCHES: readonly Metres[] = [
  [-7.54, 1.91, -9.61], [-7.54, 1.91, -2.96], [-7.54, 1.91, 7.3], [-7.54, 1.91, 14.02],
  [7.33, 1.91, -9.61], [7.33, 1.91, -2.94], [7.33, 1.91, 7.32], [7.33, 1.91, 14.02],
  [-4.31, 2.22, -13.51], [4.12, 2.22, -13.51],
]
const CHANDELIERS: readonly { z: number }[] = [{ z: -2.96 }, { z: 7.31 }]
const CHANDELIER = { x: -0.105, up: 3.79, radius: 0.92, candles: 8 }
/** The torch and candle flames. */
export const flames: readonly { at: Metres; height: number }[] = [
  ...TORCHES.map(at => ({ at, height: 0.3 })),
  ...CHANDELIERS.flatMap(({ z }) => Array.from({ length: CHANDELIER.candles }, (_, i) => {
    const angle = i / CHANDELIER.candles * Math.PI * 2
    return { at: [CHANDELIER.x + Math.cos(angle) * CHANDELIER.radius, CHANDELIER.up, z + Math.sin(angle) * CHANDELIER.radius] as const, height: 0.17 }
  })),
]
/** The window behind the player. */
export const WINDOW: Metres = [-8.4, 1.95, 2.28]
export const HEARTH: Metres = [7.8, 0.45, 2.27]
