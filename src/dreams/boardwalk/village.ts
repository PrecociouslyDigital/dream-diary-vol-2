import pathfinding from 'pathfinding'
import type { Gate, Solid } from '../../engine/physics.ts'
import { DEPTH, furniture, planShops, type Shop } from './shops.ts'

/** The deck runs along z, from `far` to `near`. */
export const DECK = { y: 2, far: -150, near: 110, left: -3, right: 2 }
export const RAILING = 3
export const SHOPFRONT = -4
const BACK = SHOPFRONT - DEPTH

export const shops: readonly Shop[] = planShops(DECK.far, DECK.near)

/** Every shop has one door, two blocks tall, in the middle of its front. */
export type Door = Gate & { x: number; z: number }
export const doors: Door[] = shops.map(({ from, width }) => {
  const z = from + Math.floor(width / 2)
  return { x: SHOPFRONT, z, isOpen: false, solid: { centre: [SHOPFRONT + 0.9, DECK.y + 1, z + 0.5], size: [0.2, 2, 1] } }
})

const furnitureIn = (shop: Shop) => furniture(shop, SHOPFRONT)

const box = (x0: number, x1: number, z0: number, z1: number, height = 4): Solid => ({
  centre: [(x0 + x1) / 2, DECK.y + height / 2, (z0 + z1) / 2], size: [x1 - x0, height, z1 - z0],
})

export const planSolids = (): Solid[] => [
  { centre: [-4, DECK.y - 0.5, (DECK.near + DECK.far) / 2], size: [20, 1, DECK.near - DECK.far] },
  box(RAILING + 0.375, RAILING + 0.625, DECK.far, DECK.near, 1.5),
  box(BACK, BACK + 1, DECK.far, DECK.near), box(BACK, RAILING + 1, DECK.near, DECK.near + 1), box(BACK, RAILING + 1, DECK.far - 1, DECK.far),
  ...shops.flatMap((shop, i): Solid[] => {
    const { from, width } = shop
    const end = from + width
    const door = doors[i]!.z
    return [
      box(SHOPFRONT, SHOPFRONT + 1, from, door), box(SHOPFRONT, SHOPFRONT + 1, door + 1, end),
      box(BACK, SHOPFRONT, from, from + 1), box(BACK, SHOPFRONT, end - 1, end),
      ...furnitureIn(shop).map(({ x, z }) => box(x, x + 1, z, z + 1, x === BACK + 1 ? 2 : 1)),
    ]
  }),
]

export type Cell = { x: number; z: number }

/** Whether there is floor to walk on in a cell. Doors count, open or shut. */
const isFloor = (() => {
  const blocked = new Set(shops.flatMap(furnitureIn).map(({ x, z }) => `${x},${z}`))
  const byRow = new Map(shops.flatMap((shop, i) => Array.from({ length: shop.width }, (_, n) => [shop.from + n, { shop, door: doors[i]!.z }] as const)))
  return ({ x, z }: Cell): boolean => {
    if (z < DECK.far || z >= DECK.near) return false
    if (x >= DECK.left && x <= DECK.right) return true
    if (x > SHOPFRONT || x <= BACK) return false
    const here = byRow.get(z)
    if (!here) return true
    const { shop: { from, width }, door } = here
    return x === SHOPFRONT ? z === door : z > from && z < from + width - 1 && !blocked.has(`${x},${z}`)
  }
})()

const map = new pathfinding.Grid(Array.from({ length: DECK.near - DECK.far }, (_, row) =>
  Array.from({ length: DECK.right - BACK + 1 }, (_, column) => isFloor({ x: BACK + column, z: DECK.far + row }) ? 0 : 1)))
const finder = new pathfinding.AStarFinder({ diagonalMovement: pathfinding.DiagonalMovement.OnlyWhenNoObstacles })

export const cellAt = ({ x, z }: { x: number; z: number }): Cell => ({ x: Math.floor(x), z: Math.floor(z) })

/** The way from one cell to another, including both. It is empty if there is no way. */
export const findPath = (from: Cell, to: Cell): Cell[] => {
  if (!isFloor(from) || !isFloor(to)) return []
  return finder.findPath(from.x - BACK, from.z - DECK.far, to.x - BACK, to.z - DECK.far, map.clone())
    .map(([column, row]) => ({ x: BACK + column!, z: DECK.far + row! }))
}

export const randomFloor = (random: { roll(): number }): Cell => {
  for (;;) {
    const cell = { x: BACK + Math.floor(random.roll() * (DECK.right - BACK + 1)), z: DECK.far + Math.floor(random.roll() * (DECK.near - DECK.far)) }
    if (isFloor(cell)) return cell
  }
}
