import {
  BoxGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Fog, Group, MathUtils, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Scene, TorusGeometry, Vector3, type Material, type Object3D,
} from 'three'
import { match } from 'ts-pattern'
import { material, model, sky } from '../../engine/assets.ts'
import type { DreamScene, Metres } from '../../engine/dream.ts'
import { Batch, block, dice, matrix, scatter, type Placement } from '../../engine/kit.ts'
import { bakeLight } from '../../engine/light.ts'
import { carNoise, cityMurmur, footstep, honk } from '../../engine/sound.ts'
import { balconies, BALCONY, BUILDING, facade, flights, isInShop, LANE, OPPOSITE, OUTER, planSolids, RIGHT, SHOP_DOOR, STREET, TOP } from './alley.ts'
import { theShop } from './shop.ts'
import { DOOR } from './shop-plan.ts'
import { BAY, planFacade, STOREY, type Facade, type Front, type Paint, type Tint } from './facade.ts'

const { left: LEFT, bays: BAYS, storeys: STOREYS } = BUILDING
const CENTRE = (LEFT + RIGHT) / 2
const WALL = 0.35

/** The other Paris fronts: the corner by the street, and the houses over the road. */
const NEIGHBOURS = [
  { seed: 4, bays: 9, storeys: 6, at: [STREET.kerb, 0, -18], turn: [0, -90, 0] },
  { seed: 3, bays: 18, storeys: 5, at: [STREET.far, 0, 4], turn: [0, 90, 0] },
] as const satisfies readonly { seed: number; bays: number; storeys: number; at: Metres; turn: Metres }[]

/** Whatever faces the shops across the alley has no windows, doors or ornament. */
const BLANK = { height: 23, slab: { width: 2.4, height: 1.15 } }

const SUN = new Vector3(-0.86, 0.36, 0.36).normalize()
/** The sun's compass angle in the sky photo, in radians. */
const SUN_IN_PHOTO = 0.94
const HAZE = new Color('#a89d97').multiplyScalar(0.62)

const PAINTS: Record<Paint, string> = { 'bottle green': '#1f3a2d', oxblood: '#4d1c1f', navy: '#1d2a40', black: '#1b1a1a', walnut: '#43301f' }

const LIGHT: Record<Tint, Color> = {
  white: new Color(0.5, 0.52, 0.46), warm: new Color(0.62, 0.43, 0.25), green: new Color(0.38, 0.5, 0.38),
}

const loadMaterials = async () => {
  const [granite, sandstone, concrete, asphalt] = await Promise.all([
    material('granite', { color: '#a5a29d', roughness: 0.85 }), material('sandstone', { color: '#e2c193', roughness: 0.95 }),
    material('concrete', { color: '#c9c3b6' }), material('asphalt', { color: '#8a8780', roughness: 0.6 }),
  ])
  const see = { transparent: true, alphaTest: 0.01, side: DoubleSide, metalness: 0.35, roughness: 0.5, map: null } as const
  const [mesh, railing] = await Promise.all([material('mesh', { ...see, color: '#846440' }), material('meshFine', { ...see, color: '#765634' })])
  return {
    stone: granite, dark: Object.assign(granite.clone(), { color: new Color('#837f79') }),
    sandstone: ['#e2c193', '#d9b688', '#e8cba0'].map(color => Object.assign(sandstone.clone(), { color: new Color(color).multiplyScalar(2.1) })),
    concrete, asphalt, mesh, railing,
    bronze: new MeshStandardMaterial({ color: '#7a5a36', metalness: 0.45, roughness: 0.4 }),
    joinery: new MeshStandardMaterial({ color: '#d3cbb8', roughness: 0.6 }),
    zinc: new MeshStandardMaterial({ color: '#5f6a70', roughness: 0.5, metalness: 0.3 }),
    glass: new MeshStandardMaterial({ color: '#59666a', transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0.4, depthWrite: false }),
    joint: new MeshStandardMaterial({ color: '#35322f', roughness: 1 }),
    night: new MeshStandardMaterial({ color: '#0c1014', roughness: 0.12, metalness: 0.6 }),
  }
}
const paintwork = new Map(Object.entries(PAINTS).map(([name, color]) => [name, new MeshStandardMaterial({ color, roughness: 0.4 })]))
type Materials = Awaited<ReturnType<typeof loadMaterials>>

