import { Color, Group, type Material } from 'three'
import { model } from '../../engine/assets.ts'
import { dice, scatter, within, type Placement } from '../../engine/kit.ts'
import type { Quads } from '../../engine/quads.ts'
import type { ModelId } from '../../../assets.manifest.ts'
import { FURNITURE, MALL, SHOP, shops, UPSTAIRS, type Front } from './mall-plan.ts'

type Materials = { marble: Material; black: Material; brass: Material; plain: Material; plaster: Material; lit: Material }
const WHITE = new Color('#ffffff')
/** The walls and carpet of each shop. */
const PAINT: Record<Front, readonly [wall: string, carpet: string]> = {
  bags: ['#d9cbb8', '#5b2f2a'], dresses: ['#d8c3bd', '#6e5a50'], scent: ['#2f4a45', '#c9b894'], shirts: ['#7a5a3f', '#2f3b46'], shoes: ['#e4ddd2', '#7c2420'], vases: ['#c3ccd0', '#4a4f55'],
}
/** How high each shelf is. Tall things get fewer of them. */
const SHELVES: Record<Front, readonly number[]> = {
  bags: [0.3, 0.82, 1.34, 1.86, 2.38], scent: [0.3, 0.68, 1.06, 1.44, 1.82, 2.2, 2.58], shoes: [0.3, 0.68, 1.06, 1.44, 1.82, 2.2, 2.58], vases: [0.3, 1.1, 1.9], dresses: [2.05], shirts: [0.95, 2.05],
}

const buildShop = (quads: Quads, { marble, black, brass, plain, plaster, lit }: Materials, { x, y, sells }: (typeof shops)[number]) => {
  const { box, quad } = quads.at({ at: [x, y, MALL.front], turn: [0, 180, 0] })
  const [half, tall, deep, door] = [SHOP.wide / 2, SHOP.tall, SHOP.deep, SHOP.door]
  const top = (y === 0 ? UPSTAIRS.y - UPSTAIRS.thick : MALL.ceiling - UPSTAIRS.y)
  const [wall, carpet] = PAINT[sells].map(hex => new Color(hex)) as [Color, Color]
  const isOpen = y === 0
  // Black marble piers and a blank sign above.
  for (const side of [-1, 1]) box(black, WHITE, [side * (half + MALL.bay / 2) / 2, 0, 0], [MALL.bay / 2 - half, top, 0.5])
  box(marble, new Color('#dedad2'), [0, tall, 0.02], [SHOP.wide, top - tall, 0.44])
  box(brass, WHITE, [0, tall - 0.05, 0.22], [SHOP.wide, 0.05, 0.06])
  // The room.
  quad(plaster, wall, [-half, 0, -deep], [half, 0, -deep], [half, tall, -deep], [-half, tall, -deep])
  quad(plaster, wall, [-half, 0, 0], [-half, 0, -deep], [-half, tall, -deep], [-half, tall, 0])
  quad(plaster, wall, [half, 0, -deep], [half, 0, 0], [half, tall, 0], [half, tall, -deep])
  quad(plaster, WHITE, [-half, tall, -deep], [half, tall, -deep], [half, tall, 0], [-half, tall, 0])
  quad(plain, carpet, [-half, 0.01, 0], [half, 0.01, 0], [half, 0.01, -deep], [-half, 0.01, -deep])
  for (const z of [-0.9, -2.5, -4.1]) quad(lit, WHITE, [-half + 0.5, tall - 0.01, z - 0.08], [half - 0.5, tall - 0.01, z - 0.08], [half - 0.5, tall - 0.01, z + 0.08], [-half + 0.5, tall - 0.01, z + 0.08])
  // Brass frames. Upstairs the doors are shut.
  const posts = [-half + 0.03, -half * 0.62, -door, door, half * 0.62, half - 0.03, ...isOpen ? [] : [0]]
  for (const at of posts) box(brass, WHITE, [at, 0, 0.1], [0.06, tall, 0.1])
  for (const side of [-1, 1]) box(brass, WHITE, [side * (half + door) / 2, 0, 0.1], [half - door, 0.09, 0.1])
  box(brass, WHITE, [0, 2.5, 0.1], [door * 2, 0.06, 0.1])
  // Shelves, or rails to hang things on.
  const { shelf, table, window } = FURNITURE
  const back = -deep + shelf.deep / 2
  const hangs = sells === 'dresses' || sells === 'shirts'
  for (const level of SHELVES[sells]) {
    if (hangs) { box(brass, WHITE, [0, level, back + 0.1], [shelf.wide, 0.035, 0.035]); continue }
    box(marble, WHITE, [0, level - 0.03, back], [shelf.wide, 0.03, shelf.deep])
    quad(lit, WHITE, [-shelf.wide / 2, level - 0.032, back - shelf.deep / 2 + 0.03], [shelf.wide / 2, level - 0.032, back - shelf.deep / 2 + 0.03], [shelf.wide / 2, level - 0.032, back - shelf.deep / 2 + 0.07], [-shelf.wide / 2, level - 0.032, back - shelf.deep / 2 + 0.07])
  }
  for (let i = 0; i <= 5; i++) box(brass, WHITE, [(i / 5 - 0.5) * shelf.wide, 0, back + (hangs ? 0.1 : shelf.deep / 2 - 0.02)], [0.04, hangs ? 2.1 : 2.85, 0.04])
  box(marble, WHITE, [table.at[0], table.tall - 0.06, -table.at[1]], [table.size[0], 0.06, table.size[1]])
  for (const side of [-1, 1]) box(black, WHITE, [side * (table.size[0] / 2 - 0.25), 0, -table.at[1]], [0.24, table.tall - 0.06, table.size[1] - 0.2])
  // A low stage in each window.
  for (const side of [-1, 1]) box(marble, WHITE, [side * 2.2, 0, -window.z + 0.15], [1.5, 0.14, 0.95])
  if (sells !== 'dresses' && sells !== 'shirts') window.x.forEach((at, i) => box(black, WHITE, [at, 0.14, -window.z], [0.42, plinth(i), 0.42]))
}
/** How tall the stands in the window are. */
const plinth = (i: number) => [0.95, 0.6, 0.6, 0.95][i]!

