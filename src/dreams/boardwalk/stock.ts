import type { ModelId } from '../../../assets.manifest.ts'
import { dice, within, type Placement } from '../../engine/kit.ts'

/** Measurements of one shelving unit from the `storeShelves` model, which has shelves on both sides. */
export const UNIT = { length: 1.05, shelves: [0.21, 0.48, 0.76, 1.04, 1.32], face: 0.41, reach: 0.34 }

export type Goods = { id: ModelId; width: number; depth: number; height: number }
export type Theme = readonly [ModelId, ...ModelId[]]

/** One side of a unit: +1 faces along the unit's x axis, and -1 faces the other way. */
export type Face = { unit: Placement; side: 1 | -1; theme: Theme }

/** Fills the shelves the way a bored clerk would: in rows, a little crooked, with some gaps. */
export const stock = (faces: readonly Face[], sizes: ReadonlyMap<ModelId, Goods>, seed: number): Map<ModelId, Placement[]> => {
  const random = dice(seed)
  const placed = new Map<ModelId, Placement[]>()
  for (const { unit, side, theme } of faces) UNIT.shelves.forEach((height, level) => {
    const next = UNIT.shelves[level + 1]
    const room = next === undefined ? 0.45 : next - height - 0.015
    const fitting = theme.flatMap(id => sizes.get(id) ?? []).filter(g => g.height <= room && g.depth <= UNIT.reach)
    const [first, ...rest] = fitting
    if (!first) return
    let goods = random.pick([first, ...rest])
    for (let along = -UNIT.length / 2 + 0.02; along + goods.width < UNIT.length / 2;) {
      const rows = Math.min(3, Math.floor(UNIT.reach / goods.depth))
      for (let row = 0; row < rows; row++) {
        if (random.chance(row === 0 ? 0.13 : 0.04)) continue
        const spot = within(unit, {
          at: [side * (UNIT.face - goods.depth * (row + 0.5) - 0.012), height + 0.004, along + goods.width / 2],
          turn: [0, side * 90 + random.between(-9, 9), 0],
        })
        placed.set(goods.id, [...placed.get(goods.id) ?? [], spot])
      }
      along += goods.width * 1.07
      if (random.chance(0.16)) goods = random.pick([first, ...rest])
    }
  })
  return placed
}
