import { match } from 'ts-pattern'
import type { ModelId } from '../../../assets.manifest.ts'
import type { Metres } from '../../engine/dream.ts'
import { dice, within, type Placement } from '../../engine/kit.ts'

/** A shelving unit is open on both sides. Its length runs along z, and its two sides face +x and -x. */
export const UNIT = { length: 1.2, depth: 0.5, height: 1.75 }
export const SHELVES = [0.23, 0.525, 0.83, 1.135, 1.44]
export const HOOKS = { rows: [1.62, 1.25, 0.88], length: 0.42, deck: 0.2 }

export type Item = ModelId | 'chocolate kit'
export type Goods = { item: Item; width: number; depth: number; height: number }
type Theme = readonly [Item, ...Item[]]

export type Display =
  | { kind: 'shelves'; theme: Theme; isTopClear?: true }
  /** Bags on metal hooks, one item for each row from the top, above a deck for bigger things. */
  | { kind: 'hooks'; rows: readonly [Item, Item, Item]; deck: Theme }

export type Face = { unit: Placement; side: 1 | -1; display: Display }

export type Hook = Placement
export type Stock = { goods: ReadonlyMap<Item, Placement[]>; hooks: readonly Hook[] }

/** Stocks each face in rows, a little crooked, with some gaps. */
export const stock = (faces: readonly Face[], sizes: ReadonlyMap<Item, Goods>, seed: number): Stock[] => {
  const random = dice(seed)
  const sizeOf = (item: Item): Goods => {
    const size = sizes.get(item)
    if (!size) throw new Error(`Nobody measured the ${item}`)
    return size
  }

  const fillShelf = (goods: Map<Item, Placement[]>, put: (at: Metres, spin: number) => Placement, theme: Theme, height: number, room: number) => {
    const reach = UNIT.depth - 0.06
    const fitting = theme.map(sizeOf).filter(g => g.height <= room && g.depth <= reach)
    const [first, ...rest] = fitting
    if (!first) return
    let choice = random.pick([first, ...rest])
    for (let along = -UNIT.length / 2 + 0.03; along + choice.width < UNIT.length / 2;) {
      const deep = Math.min(4, Math.floor(reach / choice.depth))
      for (let row = 0; row < deep; row++) {
        if (random.chance(row === 0 ? 0.12 : 0.04)) continue
        const spot = put([UNIT.depth - 0.03 - choice.depth * (row + 0.5), height, along + choice.width / 2], random.between(-9, 9))
        goods.set(choice.item, [...goods.get(choice.item) ?? [], spot])
      }
      along += choice.width * 1.07
      if (random.chance(0.16)) choice = random.pick([first, ...rest])
    }
  }

  const fillHooks = (goods: Map<Item, Placement[]>, hooks: Hook[], put: (at: Metres, spin: number) => Placement, item: Item, height: number) => {
    const { width, height: tall } = sizeOf(item)
    const count = Math.floor((UNIT.length - 0.04) / (width * 1.08))
    const spacing = UNIT.length / count
    for (let i = 0; i < count; i++) {
      const along = -UNIT.length / 2 + spacing * (i + 0.5)
      hooks.push(put([0, height, along], 0))
      const hanging = random.chance(0.1) ? 0 : Math.floor(random.between(2, 7))
      for (let n = 0; n < hanging; n++) {
        const out = HOOKS.length - 0.03 - n * 0.062
        goods.set(item, [...goods.get(item) ?? [], put([out, height - tall - 0.004, along], random.between(-5, 5))])
      }
    }
  }

  return faces.map(({ unit, side, display }) => {
    const goods = new Map<Item, Placement[]>()
    const hooks: Hook[] = []
    const put = ([out, up, along]: Metres, spin: number) => within(unit, { at: [side * out, up, along], turn: [0, side * 90 + spin, 0] })
    match(display)
      .with({ kind: 'shelves' }, ({ theme, isTopClear }) => SHELVES.forEach((height, i) => {
        const above = SHELVES[i + 1]
        if (isTopClear && above === undefined) return
        fillShelf(goods, put, theme, height + 0.004, above === undefined ? 0.4 : above - height - 0.02)
      }))
      .with({ kind: 'hooks' }, ({ rows, deck }) => {
        rows.forEach((item, i) => fillHooks(goods, hooks, put, item, HOOKS.rows[i]!))
        fillShelf(goods, put, deck, HOOKS.deck, 0.32)
      })
      .exhaustive()
    return { goods, hooks }
  })
}