/** Remembers one glowing material per colour, so that rooms share draw calls. */
const paints = () => {
  const made = new Map<string, MeshBasicMaterial>()
  return (colour: Color) => {
    const key = colour.toArray().map(n => n.toFixed(2)).join()
    const paint = made.get(key) ?? new MeshBasicMaterial({ color: colour })
    made.set(key, paint)
    return paint
  }
}

const GOODS = ['#c8452e', '#e0a030', '#3b7a57', '#2f5d9b', '#e8e0cc', '#b04a7a', '#6d4a2f', '#58a6a6'] as const
const ROOM = { width: 3.3, height: 2.65, depth: 2.6 }

/** The room behind a shop window. Its light is painted on, because nobody walks in. */
const fillRoom = (batch: Batch, detail: Batch, paint: ReturnType<typeof paints>, tint: Tint, seed: number, x: number, y: number) => {
  const random = dice(seed)
  const light = LIGHT[tint]
  const lit = (colour: string, by: number) => paint(new Color(colour).multiply(light).multiplyScalar(by))
  const back = -WALL - ROOM.depth
  const wall = random.pick(['#d8d4c4', '#c9d3cf', '#d9c3a6', '#b9c4c9'])
  const panel = (m: Material, w: number, h: number, d: number, at: Metres, into = batch) => into.add(m, new BoxGeometry(w, h, d), { at })
  panel(lit(wall, 0.62), ROOM.width, ROOM.height, 0.05, [x, y + ROOM.height / 2, back])
  for (const side of [-1, 1]) panel(lit(wall, 0.48), 0.05, ROOM.height, ROOM.depth, [x + side * ROOM.width / 2, y + ROOM.height / 2, back + ROOM.depth / 2])
  panel(lit(wall, 0.7), ROOM.width, 0.05, ROOM.depth, [x, y + ROOM.height, back + ROOM.depth / 2])
  panel(lit('#77706a', 0.4), ROOM.width, 0.05, ROOM.depth, [x, y + 0.02, back + ROOM.depth / 2])
  for (const z of [-0.9, -2]) panel(paint(light.clone().multiplyScalar(9)), 1.3, 0.05, 0.12, [x, y + ROOM.height - 0.08, z])
  for (let shelf = 0; shelf < 4; shelf++) {
    const height = y + 0.35 + shelf * 0.52
    panel(lit('#8a8a86', 0.5), ROOM.width - 0.1, 0.03, 0.4, [x, height, back + 0.25], detail)
    for (let along = -ROOM.width / 2 + 0.2; along < ROOM.width / 2 - 0.15;) {
      const width = random.between(0.1, 0.26)
      const tall = random.between(0.16, 0.4)
      if (random.chance(0.86)) panel(lit(random.pick(GOODS), 0.72), width * 0.9, tall, 0.26, [x + along, height + tall / 2, back + 0.28], detail)
      along += width
    }
  }
}

type Awnings = Record<'red' | 'green' | 'blue', Placement[]>
const noAwnings = (): Awnings => ({ red: [], green: [], blue: [] })

const dyed = (cloth: Object3D, colour: string): Object3D => {
  const copy = cloth.clone()
  copy.traverse(part => { if (part instanceof Mesh) part.material = new MeshStandardMaterial({ color: colour, roughness: 0.9, side: DoubleSide }) })
  return copy
}

type Opening = { middle: number; width: number; bottom: number; top: number }
/** One bay of granite slabs, with openings given from left to right. */
const wallAround = (batch: Batch, detail: Batch, m: Materials, stone: Material, x: number, y: number, openings: readonly Opening[]) => {
  const slab = (left: number, right: number, bottom: number, top: number) => {
    const [width, height] = [right - left, top - bottom]
    if (width <= 0.001 || height <= 0.001) return
    batch.add(stone, block(width, height, WALL), { at: [left + width / 2, bottom + height / 2, -WALL / 2] })
    for (let course = 0; course < 4; course++) {
      const joint = y + course * STOREY / 4
      if (joint > bottom - 0.01 && joint < top) detail.add(m.joint, block(width, 0.02, 0.01), { at: [left + width / 2, joint, 0] })
      const across = x - BAY / 2 + (course % 2 === 0 ? 0 : BAY / 4)
      for (let seam = across; seam < x + BAY / 2; seam += BAY / 2) {
        const [low, high] = [Math.max(joint, bottom), Math.min(joint + STOREY / 4, top)]
        if (seam >= left && seam < right && high > low) detail.add(m.joint, block(0.02, high - low, 0.01), { at: [seam, (low + high) / 2, 0] })
      }
    }
  }
  let left = x - BAY / 2
  for (const { middle, width, bottom, top } of openings) {
    const [from, to] = [x + middle - width / 2, x + middle + width / 2]
    slab(left, from, y, y + STOREY)
    slab(from, to, y, y + bottom)
    slab(from, to, y + top, y + STOREY)
    left = to
  }
  slab(left, x + BAY / 2, y, y + STOREY)
}

