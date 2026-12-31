import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TRADES } from '../src/dreams/boardwalk/facade.ts'
import { furnish, ROOM } from '../src/dreams/boardwalk/storefronts.ts'

test('everything in a shop window stays inside its room', () => {
  for (const trade of TRADES) for (let seed = 0; seed < 200; seed++) {
    const { panels, props } = furnish(trade, seed)
    for (const { at: [x, y, z] } of [...panels, ...props]) assert.ok(
      Math.abs(x) < ROOM.width / 2 && y >= 0 && y < ROOM.height && z < ROOM.front && z > ROOM.front - ROOM.depth,
      `${trade} ${seed}: something at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`,
    )
  }
})
