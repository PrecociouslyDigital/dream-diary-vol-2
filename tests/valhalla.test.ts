import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BoxGeometry, BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FLOOR, HIM, HIS_TABLE, PLAYER, TABLE_TOP } from '../src/dreams/valhalla/plan.ts'
import { sitDown, stirring } from '../src/dreams/valhalla/posture.ts'
import { BEGINNING, next, SILENCE, type Story } from '../src/dreams/valhalla/story.ts'
import { io } from '../tools/gltf.ts'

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
  assert.deepEqual(run(60, time => time % 3 < 1.5).said, [])
})

test('after a two second look he says both lines, and the dream ends after a silence', () => {
  const { said, over } = run(60, time => time > 5 && time < 7.5)
  assert.equal(said.length, 2)
  assert.ok(said[0]!.at > 7 && said[0]!.at < 7.1)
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

const standingViking = async () => {
  const model = (await io.read('public/assets/models/oldViking.glb')).getRoot().listMeshes()[0]!.listPrimitives()[0]!
  const standing = new BufferGeometry()
  for (const [name, semantic] of [['position', 'POSITION'], ['normal', 'NORMAL']] as const) standing.setAttribute(name, new BufferAttribute(new Float32Array(model.getAttribute(semantic)!.getArray()!), 3))
  return standing.setIndex([...model.getIndices()!.getArray()!])
}

test('his arms rest on the table without going through it', async () => {
  const standing = await standingViking()
  const [before, after] = [standing.getAttribute('position'), sitDown(standing).getAttribute('position')]
  const [edge, top] = [HIM.x - HIS_TABLE.right, TABLE_TOP - FLOOR]
  const isArm = (i: number) => before.getY(i) > 0.7 && Math.abs(before.getX(i)) > 0.28
  for (const side of [-1, 1]) {
    const heights = Array.from({ length: after.count }, (_, i) => i).filter(i => isArm(i) && Math.sign(before.getX(i)) === side && after.getZ(i) > edge).map(i => after.getY(i) - top)
    const lowest = Math.min(...heights)
    assert.ok(lowest > -0.002, `one arm is ${(-lowest * 100).toFixed(1)} cm into the table`)
    // Only the left hand lies on the table. The right one holds his cheek.
    if (side > 0) assert.ok(lowest < 0.01, 'his hand floats above the table')
  }
})

test('he breathes without moving his hand on the table or losing the hand at his cheek', async () => {
  const standing = await standingViking()
  const before = standing.getAttribute('position')
  for (const moves of sitDown(standing).morphAttributes.position!) {
    const moved = (isPart: (x: number, y: number, z: number) => boolean) => {
      const those = Array.from({ length: before.count }, (_, i) => i).filter(i => isPart(before.getX(i), before.getY(i), before.getZ(i)))
      return those.map(i => new Vector3().fromBufferAttribute(moves, i))
    }
    const average = (moves: Vector3[]) => moves.reduce((sum, move) => sum.add(move), new Vector3()).divideScalar(moves.length)
    assert.ok(Math.max(...moved((x, y) => x > 0.5 && y < 0.95).map(m => m.length())) < 0.001, 'the hand on the table slides')
    const [cheek, palm] = [average(moved((x, y, z) => x < -0.04 && y > 1.54 && y < 1.6 && z > 0.1)), average(moved((x, y) => x < -0.5 && y < 0.9))]
    assert.ok(cheek.distanceTo(palm) < 0.006, `his cheek moves ${(cheek.distanceTo(palm) * 1000).toFixed(1)} mm off his hand`)
    assert.ok(cheek.length() > 0.004, 'he hardly moves')
  }
  for (let time = 0; time < 120; time += 0.1) {
    const [now, soon] = [stirring(time), stirring(time + 0.1)]
    for (const way of ['breath', 'lean'] as const) assert.ok(now[way] >= 0 && now[way] <= 1 && Math.abs(soon[way] - now[way]) < 0.1, 'he jerks')
  }
})