const WINDOW = { width: 1.1, bottom: 0.32, top: 2.72 }

/** A tall French window: cream casements, a moulded stone surround, and a bronze guard across the bottom. */
const buildWindow = (batch: Batch, detail: Batch, m: Materials, pane: Material, x: number, y: number) => {
  const { width, bottom, top } = WINDOW
  const [height, middle] = [top - bottom, y + (top + bottom) / 2]
  const add = (material: Material, w: number, h: number, d: number, at: Metres) => detail.add(material, block(w, h, d), { at: [x + at[0], at[1], at[2]] })
  batch.add(pane, block(width, height, 0.04), { at: [x, middle, -0.25] })
  for (const [post, thick] of [[-width / 2 + 0.03, 0.06], [0, 0.09], [width / 2 - 0.03, 0.06]] as const) add(m.joinery, thick, height, 0.07, [post, middle, -0.2])
  for (const up of [0, 0.3, 0.62, 0.99]) add(m.joinery, width, 0.05, 0.06, [0, y + bottom + height * up + 0.02, -0.2])
  for (const side of [-1, 1]) {
    add(m.concrete, 0.17, height, 0.12, [side * (width / 2 + 0.085), middle, 0.03])
    add(m.concrete, 0.06, height, 0.18, [side * (width / 2 + 0.15), middle, 0.03])
    add(m.concrete, 0.16, 0.34, 0.2, [side * (width / 2 + 0.1), y + top + 0.06, 0.07])
  }
  add(m.concrete, width + 0.34, 0.2, 0.14, [0, y + top + 0.1, 0.03])
  add(m.concrete, width + 0.6, 0.08, 0.34, [0, y + top + 0.26, 0.1])
  add(m.concrete, width + 0.5, 0.06, 0.24, [0, y + top + 0.2, 0.07])
  add(m.concrete, 0.2, 0.3, 0.2, [0, y + top + 0.09, 0.06])
  add(m.concrete, width + 0.44, 0.11, 0.3, [0, y + bottom - 0.05, 0.06])
  const guard = y + bottom
  for (const up of [0.08, 0.3, 0.82, 0.9]) add(m.bronze, width, 0.025, 0.025, [0, guard + up, 0.03])
  for (let bar = -width / 2 + 0.06; bar < width / 2; bar += 0.11) {
    add(m.bronze, 0.014, 0.82, 0.014, [bar, guard + 0.45, 0.03])
    detail.add(m.bronze, new TorusGeometry(0.036, 0.007, 4, 10), { at: [x + bar + 0.055, guard + 0.19, 0.03] })
  }
}

const FRONT = { width: 3.2, sill: 0.66, head: 2.2, top: 2.68, door: 0.92 }

