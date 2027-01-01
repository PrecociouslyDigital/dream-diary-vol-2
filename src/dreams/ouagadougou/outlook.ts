import { Color, Float32BufferAttribute, Group, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type Object3D, type WebGLRenderer } from 'three'
import { material } from '../../engine/assets.ts'
import { GROVE_TALL, photographTrees, pickPicture, standBillboards, type Billboard } from '../../engine/billboards.ts'
import { dice } from '../../engine/kit.ts'
import { rest } from '../../engine/pace.ts'

/** What the mall looks out on, measured from the mall: a river, and a green hill behind it that slopes down to the right. The water's edges are at `near` and `far`. */
export const WATER = { y: -17, near: -95, far: -300 } as const

const mound = (x: number, middle: number, wide: number) => Math.exp(-(((x - middle) / wide) ** 2))
const bumpy = (x: number, z: number) => Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017) + 0.5 * Math.sin(x * 0.047 + z * 0.031) + 0.25 * Math.sin(x * 0.11 - z * 0.09)
const bankAt = (edge: number, x: number) => edge + 14 * Math.sin(x * 0.006 + 1) + 5 * Math.sin(x * 0.021)

/** How high the land is. */
export const landAt = (x: number, z: number): number => {
  const [near, far] = [bankAt(WATER.near, x), bankAt(WATER.far, x + 300)]
  if (z > near) return WATER.y - 2 + 6 * MathUtils.smoothstep(z, near - 6, near + 24) + bumpy(x, z) * 0.5
  if (z > far) return WATER.y - 4
  const back = far - z
  const ridge = 168 * mound(x, -215, 150) + 74 * mound(x, 15, 120) + 48 * mound(x, 230, 170) + 14
  const hill = ridge * MathUtils.smoothstep(back, 8, 330) * (1 - 0.75 * MathUtils.smoothstep(back, 420, 900))
  const beyond = MathUtils.smoothstep(back, 1400, 3200) * (130 + 90 * Math.sin(x * 0.0016 + 2) + 40 * Math.sin(x * 0.0047))
  return WATER.y - 2 + 5 * MathUtils.smoothstep(back, 0, 16) + hill + beyond + bumpy(x, z) * 3.5 * MathUtils.smoothstep(back, 20, 120)
}

const MAP = { front: 20, back: -4200, side: 3600 } as const
const shapeLand = async (across: number, deep: number) => {
  const land = new PlaneGeometry(2, 1, across, deep).rotateX(-Math.PI / 2)
  const [position, uv, colours] = [land.getAttribute('position'), land.getAttribute('uv'), [] as number[]]
  for (let i = 0; i < position.count; i++) {
    const [u, v] = [position.getX(i), 0.5 - position.getZ(i)]
    const [x, z] = [MAP.side * (u * 0.2 + u ** 3 * 0.8), MAP.front + (MAP.back - MAP.front) * (v * 0.2 + v ** 3 * 0.8)]
    position.setXYZ(i, x, landAt(x, z), z)
    uv.setXY(i, x, z)
    if (i % 400 === 0) await rest()
  }
  land.computeVertexNormals()
  const normal = land.getAttribute('normal')
  const [fresh, dry, mud] = [new Color('#6fa03a'), new Color('#b5b85e'), new Color('#8a7f5c')]
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const patchy = 0.45 + 0.45 * bumpy(x * 1.7, z * 1.7) + 0.3 * Math.sin(x * 0.13) * Math.sin(z * 0.15)
    const wet = 1 - MathUtils.smoothstep(y, WATER.y, WATER.y + 2.2)
    colours.push(...fresh.clone().lerp(dry, MathUtils.clamp(patchy * 0.7 + (1 - normal.getY(i)) * 0.5, 0, 1)).lerp(mud, wet).toArray())
  }
  land.setAttribute('color', new Float32BufferAttribute(colours, 3))
  return land
}

const TINTS = ['#ffffff', '#eef6d8', '#d8e8bc', '#f6ecc4', '#c2d8b0'] as const
const plantTrees = (): Billboard[] => {
  const random = dice(77)
  const trees: Billboard[] = []
  const eye = new Vector3(0, 1.6, 5)
  const plant = (x: number, z: number, tall: number, picture: 'tree' | 'grove') => trees.push({
    at: new Vector3(x, landAt(x, z) - tall * 0.05, z), towards: eye, tall, picture: pickPicture(picture, random.roll()), isFlipped: random.chance(0.5), colour: new Color(random.pick(TINTS)).multiplyScalar(random.between(0.8, 1.25)),
  })
  // Dotted over the hill, closer together in the folds.
  for (let i = 0; i < 5200; i++) {
    const [x, z] = [random.between(-900, 800), random.between(WATER.far - 12, -1000)]
    if (landAt(x, z) < WATER.y + 3) continue
    const crowd = MathUtils.smoothstep(Math.sin(x * 0.019 + 2) * Math.sin(z * 0.023 + 1) + 0.4 * Math.sin(x * 0.06) * Math.sin(z * 0.05), 0.25, 0.75)
    if (!random.chance(0.18 + 0.75 * crowd)) continue
    plant(x, z, random.between(7, 14), 'tree')
  }
  for (let i = 0; i < 260; i++) {
    const x = random.between(-800, 800)
    plant(x, bankAt(WATER.far, x + 300) - random.between(6, 16), random.between(5, 11), 'tree')
  }
  for (let i = 0; i < 1500; i++) plant(random.between(-3000, 3000), random.between(-1400, -4000), random.between(9, 15) * GROVE_TALL, 'grove')
  for (let i = 0; i < 150; i++) {
    const [x, z] = [random.between(-170, 170), random.between(-34, WATER.near + 8)]
    // Low enough to leave the river in view over the railing.
    const room = 1.2 + z * 0.16 - landAt(x, z)
    if (room > 2.5) plant(x, z, Math.min(room, random.between(4, 9)), 'tree')
  }
  return trees
}

/** The land outside, without its river. `rough` is a simple version, for baking light. */
export const buildOutlook = async (renderer: WebGLRenderer): Promise<{ outlook: Object3D; rough: Mesh }> => {
  const turf = await material('turf')
  // Stretched, so that the blades look like tufts from across the river.
  for (const map of [turf.map!, turf.normalMap!]) map.repeat.setScalar(1 / 19)
  const grass = new MeshStandardMaterial({ map: turf.map, normalMap: turf.normalMap, vertexColors: true, roughness: 1 })
  const land = new Mesh(await shapeLand(230, 260), grass)
  const trees = new Mesh(standBillboards(plantTrees()), await photographTrees(renderer))
  land.receiveShadow = trees.castShadow = trees.receiveShadow = true
  return { outlook: new Group().add(land, trees), rough: new Mesh(await shapeLand(24, 30), grass) }
}
