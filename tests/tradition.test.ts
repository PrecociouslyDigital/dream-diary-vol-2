import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FIELDS, MARGIN, PAPER, SHEETS, type Point, type Sheet } from '../src/dreams/tradition/form.ts'
import { drag, isSigned, lift, press, UNSIGNED, wait, type Signature } from '../src/dreams/tradition/signature.ts'

test('fields stay inside the margins and never overlap', () => {
  for (const { box, number } of FIELDS) assert.ok(box.x >= MARGIN && box.x + box.width <= PAPER.width - MARGIN + 1e-6 && box.y + box.height <= PAPER.height - MARGIN, `field ${number}`)
  for (const sheet of SHEETS) {
    const fields = FIELDS.filter(field => field.sheet === sheet)
    for (const a of fields) for (const b of fields) {
      if (a === b) continue
      const isApart = a.box.x + a.box.width <= b.box.x + 1e-6 || b.box.x + b.box.width <= a.box.x + 1e-6 || a.box.y + a.box.height <= b.box.y + 1e-6 || b.box.y + b.box.height <= a.box.y + 1e-6
      assert.ok(isApart, `${a.number} and ${b.number}`)
    }
  }
})

const SIGNATURE = FIELDS.find(({ as }) => as === 'signature')!
const inBox = (x: number, y: number): Point => ({ x: SIGNATURE.box.x + x * SIGNATURE.box.width, y: SIGNATURE.box.y + y * SIGNATURE.box.height })
const line = (signature: Signature, sheet: Sheet, from: Point, to: Point) => lift(drag(press(signature, sheet, from), from, to))

test('a signature ends the dream 1.2 seconds after the crayon lifts', () => {
  const signed = line(UNSIGNED, 'narrative', inBox(0.1, 0.5), inBox(0.6, 0.5))
  assert.ok(!isSigned(wait(signed, 1.1)))
  assert.ok(isSigned(wait(signed, 1.3)))
})

test('the dream never ends in the middle of a line', () => {
  const first = wait(line(UNSIGNED, 'narrative', inBox(0.1, 0.5), inBox(0.4, 0.5)), 1.1)
  const second = press(first, 'narrative', inBox(0.5, 0.5))
  assert.ok(!isSigned(wait(second, 60)))
  assert.ok(!isSigned(wait(lift(second), 1.1)))
})

test('a dot is not a signature, and an X is', () => {
  assert.ok(!isSigned(wait(line(UNSIGNED, 'narrative', inBox(0.1, 0.5), inBox(0.11, 0.5)), 60)))
  const cross = line(line(UNSIGNED, 'narrative', inBox(0.1, 0.3), inBox(0.16, 0.9)), 'narrative', inBox(0.16, 0.3), inBox(0.1, 0.9))
  assert.ok(isSigned(wait(cross, 60)))
})

test('nothing that begins outside the signature box signs the report', () => {
  for (const field of FIELDS) {
    if (field === SIGNATURE) continue
    const middle = { x: field.box.x + field.box.width / 2, y: field.box.y + field.box.height / 2 }
    assert.ok(!isSigned(wait(line(UNSIGNED, field.sheet, middle, inBox(0.5, 0.5)), 60)), `field ${field.number}`)
  }
  assert.ok(!isSigned(wait(line(UNSIGNED, 'facts', inBox(0.1, 0.5), inBox(0.9, 0.5)), 60)))
})