/** A painted wooden shopfront in the Paris style, with panels up to the thigh and glass above. */
const buildShopfront = (batch: Batch, detail: Batch, m: Materials, paint: Paint, x: number, y: number, doorSide: 1 | -1, isBoarded: boolean) => {
  const wood = paintwork.get(paint)!
  const add = (width: number, height: number, depth: number, at: Metres, into = detail) => into.add(wood, block(width, height, depth), { at: [x + at[0], y + at[1], at[2]] })
  const raised = (width: number, low: number, high: number, along: number) => {
    add(width, high - low, 0.03, [along, (low + high) / 2, 0.02])
    add(width - 0.12, high - low - 0.12, 0.03, [along, (low + high) / 2, 0.035])
  }
  add(FRONT.width, FRONT.sill, 0.14, [0, FRONT.sill / 2, -0.07], batch)
  add(FRONT.width, FRONT.top - FRONT.head, 0.2, [0, (FRONT.head + FRONT.top) / 2, -0.03], batch)
  add(FRONT.width + 0.2, 0.07, 0.36, [0, FRONT.top, 0.05])
  add(FRONT.width + 0.1, 0.05, 0.26, [0, FRONT.top - 0.07, 0.02])
  add(FRONT.width, 0.04, 0.24, [0, FRONT.head, 0])
  for (const side of [-1, 1]) {
    add(0.18, FRONT.top, 0.16, [side * (FRONT.width / 2 - 0.09), FRONT.top / 2, 0.03])
    add(0.24, 0.14, 0.2, [side * (FRONT.width / 2 - 0.09), 0.07, 0.03])
  }
  const doorAt = doorSide * (FRONT.width / 2 - 0.18 - FRONT.door / 2)
  const window = { width: FRONT.width - 0.36 - FRONT.door, middle: -doorSide * FRONT.door / 2 }
  add(window.width, 0.06, 0.26, [window.middle, FRONT.sill, 0.02])
  for (const side of [-1, 1]) raised(window.width / 2 - 0.1, 0.12, FRONT.sill - 0.09, window.middle + side * window.width / 4)
  raised(FRONT.door - 0.2, 0.12, FRONT.sill - 0.09, doorAt)
  for (const at of [doorAt - FRONT.door / 2, doorAt + FRONT.door / 2]) add(0.07, FRONT.head, 0.12, [at, FRONT.head / 2, -0.02])
  for (const third of [-1, 1]) add(0.035, FRONT.head - FRONT.sill, 0.06, [window.middle + third * window.width / 6, (FRONT.sill + FRONT.head) / 2, -0.05])
  add(window.width, 0.035, 0.06, [window.middle, FRONT.head - 0.36, -0.05])
  if (isBoarded) {
    add(FRONT.width, FRONT.head - FRONT.sill, 0.05, [0, (FRONT.sill + FRONT.head) / 2, -0.06], batch)
    for (let board = 0; board < 4; board++) raised(window.width / 4 - 0.05, FRONT.sill + 0.08, FRONT.head - 0.08, window.middle + (board - 1.5) * window.width / 4)
    raised(FRONT.door - 0.2, FRONT.sill + 0.02, FRONT.head - 0.1, doorAt)
  } else detail.add(m.glass, new PlaneGeometry(FRONT.width, FRONT.head - FRONT.sill), { at: [x, y + (FRONT.sill + FRONT.head) / 2, -0.06] })
}

const buildFront = (batch: Batch, detail: Batch, m: Materials, paint: ReturnType<typeof paints>, awnings: Awnings, stone: Material, front: Front, x: number, y: number) => {
  const wall = (...openings: Opening[]) => wallAround(batch, detail, m, stone, x, y, openings)
  const doorSide = (seed: number) => seed % 2 === 0 ? 1 : -1
  return match(front)
    .with({ kind: 'shop' }, ({ tint, paint: colour, seed, hasAwning }) => {
      wall({ middle: 0, width: FRONT.width, bottom: 0, top: 2.64 })
      fillRoom(batch, detail, paint, tint, seed, x, y)
      buildShopfront(batch, detail, m, colour, x, y, doorSide(seed), false)
      if (hasAwning) awnings[(['red', 'green', 'blue'] as const)[seed % 3]!].push({ at: [x, y + 2.2, 0.5], scale: 0.86 })
    })
    .with({ kind: 'dream shop' }, () => {
      wall({ middle: 0, width: 0.95, bottom: 0, top: 2.1 })
      batch.add(paint(LIGHT.white.clone().multiplyScalar(7)), block(0.9, 0.05, 0.08), { at: [x, y + 2.3, 0.1] })
      detail.add(m.bronze, block(1, 0.05, 0.16), { at: [x, y + 2.35, 0.06] })
    })
    .with({ kind: 'boarded shop' }, ({ paint: colour, seed }) => {
      wall({ middle: 0, width: FRONT.width, bottom: 0, top: 2.64 })
      buildShopfront(batch, detail, m, colour, x, y, doorSide(seed), true)
    })
    .with({ kind: 'windows' }, ({ lit }) => {
      const spots = [-BAY / 4, BAY / 4]
      wall(...spots.map(middle => ({ middle, ...WINDOW })))
      spots.forEach((middle, i) => {
        const light = lit[i] ?? 'dark'
        buildWindow(batch, detail, m, light === 'dark' ? m.night : paint(LIGHT[light].clone().multiplyScalar(0.7)), x + middle, y)
      })
    })
    .exhaustive()
}

const buildFacade = (batch: Batch, detail: Batch, m: Materials, paint: ReturnType<typeof paints>, awnings: Awnings, wall: Material, storeys: Facade, left: number) => {
  storeys.forEach((fronts, storey) => {
    const y = storey * STOREY
    fronts.forEach((front, bay) => buildFront(batch, detail, m, paint, awnings, wall, front, left + (bay + 0.5) * BAY, y))
    const width = fronts.length * BAY
    batch.add(m.concrete, block(width, 0.28, 0.16), { at: [left + width / 2, y + STOREY - 0.14, 0.06] })
  })
}

