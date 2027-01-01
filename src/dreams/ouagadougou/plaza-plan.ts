import type { Metres } from '../../engine/dream.ts'
import type { Solid } from '../../engine/physics.ts'
import { planStairwell, stairwellBelow, STAIRS } from './stairwell.ts'
import { PLAZA_HEIGHT } from './valley.ts'

/** The café's lower terrace is at the front, by the balustrade. Steps at the right lead down to it from the upper one, which ends in a low stone bench. */
export const LOW = PLAZA_HEIGHT
export const HIGH = PLAZA_HEIGHT + 2.4
export const TERRACE = { left: -15, right: 17, front: -5.6, edge: 0.6, back: 13 } as const
export const STEPS = { from: 7.6, to: 10.8, count: 15, deep: 0.29 } as const
export const BENCH = { tall: 0.45, deep: 0.5 } as const
export const RAIL = { tall: 1, thick: 0.42 } as const
export const PERGOLA = { left: -13.8, right: -3.9, front: -5, back: 7, up: 2.9 } as const

/** The stairs from the mall come up through a hole in the upper terrace, towards the view. */
const ARRIVAL = { x: 2, z: 5.5 } as const
export const FROM_MALL = stairwellBelow([ARRIVAL.x, HIGH, ARRIVAL.z], 180)
export const HOLE = { left: ARRIVAL.x - STAIRS.wide / 2, right: ARRIVAL.x + STAIRS.wide / 2, front: ARRIVAL.z, back: ARRIVAL.z + STAIRS.run * STAIRS.head / STAIRS.rise } as const

export type Run = { from: readonly [x: number, z: number]; to: readonly [x: number, z: number]; y: number }
/** Stretches of balustrade. All of them run along x or z. */
export const rails: readonly Run[] = [
  { from: [TERRACE.left, TERRACE.front], to: [TERRACE.right, TERRACE.front], y: LOW },
  { from: [TERRACE.left, TERRACE.front], to: [TERRACE.left, TERRACE.edge], y: LOW }, { from: [TERRACE.right, TERRACE.front], to: [TERRACE.right, TERRACE.edge], y: LOW },
  { from: [TERRACE.left, TERRACE.edge], to: [TERRACE.left, TERRACE.back], y: HIGH }, { from: [TERRACE.right, TERRACE.edge], to: [TERRACE.right, TERRACE.back], y: HIGH },
  { from: [HOLE.left - 0.24, HOLE.front + 0.3], to: [HOLE.left - 0.24, HOLE.back + 0.24], y: HIGH }, { from: [HOLE.right + 0.24, HOLE.front + 0.3], to: [HOLE.right + 0.24, HOLE.back + 0.24], y: HIGH }, { from: [HOLE.left - 0.24, HOLE.back + 0.24], to: [HOLE.right + 0.24, HOLE.back + 0.24], y: HIGH },
]
export const benches = [[TERRACE.left, STEPS.from], [STEPS.to, TERRACE.right]] as const
export const pillars = [PERGOLA.left, (PERGOLA.left + PERGOLA.right) / 2, PERGOLA.right].flatMap(x => [[x, PERGOLA.front, LOW], [x, PERGOLA.back, HIGH]] as const)

export const tables: readonly { at: Metres; chairs: readonly (readonly [angle: number, out: number])[] }[] = [
  { at: [-1.5, LOW, -4.25], chairs: [[200, 0.72], [75, 0.85]] }, { at: [2.5, LOW, -4.3], chairs: [[-20, 0.75], [120, 0.7], [245, 0.95]] },
  { at: [6.2, LOW, -4.1], chairs: [[30, 0.7], [170, 0.75]] }, { at: [13.6, LOW, -3.1], chairs: [[90, 0.75], [-90, 0.72]] }, { at: [-7.2, LOW, -3], chairs: [[10, 0.75], [190, 0.8]] }, { at: [-11, LOW, -3.4], chairs: [[60, 0.75], [240, 0.72]] },
  { at: [7, HIGH, 4], chairs: [[0, 0.75], [180, 0.75]] }, { at: [11.5, HIGH, 5.6], chairs: [[45, 0.75], [200, 0.75], [300, 0.8]] }, { at: [-8, HIGH, 4.4], chairs: [[90, 0.75], [270, 0.75]] }, { at: [8.5, HIGH, 8.6], chairs: [[20, 0.75], [150, 0.8]] },
]

const between = (x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]): Solid => ({ centre: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2], size: [x[1] - x[0], y[1] - y[0], z[1] - z[0]] })

/** Everything on the plaza that the player can bump into. */
export const planPlaza = (): Solid[] => {
  const { left, right, front, edge, back } = TERRACE
  const [run, rise] = [STEPS.count * STEPS.deep, HIGH - LOW]
  const slope = Math.atan(rise / run)
  const thick = 0.3
  return [
    between([left - 1, right + 1], [LOW - 1, LOW], [front - 1, edge]), 
    ...([[[left - 1, HOLE.left], [edge, back + 1]], [[HOLE.right, right + 1], [edge, back + 1]], [[HOLE.left, HOLE.right], [edge, HOLE.front]], [[HOLE.left, HOLE.right], [HOLE.back, back + 1]]] as const).map(([x, z]) => between(x, [HIGH - 0.4, HIGH], z)),
    ...planStairwell(FROM_MALL),
    { centre: [(STEPS.from + STEPS.to) / 2, LOW + rise / 2 - thick / 2 / Math.cos(slope), edge - run / 2], size: [STEPS.to - STEPS.from, thick, Math.hypot(run, rise)], turn: [-slope * 180 / Math.PI, 0, 0] },
    ...rails.map(({ from, to, y }) => between([from[0] - 0.2, to[0] + 0.2], [y, y + RAIL.tall + 1.5], [from[1] - 0.2, to[1] + 0.2])),
    ...benches.map(([from, to]) => between([from, to], [LOW, HIGH + BENCH.tall], [edge, edge + BENCH.deep])),
    between([left, right], [HIGH, HIGH + 8], [back, back + 1]),
    ...pillars.map(([x, z, y]) => between([x - 0.2, x + 0.2], [y, y + 5], [z - 0.2, z + 0.2])),
    ...tables.map(({ at: [x, y, z] }) => between([x - 0.33, x + 0.33], [y, y + 0.75], [z - 0.33, z + 0.33])),
  ]
}
