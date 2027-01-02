import type { Material } from 'three'
import { type Batch, block } from '../../engine/kit.ts'

/** Adds a box between two opposite corners. */
export const fill = (batch: Batch, paint: Material, [x0, y0, z0]: readonly [number, number, number], [x1, y1, z1]: readonly [number, number, number]) =>
  batch.add(paint, block(x1 - x0, y1 - y0, z1 - z0), { at: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] })
