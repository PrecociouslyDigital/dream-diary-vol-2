import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACTIONS, actionsFor, clash, keyOf, nameOf, readKeys, readKnown, rebind, USUAL_KEYS, walkingActions, type Keys, type Together } from '../src/engine/actions.ts'
import { sitting, STROLL } from '../src/engine/player.ts'
import { dice } from '../src/engine/kit.ts'

const USUAL = readKeys(null)
/** Like the scenes in the game: one with a pistol, one to fight in, and one with a phone. */
const TOGETHER: Together = [
  [...walkingActions({ ...STROLL, lean: { reach: 1, tilt: 1 } }), 'fire', 'aim', 'magazine', 'press check', 'work the slide', 'pause'],
  [...walkingActions({ ...STROLL, runBy: 'double tap', creep: { speed: 1, eyes: 1 }, leap: { speed: 1, gravity: 1 } }), 'hit', 'use', 'pause'],
  [...walkingActions(STROLL), 'phone', 'touch', 'use', 'pause'],
]
const SOME_KEYS = ['KeyQ', 'KeyR', 'Alt+KeyR', 'Shift+KeyR', 'Shift', 'Mouse0', 'Mouse2', 'Tab', 'KeyZ', 'ArrowUp', 'Alt'] as const

/** Pairs of actions that share a key they both need. */
const clashes = (keys: Keys) => ACTIONS.flatMap(a => ACTIONS.filter(b => clash(TOGETHER, a, b) && keys[a].some(key => keys[b].includes(key))).map(b => `${a} and ${b}`))

test('however keys are changed, everything has one, and nothing clashes', () => {
  assert.deepEqual(clashes(USUAL), [])
  const random = dice(3)
  for (let i = 0; i < 200; i++) {
    let keys = USUAL
    for (let n = 0; n < 12; n++) {
      const [action, key] = [ACTIONS[Math.floor(random.between(0, ACTIONS.length))]!, random.pick(SOME_KEYS)]
      keys = rebind(TOGETHER, keys, action, key)
      assert.deepEqual(keys[action], [key])
      assert.deepEqual(clashes(keys), [])
      assert.ok(ACTIONS.every(a => keys[a].length > 0))
      assert.deepEqual(readKeys(JSON.parse(JSON.stringify(keys))), keys)
    }
  }
})

test('actions that never come up together can share a key', () => {
  assert.deepEqual(rebind(TOGETHER, USUAL, 'fire', 'KeyF').hit, USUAL_KEYS.hit)
  assert.deepEqual(rebind(TOGETHER, USUAL, 'phone', 'KeyR').magazine, USUAL_KEYS.magazine)
  const swapped = rebind(TOGETHER, USUAL, 'lean left', 'KeyR')
  assert.deepEqual([swapped['lean left'], swapped.magazine], [['KeyR'], ['KeyQ']])
})

test('Alt or Shift and a key is not the same as the key alone, unless nothing uses the two together', () => {
  assert.deepEqual(actionsFor(USUAL, 'KeyR'), ['magazine'])
  assert.deepEqual(actionsFor(USUAL, 'Alt+KeyR'), ['press check'])
  assert.deepEqual(actionsFor(USUAL, 'Shift+KeyR'), ['work the slide'])
  // Someone who runs is holding Shift.
  for (const key of ['Alt+KeyW', 'Shift+KeyW', 'Alt+Shift+KeyW']) assert.ok(actionsFor(USUAL, key).includes('forwards'))
})

test('a key press is named after the key', () => {
  assert.equal(keyOf({ code: 'KeyR', altKey: true, shiftKey: false }), 'Alt+KeyR')
  assert.equal(keyOf({ code: 'AltLeft', altKey: true, shiftKey: false }), 'Alt')
  assert.equal(keyOf({ code: 'ShiftRight', altKey: false, shiftKey: true }), 'Shift')
  assert.equal(keyOf({ code: 'KeyR', altKey: false, shiftKey: true }), 'Shift+KeyR')
  assert.equal(keyOf({ button: 2 }), 'Mouse2')
  assert.deepEqual(['Alt+KeyR', 'Mouse2', 'Digit4', 'BracketLeft', 'ArrowUp', 'Space'].map(key => nameOf(key)), ['alt + r', 'right click', '4', 'bracket left', '↑', 'space'])
  assert.equal(nameOf('Alt+KeyQ', new Map([['KeyQ', 'a']])), 'alt + a')
  assert.equal(nameOf('Alt+Shift+KeyR'), 'alt + shift + r')
})

test('saved nonsense turns back into the usual keys', () => {
  for (const saved of [null, 3, 'x', [], { fire: 'KeyF', aim: [], run: [4], jump: null }]) assert.deepEqual(readKeys(saved), USUAL)
  assert.deepEqual(readKnown(['fire', 'fly', 3]), new Set(['fire']))
  assert.deepEqual(readKnown({}), new Set())
})

test('someone who can only sit has nothing to press', () => {
  assert.deepEqual(walkingActions(sitting({ eyes: 1, turns: 90 })), [])
  assert.deepEqual(walkingActions(STROLL), ['forwards', 'backwards', 'left', 'right', 'run'])
})