const DYES = { dress: ['#ffffff', '#c98f8a', '#8fb0a4', '#d9c07a', '#5d6f9a', '#b56a78', '#e8ddc8', '#4f4a52'], shirt: ['#ffffff', '#ffe9d0', '#b9c6e8', '#e8b0a0', '#9ad0b8', '#f0e0a0'] } as const

type Goods = { id: ModelId; at: Placement; dye?: string }
/** Where everything for sale goes in one shop, measured from its doorway. */
const stock = (sells: Front, random: ReturnType<typeof dice>): Goods[] => {
  const { shelf, table, window } = FURNITURE
  const goods: Goods[] = []
  const put = (id: ModelId, at: Placement['at'], turn = 0, scale = 1, dye?: string) => goods.push({ id, at: { at, turn: [0, turn, 0], scale }, ...dye ? { dye } : {} })
  const back = -SHOP.deep + shelf.deep / 2 + 0.02
  const along = (every: number, place: (x: number, i: number) => void) => { const count = Math.floor((shelf.wide - 0.2) / every); for (let i = 0; i < count; i++) place((i + 0.5 - count / 2) * every, i) }
  const top = table.tall
  const shown = (id: ModelId, scale = 1, turn = 20) => window.x.forEach((x, i) => put(id, [x, 0.14 + plinth(i), -window.z], x > 0 ? -turn : turn, scale))
  const mannequins = (place: (x: number, i: number) => void) => window.x.forEach(place)
  switch (sells) {
    case 'bags':
      for (const y of SHELVES.bags) along(0.33, x => put('handbag', [x, y, back], random.between(-14, 14)))
      shown('handbag', 1.25)
      for (const x of [-0.6, 0, 0.6]) put('handbag', [x, top, -table.at[1]], random.between(-40, 40), 1.1)
      break
    case 'shoes':
      for (const y of SHELVES.shoes) along(0.42, x => put('redHeels', [x, y, back], random.between(-20, 20)))
      shown('redHeels', 1.3)
      for (const x of [-0.65, -0.2, 0.25, 0.7]) put('redHeels', [x, top, -table.at[1] + random.between(-0.15, 0.15)], random.between(-60, 60))
      break
    case 'scent':
      SHELVES.scent.forEach((y, row) => along(0.2, x => put(row % 2 ? 'scentBlack' : 'scentWhite', [x, y, back], random.between(-25, 25))))
      shown('scentBlack', 2.2)
      for (let i = 0; i < 12; i++) put(i % 2 ? 'scentBlack' : 'scentWhite', [(i % 6 - 2.5) * 0.28, top, -table.at[1] + (i < 6 ? -0.18 : 0.18)], random.between(-40, 40), 1.2)
      break
    case 'vases':
      SHELVES.vases.forEach((y, row) => along(0.47, (x, i) => put((['whiteVase', 'blueVase', 'brassVase'] as const)[(i + row) % 3]!, [x, y, back], random.between(0, 360))))
      shown('blueVase', 1.4)
      put('suitcaseRed', [-0.45, top, -table.at[1]], 12); put('suitcaseBlue', [0.55, top, -table.at[1]], 60)
      break
    case 'dresses':
      along(0.105, (x, i) => put(Math.floor(i / 9) % 2 ? 'beadedDressFar' : 'printDressFar', [x, 1.02, back + 0.1], 88 + random.between(-7, 7), 1, DYES.dress[Math.floor(i / 9) % DYES.dress.length]))
      mannequins((x, i) => { put('dressForm', [x, 0.14, -window.z], x > 0 ? -15 : 15); put(i % 2 ? 'printDress' : 'beadedDress', [x, 0.56, -window.z], x > 0 ? -15 : 15, 1, DYES.dress[i + 1]) })
      put('handbag', [-0.5, top, -table.at[1]], 20, 1.1); put('redHeels', [0.1, top, -table.at[1]], -30); put('scentWhite', [0.6, top, -table.at[1]], 10, 1.2)
      break
    case 'shirts':
      for (const y of [0.24, 1.34]) along(0.115, (x, i) => put('shirtFar', [x, y, back + 0.1], 88 + random.between(-7, 7), 1, DYES.shirt[Math.floor(i / 8) % DYES.shirt.length]))
      mannequins((x, i) => { put('shopDummy', [x, 0.14, -window.z], (x > 0 ? -15 : 15) + 180); put(i % 2 ? 'shirt' : 'suitJacket', [x, 0.9, -window.z], x > 0 ? -15 : 15, 0.95) })
      put('suitcaseRed', [-0.4, top, -table.at[1]], -10); put('shirt', [0.5, top - 0.3, -table.at[1]], 0, 0.9)
      break
  }
  for (const [x, z] of FURNITURE.chairs) put('armchair', [x, 0, -z], x > 0 ? -60 : 60)
  return goods
}

/** Builds and fills every shop. The goods come back as their own part, because they are too small to matter when the light is baked. */
export const buildShops = async (quads: Quads, materials: Materials): Promise<Group> => {
  const random = dice(19)
  const goods = shops.flatMap(shop => {
    buildShop(quads, materials, shop)
    const place: Placement = { at: [shop.x, shop.y, MALL.front], turn: [0, 180, 0] }
    return stock(shop.sells, random).map(({ id, at, dye }): Goods => ({ id, at: within(place, at), ...dye ? { dye } : {} }))
  })
  const group = new Group()
  for (const [id, kind] of Map.groupBy(goods, g => g.id)) group.add(scatter(await model(id), kind.map(g => g.at), kind.map(g => new Color(g.dye ?? 'white'))))
  return group
}
