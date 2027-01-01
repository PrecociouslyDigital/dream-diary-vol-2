import type { Solid } from '../../engine/physics.ts'
import { planStairwell, stairwellAbove, stairwellBelow, STAIRS } from './stairwell.ts'

/** The mall is one long hall. It is open along `edge`, above the river, and has shops along `front`. Everything is in metres, with the floor at height 0. */
export const MALL = { left: -27, right: 27, edge: 0, front: 11.6, back: 17, bay: 9, ceiling: 7.8, beam: 6.1 } as const
/** An upper floor hangs over the shop fronts. `wide` is the part that sticks out to meet the escalator. */
export const UPSTAIRS = { y: 4.3, thick: 0.5, edge: 8.6, wide: { from: 9.6, to: 14, edge: 5.1 } } as const
export const RAIL = { z: 0.4, tall: 1.05 } as const
export const COLUMN = { z: 1.15, wide: 1.1 } as const
export const columns = Array.from({ length: 7 }, (_, i) => MALL.left + i * MALL.bay)
/** It climbs along x, between `from` and `to`, and is flat at both ends. `tread` is how wide the steps are. */
export const ESCALATOR = { from: 0.764, to: 8.211, ends: [-0.85, 9.55], z: 6.85, wide: 2.72, tread: 1.46, speed: 0.55 } as const
/** How high its steps are at `x`. */
export const climbAt = (x: number): number => Math.min(1, Math.max(0, (x - ESCALATOR.from) / (ESCALATOR.to - ESCALATOR.from))) * UPSTAIRS.y
/** How far the escalator carries someone in `seconds`. It is zero if they aren't on it. */
export const carry = ({ x, y, z }: { x: number; y: number; z: number }, seconds: number): { x: number; y: number } => {
  const { ends, tread, speed } = ESCALATOR
  const isOn = Math.abs(z - ESCALATOR.z) < tread / 2 && x > ends[0] && x < ends[1] && Math.abs(y - climbAt(x)) < 0.4
  if (!isOn) return { x: 0, y: 0 }
  const along = speed * seconds * (x > ESCALATOR.from && x < ESCALATOR.to ? Math.cos(Math.PI / 6) : 1)
  return { x: along, y: climbAt(x + along) - climbAt(x) }
}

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
    between([left, right], [-1, 0], [front, front + SHOP.deep + 1]), between([left, right], [UPSTAIRS.y - 0.3, ceiling], [front, front + 1]), ...shops.filter(({ y }) => y === 0).flatMap(({ x }) => planShop(x)),
    ...endWall(left, -1, doorways[0].z), ...endWall(right, 1, doorways[1].z),
    ...columns.slice(1, -1).map(x => between([x - COLUMN.wide / 2, x + COLUMN.wide / 2], [0, ceiling], [COLUMN.z - COLUMN.wide / 2, COLUMN.z + COLUMN.wide / 2])),
    ...standing(planters, TALL.planter), ...standing(benches, TALL.bench),
    // Upstairs and its glass.
    between([left, right], [y - thick, y], [UPSTAIRS.edge, front]), between([wide.from, wide.to], [y - thick, y], [wide.edge, UPSTAIRS.edge]),
    between([left, wide.from], [y, ceiling], [UPSTAIRS.edge - 0.05, UPSTAIRS.edge + 0.1]), between([wide.to, right], [y, ceiling], [UPSTAIRS.edge - 0.05, UPSTAIRS.edge + 0.1]),
    between([wide.from, wide.to], [y, ceiling], [wide.edge - 0.05, wide.edge + 0.1]), between([wide.to - 0.1, wide.to + 0.05], [y, ceiling], [wide.edge, UPSTAIRS.edge]),
    between([wide.from, wide.from + 0.1], [y, ceiling], [ESCALATOR.z + ESCALATOR.tread / 2, UPSTAIRS.edge]), between([wide.from, wide.from + 0.1], [y, ceiling], [wide.edge, ESCALATOR.z - ESCALATOR.tread / 2]),
    { centre: [(ESCALATOR.from + ESCALATOR.to) / 2, rise / 2 - 0.2 / Math.cos(slope), ESCALATOR.z], size: [Math.hypot(run, rise), 0.4, ESCALATOR.wide], turn: [0, 0, slope * 180 / Math.PI] },
    between([ESCALATOR.to, wide.from], [y - thick, y], [ESCALATOR.z - ESCALATOR.wide / 2, ESCALATOR.z + ESCALATOR.wide / 2]),
    ...[-1, 1].flatMap((side): Solid[] => {
      const [broad, aside] = [(ESCALATOR.wide - ESCALATOR.tread) / 2, ESCALATOR.z + side * (ESCALATOR.wide + ESCALATOR.tread) / 4]
      const across = [aside - broad / 2, aside + broad / 2] as const
      return [
        { centre: [(ESCALATOR.from + ESCALATOR.to) / 2, rise / 2 + 0.5, aside], size: [Math.hypot(run, rise), 1.6, broad], turn: [0, 0, slope * 180 / Math.PI] },
        between([ESCALATOR.ends[0] - 0.6, ESCALATOR.from + 0.3], [0, 1.2], across), between([ESCALATOR.to - 0.3, wide.from + 0.5], [y, y + 1.2], across),
      ]
    }),
    ...planStairwell(FROM_STATION), ...planStairwell(TO_PLAZA),
  ]
}

