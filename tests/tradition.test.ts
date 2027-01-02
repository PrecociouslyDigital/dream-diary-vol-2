import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BufferAttribute, BufferGeometry, MeshStandardMaterial, Vector3 } from 'three'
import { TABLE } from '../src/dreams/tradition/bar-plan.ts'
import { FIELDS, MARGIN, PAPER, SHEETS, type Point, type Sheet } from '../src/dreams/tradition/form.ts'
import { sitAt } from '../src/dreams/tradition/posture.ts'
import { drag, isSigned, lift, press, UNSIGNED, wait, type Signature } from '../src/dreams/tradition/signature.ts'
import { rig } from '../src/dreams/tradition/skeleton.ts'
import { io } from '../tools/gltf.ts'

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

const partner = async () => {
  const found = (await io.read('public/assets/models/partner.glb')).getRoot().listMeshes()[0]!.listPrimitives()[0]!
  const standing = new BufferGeometry()
  for (const [name, semantic] of [['position', 'POSITION'], ['normal', 'NORMAL']] as const) standing.setAttribute(name, new BufferAttribute(new Float32Array(found.getAttribute(semantic)!.getArray()!), 3))
  return { standing, she: rig(standing.setIndex([...found.getIndices()!.getArray()!]), new MeshStandardMaterial()) }
}

test('her hands rest on the table without going through it, however she moves', async () => {
  const { standing, she } = await partner()
  const position = standing.getAttribute('position')
  const arms = Array.from({ length: position.count }, (_, i) => i).filter(i => Math.abs(position.getX(i)) > 0.5)
  for (const [time, reading] of [[0, 0], [2, 0], [5, 0.5], [9, 1], [14, 1], [31, 0]] as const) {
    sitAt(she, time, reading)
    for (const side of [-1, 1]) {
      const heights = arms.filter(i => Math.sign(position.getX(i)) === side).map(i => she.body.getVertexPosition(i, new Vector3()).applyMatrix4(she.body.matrixWorld)).filter(({ z }) => z > TABLE.far).map(({ y }) => y - TABLE.top)
      const lowest = Math.min(...heights)
      assert.ok(lowest > 0, `a hand is ${(-lowest * 1000).toFixed(1)} mm into the table`)
      assert.ok(lowest < 0.006, `a hand floats ${(lowest * 1000).toFixed(1)} mm above the table`)
    }
  }
})