const buildBalconies = (batch: Batch, detail: Batch, m: Materials) => {
  const pole = (x: number, z: number, height: number) => detail.add(m.bronze, new CylinderGeometry(0.045, 0.045, height, 8), { at: [x, height / 2, z] })
  const rail = (from: Metres, to: Metres) => {
    const length = Math.hypot(to[0] - from[0], to[2] - from[2])
    const turn: Metres = [0, Math.abs(to[2] - from[2]) > 0.01 ? 90 : 0, 0]
    const middle = (height: number): Metres => [(from[0] + to[0]) / 2, from[1] + height, (from[2] + to[2]) / 2]
    detail.add(m.railing, tiled(length, 0.85), { at: middle(0.55), turn })
    for (const height of [0.12, 1, 1.08]) detail.add(m.bronze, block(length, 0.045, 0.045), { at: middle(height), turn })
    const posts = Math.max(1, Math.round(length / 1.33))
    for (let i = 0; i <= posts; i++) detail.add(m.bronze, block(0.04, 1.08, 0.04), {
      at: [from[0] + (to[0] - from[0]) * i / posts, from[1] + 0.54, from[2] + (to[2] - from[2]) * i / posts],
    })
  }

  for (let bay = 0; bay <= BAYS; bay++) pole(LEFT + bay * BAY, BALCONY, TOP + 1.4)
  for (const { from, to, bottom } of flights) for (const x of [from, to]) if (bottom < STOREY * 2) pole(x, OUTER, x === to ? TOP - STOREY + 1.1 : TOP - STOREY * 2 + 1.1)

  for (const { y, landings, railings } of balconies) {
    batch.add(m.mesh, tiled(RIGHT - LEFT, BALCONY), { at: [CENTRE, y, BALCONY / 2], turn: [-90, 0, 0] })
    for (const z of [0.08, BALCONY]) batch.add(m.bronze, block(RIGHT - LEFT, 0.14, 0.06), { at: [CENTRE, y - 0.08, z] })
    for (let x = LEFT; x <= RIGHT; x += 2) detail.add(m.bronze, block(0.05, 0.1, BALCONY), { at: [x, y - 0.07, BALCONY / 2] })
    for (const [low, high] of landings) {
      batch.add(m.mesh, tiled(high - low, LANE), { at: [(low + high) / 2, y, (BALCONY + OUTER) / 2], turn: [-90, 0, 0] })
      detail.add(m.bronze, block(high - low, 0.14, 0.06), { at: [(low + high) / 2, y - 0.08, OUTER] })
    }
    for (const [from, to] of railings) rail(from, to)
  }
}

/** A flat sheet whose UVs are in metres. */
const tiled = (width: number, height: number) => {
  const sheet = new PlaneGeometry(width, height)
  const uv = sheet.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * height)
  return sheet
}

const buildStairs = (batch: Batch, m: Materials) => {
  const STEPS = 17
  for (const { from, to, bottom, z } of flights) {
    const run = to - from
    const slope = Math.atan2(STOREY, run) * 180 / Math.PI
    const length = Math.hypot(run, STOREY)
    const middle: Metres = [(from + to) / 2, bottom + STOREY / 2, z]
    for (let step = 1; step <= STEPS; step++) {
      batch.add(m.mesh, tiled(0.27, LANE - 0.06), { at: [from + run * (step - 0.5) / STEPS, bottom + STOREY * step / STEPS, z], turn: [-90, 0, 0] })
    }
    for (const side of [-1, 1]) {
      const at = (up: number): Metres => [middle[0], middle[1] + up, z + side * (LANE / 2 - 0.03)]
      batch.add(m.bronze, block(length, 0.2, 0.035), { at: at(0), turn: [0, 0, slope] })
      batch.add(m.bronze, block(length, 0.04, 0.04), { at: at(1), turn: [0, 0, slope] })
      for (let i = 0; i <= 4; i++) batch.add(m.bronze, block(0.035, 1, 0.035), { at: [from + run * i / 4, bottom + STOREY * i / 4 + 0.5, at(0)[2]] })
    }
  }
}

