import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BLANK, FIELDS, mark, MARGIN, PAPER, SHEETS, unanswered, type Box, type Field, type Marks } from '../src/dreams/tradition/form.ts'

const middle = ({ x, y, width, height }: Box) => ({ x: x + width / 2, y: y + height / 2 })
const scribble = (marks: Marks, { sheet, box }: Field) => {
  const { x, y } = middle(box)
  return mark(marks, sheet, { x: x - box.width * 0.4, y }, { x: x + box.width * 0.4, y })
}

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

test('a line inside one field fills in that field only', () => {
  for (const field of FIELDS) assert.deepEqual(FIELDS.filter(other => !unanswered(scribble(BLANK, field)).includes(other)), [field])
})

test('the report is finished once every field has crayon in it, in any order', () => {
  for (const fields of [FIELDS, FIELDS.toReversed()]) {
    const counts = fields.map((_, i) => unanswered(fields.slice(0, i + 1).reduce(scribble, BLANK)).length)
    assert.deepEqual(counts, fields.map((_, i) => fields.length - i - 1))
  }
})

test('a dot is not a signature', () => {
  const signature = FIELDS.find(({ as }) => as === 'signature')!
  const { x, y } = middle(signature.box)
  assert.ok(unanswered(mark(BLANK, signature.sheet, { x, y }, { x: x + 10, y })).includes(signature))
})
