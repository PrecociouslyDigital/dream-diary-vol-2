import type { Metres } from '../../engine/dream.ts'
import type { Placement } from '../../engine/kit.ts'
import type { Solid } from '../../engine/physics.ts'
import { SHELVES, UNIT, type Display, type Face, type Item } from './stock.ts'

export const CEILING = 2.75

export type Point = readonly [x: number, z: number]
/** The shop narrows from its front wall to a stub of wall at the far end. */
export const CORNERS = { frontLeft: [-4.7, 0], backLeft: [0.1, -12], backRight: [1.6, -12], frontRight: [4.1, 0] } as const satisfies Record<string, Point>

export type Wall = { from: Point; to: Point }
export const DOOR = { x: 1, width: 0.95, height: 2.1 }
export const LEFT: Wall = { from: CORNERS.frontLeft, to: CORNERS.backLeft }
export const RIGHT: Wall = { from: CORNERS.backRight, to: CORNERS.frontRight }
export const BACK: Wall = { from: CORNERS.backLeft, to: CORNERS.backRight }
export const FRONT_RIGHT: Wall = { from: CORNERS.frontRight, to: [DOOR.x + DOOR.width / 2, 0] }
export const FRONT_LEFT: Wall = { from: [DOOR.x - DOOR.width / 2, 0], to: CORNERS.frontLeft }
export const WALLS = [LEFT, RIGHT, BACK, FRONT_RIGHT, FRONT_LEFT]

export const lengthOf = ({ from, to }: Wall) => Math.hypot(to[0] - from[0], to[1] - from[1])
/** Turns something whose z axis runs along the wall, so that its +x side faces into the shop. */
export const turnOf = ({ from, to }: Wall) => Math.atan2(to[0] - from[0], to[1] - from[1]) * 180 / Math.PI + 180
export const middleOf = ({ from, to }: Wall): Point => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]

export const shelves = (...theme: [Item, ...Item[]]): Extract<Display, { kind: 'shelves' }> => ({ kind: 'shelves', theme })
export const hooks = (...rows: [Item, Item, Item]): Display => ({ kind: 'hooks', rows, deck: ['plushBear', 'plushElephant', 'plushDino', 'plushWhale'] })
export const KITS = hooks('chocolate kit', 'chocolate kit', 'peasCarrot')
export const PEAS = hooks('peasGreen', 'peasGreen', 'peasCarrot')
export const CRISPS = hooks('chipBag', 'peasGreen', 'chipBag')
export const LUCKY = shelves('catGold', 'catWhite', 'catOrange', 'globeSnow', 'liberty', 'pagoda')
export const KNICKKNACKS = shelves('dolls', 'dollRed', 'catPainted', 'globeHouse', 'eiffel', 'torii', 'liberty')
export const SNOW = shelves('globeSnow', 'globeHouse', 'snackTrio', 'dolls')

const BURNER_HEIGHT = 0.1
/** The shelf at the very back. A box lifts it, so that the pan's rim is just above eye level. */
export const PAN_SHELF = { x: 0.9, z: -11.9, scale: 0.85, box: 0.265 }
export const PAN: Metres = [PAN_SHELF.x, PAN_SHELF.box + SHELVES.at(-1)! * PAN_SHELF.scale + BURNER_HEIGHT, PAN_SHELF.z + 0.25]
export const BURNER: Metres = [PAN[0], PAN[1] - BURNER_HEIGHT, PAN[2]]
/** Where the shopkeeper stands to turn the pan. */
export const BESIDE_PAN: Metres = [0.12, 0, -11]

/** Each row touches the opposite wall from the last, so the way through weaves between them. */
export const ROWS: readonly { left: number; z: number; front: readonly Display[]; back: readonly Display[] }[] = [
  { left: -1.75, z: -4.1, front: [PEAS, KITS, LUCKY, CRISPS], back: [SNOW, KNICKKNACKS, CRISPS, LUCKY] },
  { left: -1.8, z: -6.5, front: [KNICKKNACKS, CRISPS, SNOW], back: [LUCKY, KITS, PEAS] },
  { left: -0.12, z: -8.8, front: [PEAS, KNICKKNACKS], back: [SNOW, KITS] },
]
export const FACES: readonly Face[] = ROWS.flatMap(({ left, z, front, back }) => front.flatMap((display, i): Face[] => {
  const unit: Placement = { at: [left + (i + 0.5) * UNIT.length, 0, z], turn: [0, 90, 0] }
  return [{ unit, side: -1, display }, { unit, side: 1, display: back[i]! }]
})).concat({ unit: { at: [PAN_SHELF.x, PAN_SHELF.box, PAN_SHELF.z], turn: [0, 90, 0], scale: PAN_SHELF.scale }, side: -1, display: { kind: 'shelves', theme: KNICKKNACKS.theme, isTopClear: true } })