const buildCornice = (batch: Batch, m: Materials, middle: number, width: number, top: number) => {
  for (const [lift, out, height] of [[0, 0.16, 0.3], [0.62, 0.62, 0.2], [0.82, 0.78, 0.16]] as const) batch.add(m.concrete, block(width, height, WALL + out), { at: [middle, top + lift + height / 2, (out - WALL) / 2] })
  batch.add(m.concrete, block(width, 0.62, WALL + 0.06), { at: [middle, top + 0.31, -WALL / 2 + 0.03] })
  for (let x = -width / 2 + 0.3; x < width / 2; x += 0.8) batch.add(m.concrete, block(0.2, 0.34, 0.42), { at: [middle + x, top + 0.46, 0.2] })
}

/** A plain wall of big sandstone flags, like the back of a ministry. */
const buildBlankWall = (batch: Batch, detail: Batch, m: Materials, { from, to, z, turn }: { from: number; to: number; z: number; turn: number }) => {
  const random = dice(from)
  const { slab, height } = BLANK
  const put = (material: Material, w: number, h: number, d: number, along: number, up: number, out: number, into: Batch) => {
    const at: Metres = turn === 180 ? [along, up, z - out] : [z - out, up, along]
    into.add(material, block(w, h, d), { at, turn: [0, turn, 0] })
  }
  for (let row = 0; row * slab.height < height; row++) for (let left = from - (row % 2) * slab.width / 2; left < to; left += slab.width) {
    const [low, high] = [Math.max(left, from), Math.min(left + slab.width, to)]
    if (high - low > 0.01) put(random.pick([m.sandstone[0]!, m.sandstone[1]!, m.sandstone[2]!]), high - low - 0.008, slab.height - 0.008, 0.4, (low + high) / 2, (row + 0.5) * slab.height, -0.2, batch)
  }
  put(m.joint, to - from, height, 0.02, (from + to) / 2, height / 2, -0.03, detail)
  put(m.sandstone[0]!, to - from, 0.3, 0.5, (from + to) / 2, height + 0.4, -0.2, batch)
}

const buildRoof = (batch: Batch, m: Materials, middle: number, width: number, top: number) => {
  batch.add(m.zinc, block(width, 3.4, 0.12), { at: [middle, top + 2.5, -0.75], turn: [-16, 0, 0] })
  for (let x = middle - width / 2 + BAY / 2; x < middle + width / 2; x += BAY) {
    batch.add(m.concrete, block(1.3, 1.9, 1.1), { at: [x, top + 2.1, -0.75] })
    batch.add(m.night, block(0.85, 1.3, 0.04), { at: [x, top + 2.1, -0.18] })
    batch.add(m.zinc, block(1.5, 0.12, 1.3), { at: [x, top + 3.1, -0.7] })
  }
}

const placePlants = async (): Promise<Object3D> => {
  const random = dice(41)
  const spots = Array.from({ length: STOREYS - 1 }, (_, i) => i + 1).flatMap(storey => Array.from({ length: BAYS * 2 }, (_, i) => i)
    .filter(() => random.chance(0.2))
    .map((i): Placement => ({ at: [LEFT + 0.7 + i * BAY / 2, storey * STOREY, BALCONY - 0.34], turn: [0, random.between(0, 360), 0], scale: random.between(0.6, 0.95) })))
  return scatter(await model('pottedPlant'), spots)
}

/** The far end of the alley fades into this, so that nobody can see where it goes. */
const buildHaze = () => {
  const curtain = new PlaneGeometry(60, 70, 1, 10)
  const heights = curtain.getAttribute('position')
  const colours = Array.from({ length: heights.count }, (_, i) => [HAZE.r, HAZE.g, HAZE.b, 1 - MathUtils.smoothstep(heights.getY(i), -22, 30)]).flat()
  curtain.setAttribute('color', new Float32BufferAttribute(colours, 4))
  const haze = new Mesh(curtain, new MeshBasicMaterial({ vertexColors: true, transparent: true, fog: false, depthWrite: false }))
  haze.position.set(RIGHT + 1, 34, 4)
  haze.rotation.y = -Math.PI / 2
  return haze
}

type Car = { body: Object3D; velocity: number; noise: ReturnType<typeof carNoise> }
const LANES = [{ x: STREET.kerb - 4.2, velocity: -13 }, { x: STREET.far + 4.2, velocity: 12 }] as const
const [SIGHT, HIT] = [62, { reach: 2.6, speed: 19 }]

