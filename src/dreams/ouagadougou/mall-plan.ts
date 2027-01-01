import type { Metres } from '../../engine/dream.ts'
import type { Solid } from '../../engine/physics.ts'
import { planStairwell, stairwellAbove, stairwellBelow, STAIRS } from './stairwell.ts'

/** The mall is one long hall. It is open along `edge`, above the river, and has shops along `front`. Everything is in metres, with the floor at height 0. */
export const MALL = { left: -27, right: 27, edge: 0, front: 11.6, back: 17, bay: 9, ceiling: 7.8, beam: 6.1 } as const
/** An upper floor hangs over the shop fronts. `wide` is the part that sticks out to meet the escalator. */
export const UPSTAIRS = { y: 4.3, thick: 0.5, edge: 8.6, wide: { from: 9.6, to: 14, edge: 5.1 } } as const
export const RAIL = { z: 0.4, tall: 1.05 } as const
export const COLUMN = { z: 1.15, wide: 1.1 } as const
export const columns = Array.from({ length: 7 }, (_, i) => MALL.left + i * MALL.bay)
/** It runs up along x. */
export const ESCALATOR = { from: -1.2, to: 10.2, z: 6.85, wide: 2.5 } as const

/** You come in from the station at the left end, and leave for the plaza at the right end. */
export const FROM_STATION = stairwellBelow([MALL.left, 0, 4.5], 90)
export const TO_PLAZA = stairwellAbove([MALL.right, 0, 5], -90)
export const doorways = [{ x: MALL.left, z: 4.5 }, { x: MALL.right, z: 5 }] as const

/** Long marble boxes of plants. */
export const planters: readonly { at: readonly [x: number, z: number]; size: readonly [x: number, z: number] }[] = [
  { at: [-22.5, 7.6], size: [3.6, 1.3] }, { at: [-5.8, 9.2], size: [3.2, 1.2] }, { at: [18.8, 7.4], size: [3.8, 1.4] }, { at: [4.5, 2.2], size: [4.4, 1.1] },
]
export const benches: readonly { at: readonly [x: number, z: number]; size: readonly [x: number, z: number] }[] = [
  { at: [-17, 8.4], size: [2.4, 0.7] }, { at: [-10.8, 8.4], size: [2.4, 0.7] }, { at: [14.5, 3.4], size: [2.4, 0.7] },
]
export const TALL = { planter: 0.62, bench: 0.44 } as const

const between = (x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]): Solid => ({ centre: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2], size: [x[1] - x[0], y[1] - y[0], z[1] - z[0]] })
const standing = (things: typeof planters, tall: number) => things.map(({ at: [x, z], size: [w, d] }) => between([x - w / 2, x + w / 2], [0, tall], [z - d / 2, z + d / 2]))

/** The bars across the stairs back down to the station. Measured along the flight, from the landing. */
export const GRILLE = 1.6

/** Everything in the mall that you can bump into. */
export const planMall = (): Solid[] => {
  const { left, right, edge, front, ceiling } = MALL
  const { y, thick, wide } = UPSTAIRS
  const [run, rise] = [ESCALATOR.to - ESCALATOR.from, UPSTAIRS.y]
  const slope = Math.atan(rise / run)
  const half = STAIRS.wide / 2
  const endWall = (x: number, side: -1 | 1, z: number): Solid[] => {
    const across: [number, number] = side < 0 ? [x - 0.5, x] : [x, x + 0.5]
    return [between(across, [0, ceiling], [edge - 1, z - half]), between(across, [0, ceiling], [z + half, front + 1]), between(across, [STAIRS.head, ceiling], [z - half, z + half])]
  }
  return [
    between([left, right], [-1, 0], [edge - 1, front + 1]),
    between([left - 1, right + 1], [0, ceiling], [RAIL.z - 0.3, RAIL.z + 0.05]),
    between([left, right], [0, ceiling], [front, front + 1]),
    ...endWall(left, -1, doorways[0].z), ...endWall(right, 1, doorways[1].z),
    ...columns.slice(1, -1).map(x => between([x - COLUMN.wide / 2, x + COLUMN.wide / 2], [0, ceiling], [COLUMN.z - COLUMN.wide / 2, COLUMN.z + COLUMN.wide / 2])),
    ...standing(planters, TALL.planter), ...standing(benches, TALL.bench),
    // Upstairs and its glass.
    between([left, right], [y - thick, y], [UPSTAIRS.edge, front]), between([wide.from, wide.to], [y - thick, y], [wide.edge, UPSTAIRS.edge]),
    between([left, wide.from], [y, ceiling], [UPSTAIRS.edge - 0.05, UPSTAIRS.edge + 0.1]), between([wide.to, right], [y, ceiling], [UPSTAIRS.edge - 0.05, UPSTAIRS.edge + 0.1]),
    between([wide.from, wide.to], [y, ceiling], [wide.edge - 0.05, wide.edge + 0.1]), between([wide.to - 0.1, wide.to + 0.05], [y, ceiling], [wide.edge, UPSTAIRS.edge]),
    between([wide.from, wide.from + 0.1], [y, ceiling], [ESCALATOR.z + 1, UPSTAIRS.edge]),
    { centre: [(ESCALATOR.from + ESCALATOR.to) / 2, rise / 2 - 0.2 / Math.cos(slope), ESCALATOR.z], size: [Math.hypot(run, rise), 0.4, ESCALATOR.wide], turn: [0, 0, slope * 180 / Math.PI] },
    ...[-1, 1].map((side): Solid => ({ centre: [(ESCALATOR.from + ESCALATOR.to) / 2, rise / 2 + 0.5, ESCALATOR.z + side * (ESCALATOR.wide / 2 - 0.15)], size: [Math.hypot(run, rise), 1.6, 0.3], turn: [0, 0, slope * 180 / Math.PI] })),
    ...planStairwell(FROM_STATION), ...planStairwell(TO_PLAZA),
    grille(),
  ]
}

/** Nobody goes back to the station. */
const grille = (): Solid => {
  const { at: [x, y, z] } = FROM_STATION
  return { centre: [x + GRILLE, y, z - (STAIRS.wall + STAIRS.wide) / 2], size: [0.1, 6, STAIRS.wide] }
}

export type Front = 'dresses' | 'bags' | 'shutter' | 'empty' | 'bare'
export const fronts: readonly { x: number; front: Front }[] = (['bags', 'dresses', 'empty', 'shutter', 'dresses', 'bare'] as const).map((front, i) => ({ x: MALL.left + (i + 0.5) * MALL.bay, front }))
export const SHOP = { wide: 7.6, tall: 3.4 } as const
export const ARRIVING: Metres = [MALL.left + 0.5, 0, 4.5]
