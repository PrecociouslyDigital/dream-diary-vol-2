import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FRESH, leave, nextDream, openingDream, readProgress, type Progress } from '../src/engine/progress.ts'

const NAMES = ['a', 'b', 'c', 'd', 'e'] as const

test('you see every dream once before any comes round again', () => {
  for (let count = 1; count <= NAMES.length; count++) {
    const dreams = NAMES.slice(0, count) as unknown as readonly [string, ...string[]]
    let progress: Progress = FRESH
    for (let round = 0; round < 3; round++) {
      const seen = dreams.map(() => {
        const dream = nextDream(dreams, progress)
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
    for (let i = 0; i < count * 3; i++) {
      const dream = nextDream(dreams, progress)
      assert.notEqual(dream, progress.last)
      progress = leave(dreams, progress, dream)
    }
  }
})

test('a new dream is the next one up for someone who has seen the rest', () => {
  const before: readonly [string, ...string[]] = ['a', 'b', 'c']
  const progress = leave(before, leave(before, FRESH, 'a'), 'b')
  assert.equal(nextDream(['a', 'new', 'b'], progress), 'new')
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
      const dream = nextDream(NAMES, progress)
      progress = leave(NAMES, progress, dream)
      seen.push(dream)
    }
    assert.deepEqual(seen.toSorted(), [...NAMES])
  }
})
