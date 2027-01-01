import pathfinding from 'pathfinding'
import type { Gate, Solid } from '../../engine/physics.ts'
import { awningSteps, DEPTH, furniture, planShops, type Shop } from './shops.ts'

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

export type Cell = { x: number; z: number }

/** The empty stretches between shops. `to` is not included. */
const gaps = (() => {
  const row = shops.toSorted((a, b) => a.from - b.from)
  const edges = [DECK.far, ...row.flatMap(({ from, width }) => [from, from + width]), DECK.near]
  return Array.from({ length: edges.length / 2 }, (_, i) => ({ from: edges[i * 2]!, to: edges[i * 2 + 1]! })).filter(({ from, to }) => to > from)
})()

/** Straight runs of fence, used to draw them and to block the way. Both ends are included. */
const fences: readonly { from: Cell; to: Cell }[] = [
  { from: { x: RAILING, z: DECK.far }, to: { x: RAILING, z: DECK.near - 1 } },
  { from: { x: BACK, z: DECK.far }, to: { x: RAILING, z: DECK.far } },
  { from: { x: DECK.left, z: DECK.near - 1 }, to: { x: RAILING, z: DECK.near - 1 } },
  ...gaps.map(({ from, to }) => ({ from: { x: BACK, z: from }, to: { x: BACK, z: to - 1 } })),
]
export const fencePosts: readonly Cell[] = fences.flatMap(({ from, to }) =>
  Array.from({ length: Math.max(to.x - from.x, to.z - from.z) + 1 }, (_, i) => ({ x: Math.min(from.x + i, to.x), z: Math.min(from.z + i, to.z) })))
const key = ({ x, z }: Cell) => `${x},${z}`
const fenced = new Set(fencePosts.map(key))
export const isFence = (cell: Cell): boolean => fenced.has(key(cell))
export const isShopWall = ({ x, z }: Cell): boolean => x >= BACK && x <= SHOPFRONT && shops.some(s => z >= s.from && z < s.from + s.width)

const awnings = shops.flatMap(shop => awningSteps(shop, SHOPFRONT, DECK.y))
/** The bit of awning inside one block, if there is any. */
export const awningAt = (x: number, y: number, z: number) => {
  const step = awnings.find(({ from, to }) => x === from[0] && y === Math.floor(from[1]) && z >= from[2] && z < to[2])
  return step && { from: [x, step.from[1], z] as const, to: [step.to[0], step.to[1], z + 1] as const }
}

const furnitureIn = (shop: Shop) => furniture(shop, SHOPFRONT)

/** The height of a fence collider. It is taller than the drawn fence, which you could jump over. */
const FENCE = 3
const STOREY = 4

const box = (x0: number, x1: number, z0: number, z1: number, height = 4): Solid => ({
  centre: [(x0 + x1) / 2, DECK.y + height / 2, (z0 + z1) / 2], size: [x1 - x0, height, z1 - z0],
})

export const planSolids = (): Solid[] => [
  { centre: [-4, DECK.y - 0.5, (DECK.near + DECK.far) / 2], size: [20, 1, DECK.near - DECK.far] },
  ...fences.map(({ from, to }) => from.x === to.x
    ? box(from.x + 0.375, from.x + 0.625, from.z, to.z + 1, FENCE)
    : box(from.x, to.x + 1, from.z + 0.375, from.z + 0.625, FENCE)),
  ...awnings.map(({ from, to }): Solid => ({
    centre: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], size: [to[0] - from[0], to[1] - from[1], to[2] - from[2]],
  })),
  ...shops.flatMap((shop, i): Solid[] => {
    const { from, width } = shop
    const end = from + width
    const door = doors[i]!.z
    return [
      box(SHOPFRONT, SHOPFRONT + 1, from, door), box(SHOPFRONT, SHOPFRONT + 1, door + 1, end),
      box(BACK, BACK + 1, from, end),
      { centre: [(BACK + SHOPFRONT + 1) / 2, DECK.y + STOREY - 0.5, from + width / 2], size: [DEPTH + 1, 1, width] },
      { centre: [SHOPFRONT + 0.5, DECK.y + 2.5, door + 0.5], size: [1, 1, 1] },
      box(BACK, SHOPFRONT, from, from + 1), box(BACK, SHOPFRONT, end - 1, end),
      ...furnitureIn(shop).map(({ x, z }) => box(x, x + 1, z, z + 1, x === BACK + 1 ? 2 : 1)),
    ]
  }),
]

/** Whether you can stand in a cell. Doors count, open or shut. */
export const isFloor = (() => {
  const blocked = new Set(shops.flatMap(furnitureIn).map(({ x, z }) => `${x},${z}`))
  const byRow = new Map(shops.flatMap((shop, i) => Array.from({ length: shop.width }, (_, n) => [shop.from + n, { shop, door: doors[i]!.z }] as const)))
  return ({ x, z }: Cell): boolean => {
    if (z < DECK.far || z >= DECK.near || isFence({ x, z })) return false
    if (x >= DECK.left && x <= DECK.right) return true
    if (x > SHOPFRONT || x < BACK) return false
    const here = byRow.get(z)
    if (!here) return true
    const { shop: { from, width }, door } = here
    return x === SHOPFRONT ? z === door : x > BACK && z > from && z < from + width - 1 && !blocked.has(`${x},${z}`)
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
