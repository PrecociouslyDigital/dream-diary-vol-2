import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BoxGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { HIM, PLAYER } from '../src/dreams/valhalla/plan.ts'
import { sitDown } from '../src/dreams/valhalla/posture.ts'
import { BEGINNING, next, SILENCE, type Story } from '../src/dreams/valhalla/story.ts'

const STEP = 1 / 60
const run = (seconds: number, isLooking: (time: number) => boolean) => {
  let story: Story = BEGINNING
  const said: { line: string; at: number }[] = []
  let over: number | undefined
  for (let time = 0; time < seconds; time += STEP) {
    const moved = next(story, { seconds: STEP, isLooking: isLooking(time) })
    story = moved.story
    if (moved.says) said.push({ line: moved.says, at: time })
    if (story.kind === 'over') over ??= time
  }
  return { said, over }
}

test('he says nothing until the player looks at him', () => {
  assert.deepEqual(run(300, () => false), { said: [], over: undefined })
  // Glancing past him doesn't count.
  assert.deepEqual(run(60, time => time % 2 < 0.3).said, [])
})

test('after one look he says both lines, and the dream ends after a silence', () => {
  const { said, over } = run(60, time => time > 5 && time < 6)
  assert.equal(said.length, 2)
  assert.ok(said[0]!.at > 5 && said[0]!.at < 6.1)
  assert.ok(over !== undefined && over - said[1]!.at > SILENCE)
})

test('he sits about 45 degrees to the left of the player', () => {
  // The player faces +x, so -z is to their left.
  const degrees = Math.atan2(PLAYER.z - HIM.z, HIM.x - HIM.leans - PLAYER.x) * 180 / Math.PI
  assert.ok(Math.abs(degrees - 45) < 3, `he is at ${degrees.toFixed(1)}`)
})

test('sitting down keeps his feet on the floor and his head above the table', () => {
  const box = (width: number, height: number, depth: number, x: number, y: number, z: number): BufferGeometry => new BoxGeometry(width, height, depth, 2, 8, 2).translate(x, y, z)
  const head = box(0.16, 0.3, 0.16, 0, 1.63, 0.12)
  const legs = [-0.15, 0.15].map(x => box(0.14, 0.84, 0.14, x, 0.42, -0.05))
  const seated = sitDown(mergeGeometries([head, ...legs])!)
  seated.computeBoundingBox()
  const { min, max } = seated.boundingBox!
  assert.ok(Math.abs(min.y) < 0.04, `his feet are at ${min.y}`)
  assert.ok(max.y > 1.1 && max.y < 1.5, `the top of his head is at ${max.y}`)
})