const crossesRow = ([fromX, fromZ]: Point, [toX, toZ]: Point) => ROWS.some(({ left, z, front }) => {
  const sides = [[left, left + front.length * UNIT.length, fromX, toX - fromX], [z - UNIT.depth, z + UNIT.depth, fromZ, toZ - fromZ]] as const
  let [enters, leaves] = [0, 1]
  for (const [low, high, start, way] of sides) {
    if (way === 0 && (start < low || start > high)) return false
    if (way === 0) continue
    const [a, b] = [(low - start) / way, (high - start) / way]
    enters = Math.max(enters, Math.min(a, b))
    leaves = Math.min(leaves, Math.max(a, b))
  }
  return enters < leaves
})
/** Half a person's width, rounded up. */
const BREADTH = 0.32
/** Whether shelves hide all of a person from `eye`. Only the floor plan is checked, so height is ignored. */
export const isBehindShelves = (eye: Point, [x, z]: Point): boolean =>
  ([[x - BREADTH, z], [x + BREADTH, z], [x, z - BREADTH], [x, z + BREADTH]] as const).every(edge => crossesRow(eye, edge))

/** The counter turns to meet the side wall, so there is no way behind it. */
export const COUNTER = { left: -2.65, right: -2.05, back: -2.95, turnsAt: -2.4, height: 0.98 }
const besideLeftWall = (z: number) => LEFT.from[0] + (LEFT.to[0] - LEFT.from[0]) * z / LEFT.to[1]
export const COUNTER_TOP: readonly Point[] = [
  [COUNTER.right, 0], [COUNTER.right, COUNTER.back], [besideLeftWall(COUNTER.back), COUNTER.back],
  [besideLeftWall(COUNTER.turnsAt), COUNTER.turnsAt], [COUNTER.left, COUNTER.turnsAt], [COUNTER.left, 0],
]

const CARTON: Metres = [0.386, 0.342, 0.516]
export const CARTONS: readonly Placement[] = [
  { at: [3.45, 0, -0.45], turn: [0, 20, 0] }, { at: [3.4, 0.34, -0.45], turn: [0, 65, 0], scale: 0.85 },
  { at: [1.8, 0, -9.75], turn: [0, 5, 0] }, { at: [1.82, 0.34, -9.78], turn: [0, 40, 0], scale: 0.8 },
]
export const GUMBALLS = { at: [3.15, 0, -2.75] as Metres, width: 0.6, height: 1.2 }

export const planSolids = (): Solid[] => [
  { centre: [0, -0.5, 0], size: [60, 1, 60] },
  ...WALLS.map((wall): Solid => {
    const [x, z] = middleOf(wall)
    return { centre: [x, CEILING / 2, z], size: [0.12, CEILING, lengthOf(wall)], turn: [0, turnOf(wall), 0] }
  }),
  ...ROWS.map(({ left, z, front }): Solid => {
    const width = front.length * UNIT.length
    return { centre: [left + width / 2, UNIT.height / 2, z], size: [width, UNIT.height, UNIT.depth * 2] }
  }),
  { centre: [PAN_SHELF.x, UNIT.height / 2, PAN_SHELF.z], size: [UNIT.length, UNIT.height, UNIT.depth * 2 * PAN_SHELF.scale] },
  { centre: [(COUNTER.left + COUNTER.right) / 2, COUNTER.height / 2, COUNTER.back / 2], size: [COUNTER.right - COUNTER.left, COUNTER.height, -COUNTER.back] },
  {
    centre: [(LEFT.from[0] + COUNTER.right) / 2, COUNTER.height / 2, (COUNTER.back + COUNTER.turnsAt) / 2],
    size: [COUNTER.right - LEFT.from[0], COUNTER.height, COUNTER.turnsAt - COUNTER.back],
  },
  ...CARTONS.map(({ at: [x, y, z], turn = [0, 0, 0], scale = 1 }): Solid => ({ centre: [x, y + CARTON[1] * scale / 2, z], size: [CARTON[0] * scale, CARTON[1] * scale, CARTON[2] * scale], turn })),
  { centre: [GUMBALLS.at[0], GUMBALLS.height / 2, GUMBALLS.at[2]], size: [GUMBALLS.width, GUMBALLS.height, GUMBALLS.width] },
]
