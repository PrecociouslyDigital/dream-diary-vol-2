import type { Metres } from '../../engine/dream.ts'
import type { Placement } from '../../engine/kit.ts'
import type { Solid } from '../../engine/physics.ts'
import { UNIT, type Display, type Face, type Item } from './stock.ts'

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

export const shelves = (...theme: [Item, ...Item[]]): Display => ({ kind: 'shelves', theme })
export const hooks = (...rows: [Item, Item, Item]): Display => ({ kind: 'hooks', rows, deck: ['plushBear', 'plushElephant', 'plushDino', 'plushWhale'] })
export const KITS = hooks('chocolate kit', 'chocolate kit', 'peasCarrot')
export const PEAS = hooks('peasGreen', 'peasGreen', 'peasCarrot')
export const CRISPS = hooks('chipBag', 'peasGreen', 'chipBag')
export const LUCKY = shelves('catGold', 'catWhite', 'catOrange', 'globeSnow', 'liberty', 'pagoda')
export const KNICKKNACKS = shelves('dolls', 'dollRed', 'catPainted', 'globeHouse', 'eiffel', 'torii', 'liberty')
export const SNOW = shelves('globeSnow', 'globeHouse', 'snackTrio', 'dolls')

/** The shelf at the very back. The pan sits on top of it, with its rim just above eye level. */
export const PAN_SHELF = { x: 0.9, z: -11.9, scale: 0.85 }
export const PAN: Metres = [PAN_SHELF.x, UNIT.height * PAN_SHELF.scale + 0.1, PAN_SHELF.z + 0.25]
/** The crate the shopkeeper stands on to reach the pan. */
export const CRATE: Metres = [0.31, 0, -11.2]

/** Each row touches the opposite wall from the last, so the way through weaves between them. */
export const ROWS: readonly { left: number; z: number; front: readonly Display[]; back: readonly Display[] }[] = [
  { left: -1.75, z: -4.1, front: [PEAS, KITS, LUCKY, CRISPS], back: [SNOW, KNICKKNACKS, CRISPS, LUCKY] },
  { left: -1.8, z: -6.5, front: [KNICKKNACKS, CRISPS, SNOW], back: [LUCKY, KITS, PEAS] },
  { left: -0.12, z: -8.8, front: [PEAS, KNICKKNACKS], back: [SNOW, KITS] },
]
export const FACES: readonly Face[] = ROWS.flatMap(({ left, z, front, back }) => front.flatMap((display, i): Face[] => {
  const unit: Placement = { at: [left + (i + 0.5) * UNIT.length, 0, z], turn: [0, 90, 0] }
  return [{ unit, side: -1, display }, { unit, side: 1, display: back[i]! }]
})).concat({ unit: { at: [PAN_SHELF.x, 0, PAN_SHELF.z], turn: [0, 90, 0], scale: PAN_SHELF.scale }, side: -1, display: KNICKKNACKS })

export const COUNTER = { at: [-2.35, 0, -1.9] as Metres, size: [0.6, 0.98, 2.1] as Metres }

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
  { centre: [CRATE[0], 0.3, CRATE[2]], size: [0.36, 0.6, 0.36] },
  { centre: [COUNTER.at[0], COUNTER.size[1] / 2, COUNTER.at[2]], size: COUNTER.size },
]