/** Taxis go by now and then. Anyone who steps into the road meets one. */
const buildTraffic = async (random: ReturnType<typeof dice>) => {
  const taxi = await model('taxi')
  const garage = new Group()
  const cars: Car[] = []
  const send = (x: number, z: number, velocity: number) => {
    const body = taxi.clone()
    body.position.set(x, 0, z)
    body.rotation.y = velocity > 0 ? 0 : Math.PI
    garage.add(body)
    const car = { body, velocity, noise: carNoise() }
    cars.push(car)
    return car
  }
  const retire = (car: Car) => {
    garage.remove(car.body)
    car.noise.stop()
    cars.splice(cars.indexOf(car), 1)
  }
  let [wait, chaser]: [number, Car | undefined] = [2, undefined]
  return {
    garage,
    clear() { while (cars[0]) retire(cars[0]); chaser = undefined },
    /** Whether a taxi has just hit the player. */
    drive(seconds: number, feet: Vector3, looking: Vector3): boolean {
      wait -= seconds
      if (wait < 0) {
        const { x, velocity } = random.pick(LANES)
        send(x, -Math.sign(velocity) * SIGHT, velocity)
        wait = random.between(5, 13)
      }
      const isInRoad = feet.x < STREET.kerb - 2 && feet.x > STREET.far + 2
      if (isInRoad && !chaser) {
        chaser = send(feet.x, feet.z + 46, -HIT.speed)
        honk()
      }
      if (chaser && isInRoad) chaser.body.position.x += (feet.x - chaser.body.position.x) * (1 - Math.exp(-3 * seconds))

      let isHit = false
      for (const car of [...cars]) {
        car.body.position.z += car.velocity * seconds
        const way = car.body.position.clone().sub(feet).setY(0)
        const right = way.clone().normalize().dot(new Vector3(-looking.z, 0, looking.x).normalize())
        car.noise.move(way.length(), right, way.z * car.velocity < 0)
        isHit ||= isInRoad && Math.abs(way.z) < HIT.reach && Math.abs(way.x) < 1.2
        if (Math.abs(car.body.position.z) > SIGHT + 4) {
          if (car === chaser) chaser = undefined
          retire(car)
        }
      }
      return isHit
    },
  }
}

/** Where the shop's own floor plan sits in the alley. */
const TO_SHOP = new Vector3(SHOP_DOOR[0] - DOOR.x, SHOP_DOOR[1], -0.12)

const STRIDE = 0.78