/** What each shop sells. */
export type Front = 'bags' | 'dresses' | 'scent' | 'shirts' | 'shoes' | 'vases'
/** One shop in each bay, downstairs and up. */
export const shops: readonly { x: number; y: number; sells: Front }[] = ([['bags', 'dresses', 'scent', 'shoes', 'shirts', 'vases'], ['shoes', 'shirts', 'vases', 'bags', 'dresses', 'scent']] as const).flatMap((row, floor) => row.map((sells, i) => ({ x: MALL.left + (i + 0.5) * MALL.bay, y: floor * UPSTAIRS.y, sells })))
/** `door` is half the width of the way in. */
export const SHOP = { wide: 7.6, tall: 3.2, deep: 5, door: 0.95 } as const
/** Furniture in a shop, measured from the middle of its doorway and going in along z. */
export const FURNITURE = { shelf: { deep: 0.4, wide: 6.6 }, table: { at: [0, 2.5], size: [1.9, 0.9], tall: 0.78 }, window: { x: [-2.7, -1.75, 1.75, 2.7], z: 0.85 }, chairs: [[-2.5, 2.9], [2.5, 2.9]] } as const

const planShop = (x: number): Solid[] => {
  const { front } = MALL
  const [half, { shelf, table, window, chairs }] = [SHOP.wide / 2, FURNITURE]
  const [l, r, end] = [x - MALL.bay / 2, x + MALL.bay / 2, front + SHOP.deep]
  return [
    between([l, x - SHOP.door], [0, 4], [front, front + 0.25]), between([x + SHOP.door, r], [0, 4], [front, front + 0.25]), between([x - SHOP.door, x + SHOP.door], [2.5, 4], [front, front + 0.25]),
    between([l, x - half], [0, 4], [front, end]), between([x + half, r], [0, 4], [front, end]), between([l, r], [0, 4], [end - shelf.deep, end + 0.3]),
    between([x - table.size[0] / 2, x + table.size[0] / 2], [0, table.tall], [front + table.at[1] - table.size[1] / 2, front + table.at[1] + table.size[1] / 2]),
    ...[-1, 1].map(side => between([x + side * 2.2 - 0.75, x + side * 2.2 + 0.75], [0, 2], [front, front + window.z + 0.3])),
    ...chairs.map(([cx, cz]) => between([x + cx - 0.4, x + cx + 0.4], [0, 1], [front + cz - 0.4, front + cz + 0.4])),
  ]
}
