import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keepTrying } from '../src/engine/download.ts'
import type { Dream, DreamScene } from '../src/engine/dream.ts'
import { lineUp, loadInTurn } from '../src/engine/lineup.ts'

const scene = (name: string) => ({ name }) as DreamScene
const dream = (name: string, first: string, ...rest: string[]): Dream => ({ name, scenes: [scene(first), ...rest.map(scene)], sounds: [] })
const DREAMS = [dream('one', 'a'), dream('two', 'b', 'c'), dream('three', 'd', 'e', 'f')]

test('scenes line up in the order the player reaches them, and every scene is there once', () => {
  for (const current of DREAMS) for (const next of DREAMS) for (const at of current.scenes.keys()) {
    const order = lineUp(DREAMS, { dream: current, scene: at, next })
    assert.equal(order[0], current.scenes[at])
    if (current !== next) assert.equal(order[1], current.scenes[at + 1] ?? next.scenes[0])
    assert.deepEqual(order.map(s => s.name).toSorted(), ['a', 'b', 'c', 'd', 'e', 'f'])
  }
})

/** Each load waits until `finish` is called. */
const slowLoader = (together: (key: string) => string[] = key => [key]) => {
  const started: string[] = []
  const finishing: (() => void)[] = []
  const loader = loadInTurn((key: string) => {
    started.push(key)
    return new Promise<Map<string, string>>(resolve => finishing.push(() => resolve(new Map(together(key).map(k => [k, `${k}!`])))))
  })
  const finish = async () => {
    finishing.shift()!()
    await new Promise(resolve => setImmediate(resolve))
  }
  return { loader, started, finish }
}

test('one thing loads at a time, and each loads once', async () => {
  const { loader, started, finish } = slowLoader()
  loader.expect(['a', 'b', 'c'])
  for (const soFar of [['a'], ['a', 'b'], ['a', 'b', 'c']]) {
    assert.deepEqual(started, soFar)
    loader.expect(['a', 'b', 'c'])
    await finish()
  }
  loader.expect(['c', 'a'])
  assert.deepEqual(started, ['a', 'b', 'c'])
})

test('something needed early jumps the queue', async () => {
  const { loader, started, finish } = slowLoader()
  loader.expect(['a', 'b', 'c', 'd'])
  let arrived: string | undefined
  void loader.need('d').then(thing => { arrived = thing })
  await finish()
  assert.deepEqual(started, ['a', 'd'])
  assert.equal(arrived, undefined)
  await finish()
  assert.equal(arrived, 'd!')
  assert.deepEqual(started, ['a', 'd', 'b'])
})

test('scenes that load together are not loaded again', async () => {
  const { loader, started, finish } = slowLoader(key => key === 'b' || key === 'c' ? ['c', 'b'] : [key])
  loader.expect(['b', 'c', 'd'])
  await finish()
  assert.equal(loader.get('c'), 'c!')
  assert.deepEqual(started, ['b', 'd'])
})

test('a download that fails is tried again until it works', async () => {
  const reported: unknown[] = []
  Object.assign(globalThis, { reportError: (problem: unknown) => reported.push(problem) })
  for (const failures of [0, 1, 12]) {
    let left = failures
    const waits: number[] = []
    const got = await keepTrying('thing', async () => {
      if (left-- > 0) throw new Error('offline')
      return 'here'
    }, async delay => { waits.push(delay) })
    assert.equal(got, 'here')
    assert.equal(waits.length, failures)
    assert.ok(waits.every((delay, i) => delay >= (waits[i - 1] ?? 0) && delay <= 15_000))
  }
  assert.equal(reported.length, 13)
})
