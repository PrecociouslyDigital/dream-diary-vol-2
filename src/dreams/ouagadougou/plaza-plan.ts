import type { Metres } from '../../engine/dream.ts'
import type { Mound, Solid } from '../../engine/physics.ts'
import { OPENS_AT, planStairwell, stairwellBelow, STAIRS } from './stairwell.ts'
import { PLAZA_HEIGHT } from './valley.ts'

/** The café's lower terrace is at the front, by the balustrade. Steps at the right spread out on three sides as they lead down to it from the upper one, which ends in a low stone bench. */
export const LOW = PLAZA_HEIGHT
export const HIGH = PLAZA_HEIGHT + 2.4
export const TERRACE = { left: -15, right: 17, front: -5.6, edge: 0.6, back: 13 } as const
export const STEPS = { from: 7.6, to: 10.8, count: 15, deep: 0.29 } as const
export const BENCH = { tall: 0.45, deep: 0.5 } as const
export const RAIL = { tall: 1, post: 0.56 } as const
export const PERGOLA = { left: -13.8, right: -3.9, front: -5, back: 7, up: 2.9 } as const

/** The stairs from the mall come up through a hole in the upper terrace, towards the view. */
const ARRIVAL = { x: 2, z: 5.5 } as const
export const FROM_MALL = stairwellBelow([ARRIVAL.x, HIGH, ARRIVAL.z], 180)
export const HOLE = { left: ARRIVAL.x - STAIRS.wide / 2, right: ARRIVAL.x + STAIRS.wide / 2, front: ARRIVAL.z, back: ARRIVAL.z + STAIRS.run - OPENS_AT } as const

/** Whether someone is so far down the stairs to the mall that the edge of the terrace hides everything built in the valley from them. The apartments on the cliff are the last to go. */
export const isDownStairs = ({ y, z }: { y: number; z: number }): boolean => z > HOLE.front && y < HIGH - 2.8

export type Run = { from: readonly [x: number, z: number]; to: readonly [x: number, z: number]; y: number }
/** Stretches of balustrade. All of them run along x or z. */
export const rails: readonly Run[] = [
  { from: [TERRACE.left, TERRACE.front], to: [TERRACE.right, TERRACE.front], y: LOW },
  { from: [TERRACE.left, TERRACE.front], to: [TERRACE.left, TERRACE.edge - RAIL.post / 2], y: LOW }, { from: [TERRACE.right, TERRACE.front], to: [TERRACE.right, TERRACE.edge - RAIL.post / 2], y: LOW },
  // On the upper terrace, the first post stands at the end of the bench.
  { from: [TERRACE.left, TERRACE.edge + RAIL.post / 2], to: [TERRACE.left, TERRACE.back], y: HIGH }, { from: [TERRACE.right, TERRACE.edge + RAIL.post / 2], to: [TERRACE.right, TERRACE.back], y: HIGH },
  { from: [HOLE.left - 0.34, HOLE.front + 0.3], to: [HOLE.left - 0.34, HOLE.back + 0.34], y: HIGH }, { from: [HOLE.right + 0.34, HOLE.front + 0.3], to: [HOLE.right + 0.34, HOLE.back + 0.34], y: HIGH }, { from: [HOLE.left - 0.34, HOLE.back + 0.34], to: [HOLE.right + 0.34, HOLE.back + 0.34], y: HIGH },
]
export const benches = [[TERRACE.left + RAIL.post / 2, STEPS.from], [STEPS.to, TERRACE.right - RAIL.post / 2]] as const
export const pillars = [PERGOLA.left, (PERGOLA.left + PERGOLA.right) / 2, PERGOLA.right].flatMap(x => [[x, PERGOLA.front, LOW], [x, PERGOLA.back, HIGH]] as const)

export const tables: readonly { at: Metres; chairs: readonly (readonly [angle: number, out: number])[] }[] = [
  { at: [-1.5, LOW, -4.25], chairs: [[200, 0.72], [75, 0.85]] }, { at: [2.5, LOW, -4.3], chairs: [[-20, 0.75], [120, 0.7], [245, 0.95]] },
  { at: [-4.3, LOW, -1.6], chairs: [[30, 0.7], [170, 0.75]] }, { at: [-9.6, LOW, -1.3], chairs: [[90, 0.75], [-90, 0.72]] }, { at: [-7.2, LOW, -3], chairs: [[10, 0.75], [190, 0.8]] }, { at: [-11, LOW, -3.4], chairs: [[60, 0.75], [240, 0.72]] },
  { at: [7, HIGH, 4], chairs: [[0, 0.75], [180, 0.75]] }, { at: [11.5, HIGH, 5.6], chairs: [[45, 0.75], [200, 0.75], [300, 0.8]] }, { at: [-8, HIGH, 4.4], chairs: [[90, 0.75], [270, 0.75]] }, { at: [8.5, HIGH, 8.6], chairs: [[20, 0.75], [150, 0.8]] },
]

const between = (x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]): Solid => ({ centre: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2], size: [x[1] - x[0], y[1] - y[0], z[1] - z[0]] })

/** Everything on the plaza that the player can bump into. */
export const planPlaza = (): (Solid | Mound)[] => {
  const { left, right, front, edge, back } = TERRACE
  const run = STEPS.count * STEPS.deep
  return [
    between([left - 1, right + 1], [LOW - 1, LOW], [front - 1, edge]), 
    ...([[[left - 1, HOLE.left], [edge, back + 1]], [[HOLE.right, right + 1], [edge, back + 1]], [[HOLE.left, HOLE.right], [edge, HOLE.front]], [[HOLE.left, HOLE.right], [HOLE.back, back + 1]]] as const).map(([x, z]) => between(x, [HIGH - 0.4, HIGH], z)),
    ...planStairwell(FROM_MALL),
    { corners: [[STEPS.from, HIGH, edge], [STEPS.to, HIGH, edge], ...[edge, edge - run].flatMap(z => [STEPS.from - run, STEPS.to + run].map(x => [x, LOW, z] as const))] },
    ...rails.map(({ from, to, y }) => between([from[0] - 0.2, to[0] + 0.2], [y, y + RAIL.tall + 1.5], [from[1] - 0.2, to[1] + 0.2])),
    ...benches.map(([from, to]) => between([from, to], [LOW, HIGH + BENCH.tall], [edge, edge + BENCH.deep])),
    between([left, right], [HIGH, HIGH + 8], [back, back + 1]),
    ...pillars.map(([x, z, y]) => between([x - 0.2, x + 0.2], [y, y + 5], [z - 0.2, z + 0.2])),
    ...tables.map(({ at: [x, y, z] }) => between([x - 0.33, x + 0.33], [y, y + 0.75], [z - 0.33, z + 0.33])),
  ]
}
