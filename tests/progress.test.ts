import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dice } from '../src/engine/kit.ts'
import { FRESH, leave, nextDream, openingDream, readProgress, type Progress } from '../src/engine/progress.ts'

const NAMES = ['a', 'b', 'c', 'd', 'e'] as const
const random = dice(1)

test('you see every dream once before any comes round again', () => {
  for (let count = 1; count <= NAMES.length; count++) {
    const dreams = NAMES.slice(0, count) as unknown as readonly [string, ...string[]]
    let progress: Progress = FRESH
    for (let round = 0; round < 3; round++) {
      const seen = dreams.map(() => {
        const dream = nextDream(dreams, progress, random.roll())
        progress = leave(dreams, progress, dream)
        return dream
      })
      assert.deepEqual(seen.toSorted(), [...dreams])
    }
  }
})

test('you never get the same dream twice in a row', () => {
  for (let count = 2; count <= NAMES.length; count++) {
    const dreams = NAMES.slice(0, count) as unknown as readonly [string, ...string[]]
    let progress: Progress = FRESH
    for (let i = 0; i < count * 30; i++) {
      const dream = nextDream(dreams, progress, random.roll())
      assert.notEqual(dream, progress.last)
      progress = leave(dreams, progress, dream)
    }
  }
})

test('the order changes from one time round to the next', () => {
  let progress: Progress = FRESH
  const orders = Array.from({ length: 12 }, () => NAMES.map(() => {
    const dream = nextDream(NAMES, progress, random.roll())
    progress = leave(NAMES, progress, dream)
    return dream
  }).join(''))
  assert.ok(new Set(orders).size > 6)
})

test('a new dream is the next one up for someone who has seen the rest', () => {
  const before: readonly [string, ...string[]] = ['a', 'b', 'c']
  const progress = leave(before, leave(before, FRESH, 'a'), 'b')
  for (const roll of [0, 0.5, 0.99]) assert.equal(nextDream(['a', 'new', 'b'], progress, roll), 'new')
})

test('progress survives being saved, and nonsense counts as a fresh start', () => {
  const progress = leave(NAMES, leave(NAMES, FRESH, 'a'), 'c')
  assert.deepEqual(readProgress(JSON.parse(JSON.stringify(progress))), progress)
  for (const nonsense of [null, 3, 'a', [], {}, { seen: 'a' }]) assert.deepEqual(readProgress(nonsense), FRESH)
})

test('any dream can open a visit, and the rest follow once each', () => {
  const openings = NAMES.map((_, i) => openingDream(NAMES, (i + 0.5) / NAMES.length))
  assert.deepEqual(openings, [...NAMES])
  for (const roll of [0, 1 - Number.EPSILON]) assert.ok(NAMES.includes(openingDream(NAMES, roll)))
  for (const opening of openings) {
    let progress = leave(NAMES, FRESH, opening)
    const seen = [opening]
    while (seen.length < NAMES.length) {
      const dream = nextDream(NAMES, progress, random.roll())
      progress = leave(NAMES, progress, dream)
      seen.push(dream)
    }
    assert.deepEqual(seen.toSorted(), [...NAMES])
  }
})
