import { Color, Float32BufferAttribute, MathUtils, PlaneGeometry } from 'three'
import { rest } from '../../engine/pace.ts'

/** The river outside the mall, in metres from the mall. Its banks wander either side of `near` and `far`. */
export const WATER = { y: -17, near: -48, far: -253 } as const

const mound = (x: number, middle: number, wide: number) => Math.exp(-(((x - middle) / wide) ** 2))
const bumpy = (x: number, z: number) => Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017) + 0.5 * Math.sin(x * 0.047 + z * 0.031) + 0.25 * Math.sin(x * 0.11 - z * 0.09)
const bankAt = (edge: number, x: number, waver = 1) => edge + waver * (14 * Math.sin(x * 0.006 + 1) + 5 * Math.sin(x * 0.021))

/** Lines of hills further off. `back` is metres behind the far bank. */
const RANGES = [
  { back: 950, deep: 330, tall: 165, wave: 0.0052, from: 0.4 },
  { back: 1750, deep: 480, tall: 380, wave: 0.0031, from: 2.2 },
  { back: 2900, deep: 700, tall: 720, wave: 0.0019, from: 4.4 },
  { back: 4300, deep: 900, tall: 1230, wave: 0.0012, from: 1.1 },
] as const

/** The height of the land outside: the near bank, the river bed, a hill that slopes down to the right, and more hills beyond. */
export const landAt = (x: number, z: number): number => {
  const [near, far] = [bankAt(WATER.near, x, 0.5), bankAt(WATER.far, x + 300)]
  if (z > near) return WATER.y - 2 + 6 * MathUtils.smoothstep(z, near - 6, near + 24) + bumpy(x, z) * 0.5
  if (z > far) return WATER.y - 4
  const back = far - z
  const ridge = 168 * mound(x, -215, 150) + 74 * mound(x, 15, 120) + 48 * mound(x, 230, 170) + 14
  const hill = ridge * MathUtils.smoothstep(back, 8, 330) * (1 - 0.85 * MathUtils.smoothstep(back, 420, 800))
  const ranges = RANGES.map(({ back: at, deep, tall, wave, from }) => {
    const crest = 0.62 + 0.26 * Math.sin(x * wave + from) + 0.14 * Math.sin(x * wave * 2.7 + from * 3) + 0.06 * Math.sin(x * wave * 7 + from)
    const bend = 120 * Math.sin(x * wave * 0.8 + from * 2)
    return tall * crest * mound(back + bend, at, deep)
  })
  return WATER.y - 2 + 5 * MathUtils.smoothstep(back, 0, 16) + hill + Math.max(...ranges) + bumpy(x, z) * 3.5 * MathUtils.smoothstep(back, 20, 120)
}

const MAP = { front: 20, back: -5600, side: 4800 } as const
/** A mesh of the land, finest near the mall. Its UVs are in metres. Its vertex colours darken the wet ground. */
export const shapeLand = async (across: number, deep: number) => {
  const land = new PlaneGeometry(2, 1, across, deep).rotateX(-Math.PI / 2)
  const [position, uv, wet] = [land.getAttribute('position'), land.getAttribute('uv'), [] as number[]]
  for (let i = 0; i < position.count; i++) {
    const [u, v] = [position.getX(i), 0.5 - position.getZ(i)]
    const [x, z] = [MAP.side * (u * 0.16 + u ** 3 * 0.84), MAP.front + (MAP.back - MAP.front) * (v * 0.2 + v ** 2.4 * 0.8)]
    const y = landAt(x, z)
    position.setXYZ(i, x, y, z)
    uv.setXY(i, x, z)
    const dry = MathUtils.smoothstep(y, WATER.y, WATER.y + 1.6)
    wet.push(...new Color('#6b6a4a').lerp(new Color('#ffffff'), dry).toArray())
    if (i % 400 === 0) await rest()
  }
  land.setAttribute('color', new Float32BufferAttribute(wet, 3))
  land.computeVertexNormals()
  return land
}