export const street: DreamScene = {
  name: 'street',
  shot: { feet: [-11.6, 0, 6.3], yaw: -46, pitch: 38, fov: 82 },
  picturedAt: 0,
  ending: 'cut',
  closeUps: {
    behind: { shot: { feet: [-11.6, 0, 5], yaw: 95, pitch: 6, fov: 78 }, picturedAt: 0 },
    along: { shot: { feet: [-9, 0, 5.4], yaw: -84, pitch: 8, fov: 72 }, picturedAt: 0 },
    taxi: { shot: { feet: [-21, 0, 4], yaw: 178, pitch: 0, fov: 72 }, picturedAt: 2 },
    door: { shot: { feet: [0.7, 3 * STOREY, 1.45], yaw: 14, pitch: -3, fov: 72 }, picturedAt: 0 },
  },
  async load(stage) {
    const scene = new Scene()
    const [m, sunset] = await Promise.all([loadMaterials(), sky('sunset')])
    scene.background = sunset
    scene.backgroundIntensity = 1.1
    scene.backgroundRotation.y = SUN_IN_PHOTO - Math.atan2(SUN.z, SUN.x)

    const [batch, detail] = [new Batch(), new Batch()]
    const paint = paints()
    const awnings = noAwnings()
    buildFacade(batch, detail, m, paint, awnings, m.stone, facade, LEFT)
    buildFacade(batch, detail, m, paint, awnings, m.dark, planFacade(5, 1, 5, 0), LEFT - BAY)
    buildCornice(batch, m, CENTRE, BAYS * BAY, TOP)
    batch.add(m.dark, block(BAYS * BAY + 8, TOP + 0.9, 0.3), { at: [CENTRE - 2, TOP / 2, -14] })
    batch.add(m.dark, block(BAYS * BAY + 8, 0.3, 14), { at: [CENTRE - 2, TOP + 0.6, -7.2] })
    batch.add(m.asphalt, block(100, 0.2, 120), { at: [12, -0.1, 5] })
    batch.add(m.concrete, block(RIGHT - STREET.kerb, 0.12, 1.6), { at: [(RIGHT + STREET.kerb) / 2, 0, 0.8] })
    for (const [x, z, length] of [[STREET.kerb - 0.9, -30, 60], [STREET.kerb - 0.9, OPPOSITE + 30, 60], [STREET.far + 0.9, 0, 120]] as const) batch.add(m.concrete, block(1.8, 0.14, length), { at: [x, 0, z] })
    buildRoof(batch, m, CENTRE, BAYS * BAY, TOP)
    buildBlankWall(batch, detail, m, { from: STREET.kerb, to: RIGHT, z: OPPOSITE, turn: 180 })
    buildBlankWall(batch, detail, m, { from: OPPOSITE, to: OPPOSITE + 36, z: STREET.kerb, turn: -90 })
    buildBalconies(batch, detail, m)
    buildStairs(detail, m)

    const [plants, awning, traffic, souvenirs] = await Promise.all([placePlants(), model('awning'), buildTraffic(dice(3)), theShop()])
    souvenirs.room.position.copy(TO_SHOP)
    const hang = ({ red, green, blue }: Awnings) => [scatter(dyed(awning, '#7a2a24'), red), scatter(dyed(awning, '#2f5240'), green), scatter(dyed(awning, '#2c3f5c'), blue)]
    const neighbour = ({ seed, bays, storeys, at, turn }: (typeof NEIGHBOURS)[number]) => {
      const [solid, fine] = [new Batch(), new Batch()]
      const theirs = noAwnings()
      const [width, height] = [bays * BAY, storeys * STOREY]
      buildFacade(solid, fine, m, paint, theirs, m.dark, planFacade(seed, bays, storeys, 0), -width / 2)
      buildCornice(solid, m, 0, width, height)
      buildRoof(solid, m, 0, width, height)
      solid.add(m.dark, block(width, height, 0.2), { at: [0, height / 2, -1] })
      const [walls, trimmings] = [solid.build(), new Group()]
      trimmings.add(fine.build(), ...hang(theirs))
      for (const half of [walls, trimmings]) half.applyMatrix4(matrix({ at, turn }))
      return { walls, trimmings }
    }
    const neighbours = NEIGHBOURS.map(neighbour)
    const details = [plants, detail.build(), ...neighbours.map(n => n.trimmings), ...hang(awnings), traffic.garage, souvenirs.room]

    const sun = new DirectionalLight(new Color(1, 0.6, 0.3), 5.5)
    sun.position.copy(SUN).multiplyScalar(70).add(new Vector3(4, 14, 3))
    sun.target.position.set(4, 14, 3)
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(4096)
    Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 30, bottom: -26, near: 1, far: 160 })
    sun.shadow.bias = -0.002
    sun.shadow.normalBias = 0.05
    sun.shadow.radius = 3
    scene.add(batch.build(), ...neighbours.map(n => n.walls), ...details, sun, sun.target, buildHaze())

    await bakeLight(stage, scene, { centre: [8, 16, 4.2], size: [84, 34, 8.4], probes: [14, 7, 3], bounces: 1, details })
    await bakeLight(stage, scene, { centre: [-25, 8, 4], size: [17, 18, 110], probes: [3, 2, 8], bounces: 0, details })
    scene.fog = new Fog(HAZE, 15, 58)
    scene.environment = sunset
    scene.environmentRotation.copy(scene.backgroundRotation)
    scene.environmentIntensity = 0.06

    let stepped = 0
    return {
      scene,
      solids: planSolids(),
      look: { film: 'video', exposure: 1.9, bloom: 0.25, grain: 0.07, vignette: 0.4, saturation: 0.08, contrast: 0.12, fringe: 0.0006 },
      startSound() {
        const quiet = cityMurmur()
        return () => { quiet(); traffic.clear() }
      },
      handOver: ({ feet, pose }) => ({ ...pose, feet: feet.clone().sub(TO_SHOP).setY(0).toArray() }),
      update(seconds, { feet, looking, metresWalked }) {
        if (metresWalked - stepped > STRIDE || metresWalked < stepped) {
          stepped = metresWalked
          footstep(feet.y > 0.3 ? 'metal' : 'stone')
        }
        souvenirs.flicker(seconds)
        souvenirs.door.update(seconds, feet.clone().sub(TO_SHOP))
        if (isInShop(feet)) return 'leaving'
        if (!traffic.drive(seconds, feet, looking)) return 'staying'
        traffic.clear()
        return 'again'
      },
    }
  },
}
