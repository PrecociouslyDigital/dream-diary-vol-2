import type { Metres } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'
import type { Blocks, Skin } from './blocks.ts'

export type Shop = {
  /** The shop fills z from `from` up to `from + width`. */
  from: number
  width: number
  storeys: 1 | 2
  wall: Skin
  frame: Skin
  awning: readonly [Skin, Skin]
  roof: 'flat' | 'gable'
}

const STYLES = [
  { wall: 'oak', frame: 'spruceLog' }, { wall: 'birch', frame: 'oakLog' }, { wall: 'spruce', frame: 'oakLog' },
  { wall: 'cobble', frame: 'spruceLog' }, { wall: 'brick', frame: 'spruceLog' }, { wall: 'acacia', frame: 'spruceLog' },
  { wall: 'woolWhite', frame: 'spruceLog' },
] as const satisfies readonly { wall: Skin; frame: Skin }[]
const CLOTH = ['woolRed', 'woolCyan', 'woolYellow', 'woolGreen', 'woolOrange'] as const satisfies readonly Skin[]

/** A row of shops with a narrow gap between some of them. */
export const planShops = (far: number, near: number): Shop[] => {
  const random = dice(12)
  const shops: Shop[] = []
  let last = ''
  for (let end = near; end > far + 9;) {
    const width = random.pick([7, 7, 9])
    const style = random.pick(STYLES)
    if (style.wall === last) continue
    last = style.wall
    shops.push({
      from: end - width, width, ...style,
      storeys: random.chance(0.45) ? 2 : 1,
      awning: [random.pick(CLOTH), 'woolWhite'],
      roof: random.chance(0.5) ? 'gable' : 'flat',
    })
    end -= width + (random.chance(0.3) ? 2 : 0)
  }
  return shops
}

export const DEPTH = 7

/** Blocks that stand on a shop's floor: a wall of goods along the back, and two crates near the window. */
export const furniture = ({ from, width }: Pick<Shop, 'from' | 'width'>, front: number): { x: number; z: number }[] => [
  ...Array.from({ length: width - 2 }, (_, i) => ({ x: front - DEPTH + 1, z: from + 1 + i })),
  { x: front - 2, z: from + 2 }, { x: front - 2, z: from + width - 3 },
]

const STOREY = 4

/** Measured in blocks, out from the shop's front and up from its floor. */
const AWNING = [{ out: [1, 2], up: [3, 3.5] }, { out: [2, 2.5], up: [2.5, 3] }] as const
/** The steps of a shop's awning, each as wide as the shop. */
export const awningSteps = ({ from, width }: Pick<Shop, 'from' | 'width'>, front: number, floor: number): { from: Metres; to: Metres }[] =>
  AWNING.map(({ out, up }) => ({ from: [front + out[0], floor + up[0], from], to: [front + out[1], floor + up[1], from + width] }))

/** Builds a shop with its front on the x = `front` side and its floor level with the deck. */
export const buildShop = (blocks: Blocks, { from, width, storeys, wall, frame, awning, roof }: Shop, front: number, floor: number) => {
  const back = front - DEPTH
  const height = storeys * STOREY
  const middle = from + Math.floor(width / 2)
  const isEdge = (z: number) => z === from || z === from + width - 1

  for (let x = back; x <= front; x++) for (let z = from; z < from + width; z++) {
    blocks.set(x, floor - 1, z, 'spruce')
    for (let storey = 1; storey <= storeys; storey++) blocks.set(x, floor + storey * STOREY - 1, z, storey === storeys ? frame === 'oakLog' ? 'oak' : 'spruce' : wall)
    for (let y = floor; y < floor + height - 1; y++) {
      const isFace = x === back || x === front || isEdge(z)
      if (isFace && (y - floor) % STOREY !== STOREY - 1) blocks.set(x, y, z, (x === back || x === front) && isEdge(z) ? frame : wall)
    }
  }
  for (let y = floor; y < floor + 3; y++) for (let z = from + 1; z < from + width - 1; z++) {
    if (z === middle) { if (y < floor + 2) blocks.clear(front, y, z) }
    else if (y > floor) blocks.set(front, y, z, 'glass')
  }
  if (storeys === 2) for (const z of [middle - 2, middle, middle + 2]) blocks.set(front, floor + STOREY + 1, z, 'glass')

  for (const { x, z } of furniture({ from, width }, front)) {
    for (let y = floor; y < floor + (x === back + 1 ? 2 : 1); y++) blocks.set(x, y, z, x === back + 1 || z % 2 !== 0 ? 'goods' : 'hay')
  }
  blocks.set(front - 3, floor + 2, middle, 'lamp')

  for (const { from: [x0, y0], to: [x1, y1] } of awningSteps({ from, width }, front, floor)) {
    for (let z = from; z < from + width; z++) blocks.piece(awning[(z - from) % 2]!, [x0, y0, z], [x1, y1, z + 1])
  }
  if (roof === 'gable') {
    for (let step = 0; step <= Math.floor(width / 2); step++) for (let x = back; x <= front; x++) {
      for (let z = from + step; z < from + width - step; z++) {
        const isSlope = z === from + step || z === from + width - 1 - step
        if (isSlope || x === front || x === back) blocks.set(x, floor + height + step, z, isSlope ? frame === 'oakLog' ? 'acacia' : 'cobble' : wall)
      }
    }
  } else {
    for (let x = back; x <= front; x++) for (let z = from; z < from + width; z++) {
      if (x === front || x === back || isEdge(z)) blocks.piece(frame, [x, floor + height, z], [x + 1, floor + height + 0.5, z + 1])
    }
  }
}
