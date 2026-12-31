import {
  BackSide, Box3, BoxGeometry, CatmullRomCurve3, Color, CylinderGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Fog, Group, LOD, MathUtils, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RingGeometry, Scene, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type Material, type Object3D,
} from 'three'
import { match } from 'ts-pattern'
import { manifest } from '../../../assets.manifest.ts'
import { material, model, sky, use } from '../../engine/assets.ts'
import type { DreamScene, Metres } from '../../engine/dream.ts'
import { Batch, block, dice, matrix, paintedLight, scatter, type Placement } from '../../engine/kit.ts'
import { bakeLight, blendLight } from '../../engine/light.ts'
import { cityNoise, footstep, hum } from '../../engine/sound.ts'
import { alleysAway, balconies, BALCONY, BENCHES, BOLLARDS, BUILDING, facade, flights, isInShop, LAMPS, LANE, LOOPS_AT, MINISTRY, ministrySteps, MOUTH, nearestDoor, OPPOSITE, OUTER, planFurnishings, planPlants, planSolids, PLANTERS, PLANTS, PLINTH, POLES, REPEAT, RIGHT, ROUNDABOUT, SHOP_DOORS, SIGHT, stretch, STRETCHES, TOP, TREES, TURN } from './alley.ts'
import { DRAWN_ONCE } from '../../engine/stage.ts'
import { buildShutDoor, theShop } from './shop.ts'
import { DOOR } from './shop-plan.ts'
import { furnish, GLOWING, WINDOW_MODELS, type Panel, type Prop, type WindowModel } from './storefronts.ts'
import { BAY, planFacade, STOREY, type Facade, type Front, type Paint, type Tint } from './facade.ts'

const { left: LEFT, bays: BAYS, storeys: STOREYS } = BUILDING
const CENTRE = (LEFT + RIGHT) / 2
const WALL = 0.35
/** The buildings are drawn in lengths this long. */
const LENGTH = 3 * BAY

/** The house on the corner, where the alley's building meets the roundabout. */
const CORNER = { seed: 4, bays: 4, storeys: 6, at: [MOUTH, 0, -8], turn: [0, -90, 0] } as const satisfies { seed: number; bays: number; storeys: number; at: Metres; turn: Metres }

/** The government building's walls have no windows or ornament. */
const BLANK = { height: 41, slab: { width: 2.5, height: 1.15 } }
/** Slab colours start repeating after `vary` columns, in step with the alley. */
const SLABS = { vary: 19, repeat: REPEAT.metres / BLANK.slab.width }

const SUN = new Vector3(-0.9, 0.36, 0.25).normalize()
/** The sun's compass angle in the sky photo, in radians. */
const SUN_IN_PHOTO = 0.94
const HAZE = new Color('#a89d97').multiplyScalar(0.62)

const PAINTS: Record<Paint, string> = { 'bottle green': '#2c5140', oxblood: '#672a2c', navy: '#2c3f5e', black: '#34322f', walnut: '#5e452e' }

const LIGHT: Record<Tint, Color> = {
  white: new Color(0.5, 0.52, 0.46), warm: new Color(0.62, 0.43, 0.25), green: new Color(0.38, 0.5, 0.38),
}

const loadMaterials = async () => {
  const [granite, sandstone, concrete, asphalt, paving] = await Promise.all([
    material('granite', { color: '#a5a29d', roughness: 0.85 }), material('sandstone', { color: '#e2c193', roughness: 0.95 }),
    material('concrete', { color: '#c9c3b6' }), material('asphalt', { color: '#8a8780', roughnessMap: null, roughness: 1 }), material('paving', { color: '#b5b1a8' }),
  ])
  const see = { transparent: true, alphaTest: 0.01, side: DoubleSide, metalness: 0.35, roughness: 0.5, map: null } as const
  const [bronze, mesh, railing] = await Promise.all([material('rust', { color: '#86745a', metalness: 0.45 }), material('mesh', { ...see, color: '#846440' }), material('meshFine', { ...see, color: '#765634' })])
  return {
    stone: granite, dark: Object.assign(granite.clone(), { color: new Color('#837f79') }),
    sandstone: ['#e2c193', '#d9b688', '#e8cba0'].map(color => Object.assign(sandstone.clone(), { color: new Color(color).multiplyScalar(2.1) })),
    // The side by the roundabout is in full sun, so it needs a darker stone to look the same.
    sunnySandstone: ['#d8b88c', '#cfae82', '#dcbf95'].map(color => Object.assign(sandstone.clone(), { color: new Color(color).multiplyScalar(0.8) })),
    concrete, asphalt, paving, mesh, railing,
    bronze,
    oldBronze: new MeshStandardMaterial({ color: '#3f2f1e', metalness: 0.35, roughness: 0.55 }),
    joinery: new MeshStandardMaterial({ color: '#d3cbb8', roughness: 0.6 }),
    zinc: new MeshStandardMaterial({ color: '#5f6a70', roughness: 0.5, metalness: 0.3 }),
    glass: new MeshStandardMaterial({ color: '#59666a', transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0.4, depthWrite: false }),
    kerb: new MeshStandardMaterial({ color: '#8f8c84', roughness: 1, side: DoubleSide }),
    joint: new MeshStandardMaterial({ color: '#35322f', roughness: 1 }),
    night: new MeshStandardMaterial({ color: '#0c1014', roughness: 0.12, metalness: 0.6 }),
  }
}
const paintwork = new Map(Object.entries(PAINTS).map(([name, color]) => [name, new MeshStandardMaterial({ color, roughness: 0.4 })]))
type Materials = Awaited<ReturnType<typeof loadMaterials>>

/** A prop in a shop window. `light` already includes the prop's dye. */
type Shown = { prop: Prop; at: Metres; light: Color }
/** Awnings by colour, and the things in the shop windows. */
type Fittings = Record<'red' | 'green' | 'blue', Placement[]> & { shown: Shown[] }
const noFittings = (): Fittings => ({ red: [], green: [], blue: [], shown: [] })

/** The room behind a shop window. Its light is painted on, because nobody walks in. */
const fillRoom = (batch: Batch, detail: Batch, fittings: Fittings, { trade, tint, seed }: Extract<Front, { kind: 'shop' }>, x: number, y: number) => {
  const { shell, panels, props, lights } = furnish(trade, seed)
  const into = (to: Batch, colour: Color, size: Metres, at: Metres) => to.add(colour, new BoxGeometry(...size), { at: [x + at[0], y + at[1], at[2]] })
  const lit = ({ colour, shade }: Panel) => new Color(colour).multiply(LIGHT[tint]).multiplyScalar(shade)
  for (const panel of shell) into(batch, lit(panel), panel.size, panel.at)
  for (const panel of panels) into(detail, lit(panel), panel.size, panel.at)
  for (const { size, at } of lights) into(batch, LIGHT[tint].clone().multiplyScalar(9), size, at)
  for (const prop of props) fittings.shown.push({
    prop, at: [x + prop.at[0], y + prop.at[1], prop.at[2]],
    light: GLOWING.has(prop.model) ? new Color(3, 3, 3) : new Color(prop.dye ?? 'white').multiply(LIGHT[tint]).multiplyScalar(1.25 * (prop.lift ?? 1)),
  })
}

const dyed = (cloth: Object3D, colour: string): Object3D => {
  const copy = cloth.clone()
  copy.traverse(part => { if (part instanceof Mesh) part.material = new MeshStandardMaterial({ color: colour, roughness: 0.9, side: DoubleSide }) })
  return copy
}

/** The things in shop windows are too small to make out from further than this. */
const SHOWN_WITHIN = 18

/** Groups the things in shop windows by place, so that only those near the player are drawn. */
const fillWindows = (models: ReadonlyMap<WindowModel, Object3D>, shown: readonly Shown[]): Object3D[] =>
  [...Map.groupBy(shown, ({ at: [x, y] }) => `${Math.floor(x / LENGTH)} ${Math.floor(y / STOREY)}`).values()].map(near => {
    const centre = new Box3().setFromPoints(near.map(({ at }) => new Vector3(...at))).getCenter(new Vector3())
    const things = new Group()
    for (const [id, same] of Map.groupBy(near, ({ prop }) => prop.model)) {
      const placements = same.map(({ prop, at }): Placement => ({ ...prop, at: [at[0] - centre.x, at[1] - centre.y, at[2] - centre.z] }))
      things.add(scatter(models.get(id)!, placements, same.map(({ light }) => light)))
    }
    const level = new LOD()
    level.position.copy(centre)
    level.addLevel(things)
    level.addLevel(new Group(), SHOWN_WITHIN)
    return level
  })

const loadFittings = async () => {
  const [awning, ...inWindows] = await Promise.all([model('awning'), ...WINDOW_MODELS.map(async id => [id, paintedLight(await model(id), GLOWING.has(id))] as const)])
  const [redCloth, greenCloth, blueCloth] = [dyed(awning, '#7a2a24'), dyed(awning, '#2f5240'), dyed(awning, '#2c3f5c')]
  const models = new Map(inWindows)
  return ({ red, green, blue, shown }: Fittings): Object3D[] =>
    [scatter(redCloth, red), scatter(greenCloth, green), scatter(blueCloth, blue), ...fillWindows(models, shown)]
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
const buildWindow = (batch: Batch, detail: Batch, m: Materials, pane: Material | Color, x: number, y: number) => {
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

const buildFront = (batch: Batch, detail: Batch, m: Materials, fittings: Fittings, stone: Material, front: Front, x: number, y: number) => {
  const wall = (...openings: Opening[]) => wallAround(batch, detail, m, stone, x, y, openings)
  const doorSide = (seed: number) => seed % 2 === 0 ? 1 : -1
  return match(front)
    .with({ kind: 'shop' }, shop => {
      wall({ middle: 0, width: FRONT.width, bottom: 0, top: 2.64 })
      fillRoom(batch, detail, fittings, shop, x, y)
      buildShopfront(batch, detail, m, shop.paint, x, y, doorSide(shop.seed), false)
      if (shop.hasAwning) fittings[(['red', 'green', 'blue'] as const)[shop.seed % 3]!].push({ at: [x, y + 2.2, 0.5], scale: 0.86 })
    })
    .with({ kind: 'dream shop' }, () => {
      wall({ middle: 0, width: 0.95, bottom: 0, top: 2.1 })
      const [width, height, trim] = [0.95, 2.1, 0.09]
      for (const side of [-1, 1]) batch.add(m.joinery, block(trim, height + trim, 0.08), { at: [x + side * ((width + trim) / 2 - 0.004), y + (height + trim) / 2, 0.02] })
      batch.add(m.joinery, block(width, trim, 0.08), { at: [x, y + height + trim / 2, 0.02] })
      batch.add(LIGHT.white.clone().multiplyScalar(7), block(0.9, 0.05, 0.08), { at: [x, y + 2.3, 0.1] })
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
        buildWindow(batch, detail, m, light === 'dark' ? m.night : LIGHT[light].clone().multiplyScalar(0.7), x + middle, y)
      })
    })
    .exhaustive()
}

const buildFacade = (batch: Batch, detail: Batch, m: Materials, fittings: Fittings, wall: Material, storeys: Facade, left: number) => {
  storeys.forEach((fronts, storey) => {
    const y = storey * STOREY
    fronts.forEach((front, bay) => buildFront(batch, detail, m, fittings, wall, front, left + (bay + 0.5) * BAY, y))
    const width = fronts.length * BAY
    batch.add(m.concrete, block(width, 0.28, 0.16), { at: [left + width / 2, y + STOREY - 0.14, 0.06] })
  })
}

const scaffolding = (batch: Batch, detail: Batch, m: Materials) => ({
  pole(x: number) {
    const height = TOP + 1.4
    const pole = new CylinderGeometry(0.045, 0.045, height, 8)
    const uv = pole.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.28, uv.getY(i) * height)
    detail.add(m.bronze, pole, { at: [x, height / 2, BALCONY] })
  },
  deck(from: number, to: number, y: number) {
    const [width, middle] = [to - from, (from + to) / 2]
    batch.add(m.mesh, tiled(width, BALCONY), { at: [middle, y, BALCONY / 2], turn: [-90, 0, 0] })
    for (const z of [0.08, BALCONY]) batch.add(m.bronze, block(width, 0.14, 0.06), { at: [middle, y - 0.08, z] })
    for (let x = from; x < to; x += 2) detail.add(m.bronze, block(0.05, 0.1, BALCONY), { at: [x, y - 0.07, BALCONY / 2] })
  },
  rail(from: Metres, to: Metres) {
    const length = Math.hypot(to[0] - from[0], to[2] - from[2])
    const turn: Metres = [0, Math.abs(to[2] - from[2]) > 0.01 ? 90 : 0, 0]
    const middle = (height: number): Metres => [(from[0] + to[0]) / 2, from[1] + height, (from[2] + to[2]) / 2]
    detail.add(m.railing, tiled(length, 0.85), { at: middle(0.55), turn })
    for (const height of [0.12, 1, 1.08]) detail.add(m.bronze, block(length, 0.045, 0.045), { at: middle(height), turn })
    const posts = Math.max(1, Math.round(length / 1.33))
    for (let i = 0; i <= posts; i++) detail.add(m.bronze, block(0.04, 1.08, 0.04), {
      at: [from[0] + (to[0] - from[0]) * i / posts, from[1] + 0.54, from[2] + (to[2] - from[2]) * i / posts],
    })
  },
})

const buildBalconies = (batch: Batch, detail: Batch, m: Materials) => {
  const { pole, deck, rail } = scaffolding(batch, detail, m)
  for (const x of POLES.filter(x => x <= RIGHT)) pole(x)
  for (const { y, landings, railings } of balconies) {
    deck(LEFT, RIGHT, y)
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

/** A plain wall of big sandstone flags. */
const buildBlankWall = (batch: Batch, detail: Batch, m: Materials, { from, to, z, turn, stones, origin = from }: { from: number; to: number; z: number; turn: number; stones: readonly Material[]; origin?: number }) => {
  const { slab, height } = BLANK
  const put = (material: Material, w: number, h: number, d: number, along: number, up: number, out: number, into: Batch) => {
    const at: Metres = turn === 180 ? [along, up, z - out] : [z - out, up, along]
    into.add(material, block(w, h, d), { at, turn: [0, turn, 0] })
  }
  const JOINT = 0.012
  for (let row = 0; row * slab.height < height; row++) put(m.joint, to - from, JOINT, JOINT, (from + to) / 2, row * slab.height, 0, detail)
  for (let row = 0; row * slab.height < height; row++) for (let column = 0; ; column++) {
    const left = origin + (column - (row % 2) / 2) * slab.width
    const [low, high] = [Math.max(left, from), Math.min(left + slab.width, to)]
    if (left >= to) break
    if (high - low < 0.01) continue
    const random = dice(row * 997 + (column < SLABS.vary ? column : SLABS.vary + (column - SLABS.vary) % SLABS.repeat))
    put(random.pick([stones[0]!, stones[1]!, stones[2]!]), high - low, slab.height, 0.4, (low + high) / 2, (row + 0.5) * slab.height, -0.2, batch)
    if (left >= from - 0.001) put(m.joint, JOINT, slab.height, JOINT, left, (row + 0.5) * slab.height, 0, detail)
  }
  put(stones[0]!, to - from, 0.3, 0.5, (from + to) / 2, height + 0.4, -0.2, batch)
}

/** Broad steps up to tall bronze doors that are always shut. */
const buildMinistry = (batch: Batch, detail: Batch, m: Materials) => {
  const [stone, dark] = [m.sunnySandstone[2]!, m.sunnySandstone[1]!]
  for (const { centre, size } of ministrySteps()) batch.add(stone, block(...size), { at: centre })
  const floor = MINISTRY.steps * MINISTRY.rise
  const put = (material: Material, wide: number, tall: number, deep: number, along: number, up: number, out: number, into = batch) =>
    into.add(material, block(deep, tall, wide), { at: [MOUTH - out, floor + up, MINISTRY.z + along] })
  for (const side of [-1, 1]) {
    put(dark, 1.3, 1.5, 2.6, side * (MINISTRY.width / 2 + 1.1), 0.75 - floor, 1.3)
    put(stone, 1.5, 0.18, 2.8, side * (MINISTRY.width / 2 + 1.1), 1.59 - floor, 1.4)
    for (const along of [1.95, 3.7]) {
      put(stone, 0.95, 9.4, 0.5, side * along, 4.7, 0.25)
      put(dark, 1.15, 0.4, 0.62, side * along, 0.2, 0.31)
      put(dark, 1.15, 0.3, 0.62, side * along, 9.3, 0.31)
    }
  }
  put(stone, 9.4, 1.5, 0.75, 0, 10.2, 0.37)
  put(dark, 9.9, 0.32, 1.15, 0, 11.1, 0.57)
  put(stone, 8.4, 0.8, 0.5, 0, 11.6, 0.25)
  put(m.night, 2.9, 6.4, 0.1, 0, 3.2, 0.03)
  for (const side of [-1, 1]) {
    put(m.oldBronze, 1.3, 6, 0.12, side * 0.67, 3, 0.1)
    for (let panel = 0; panel < 5; panel++) {
      put(m.oldBronze, 0.98, 0.94, 0.06, side * 0.67, 0.68 + panel * 1.16, 0.19, detail)
      put(m.oldBronze, 0.62, 0.58, 0.05, side * 0.67, 0.68 + panel * 1.16, 0.24, detail)
    }
    put(m.oldBronze, 0.05, 0.9, 0.09, side * 0.12, 1.25, 0.27, detail)
    put(dark, 0.3, 6.6, 0.24, side * 1.55, 3.3, 0.12)
  }
  put(dark, 3.5, 0.4, 0.4, 0, 6.7, 0.2)
}

const buildRoof = (batch: Batch, m: Materials, middle: number, width: number, top: number) => {
  batch.add(m.zinc, block(width, 3.4, 0.12), { at: [middle, top + 2.5, -0.75], turn: [-16, 0, 0] })
  for (let x = middle - width / 2 + BAY / 2; x < middle + width / 2; x += BAY) {
    batch.add(m.concrete, block(1.3, 1.9, 1.1), { at: [x, top + 2.1, -0.75] })
    batch.add(m.night, block(0.85, 1.3, 0.04), { at: [x, top + 2.1, -0.18] })
    batch.add(m.zinc, block(1.5, 0.12, 1.3), { at: [x, top + 3.1, -0.7] })
  }
}

const placePlants = async (spots: readonly Placement[]): Promise<Object3D> => scatter(await model('pottedPlant'), spots)

/** Once the player is this far along x, haze hides everything behind them. */
const HAZED = LOOPS_AT - REPEAT.metres

/** Haze at the edge of sight, ahead of the player and behind. It hides the entrance when they look back. */
const buildHaze = () => {
  const curtain = () => {
    const sheet = new PlaneGeometry(60, 140, 1, 40)
    const heights = sheet.getAttribute('position')
    const colours = Array.from({ length: heights.count }, (_, i) => [HAZE.r, HAZE.g, HAZE.b, 1 - MathUtils.smoothstep(heights.getY(i), -22, 30)]).flat()
    sheet.setAttribute('color', new Float32BufferAttribute(colours, 4))
    const haze = new Mesh(sheet, new MeshBasicMaterial({ vertexColors: true, transparent: true, fog: false, depthWrite: false }))
    haze.position.set(RIGHT + 1, 34, 4)
    // Drawn first, or the see-through scaffolding mesh hides it.
    haze.renderOrder = -1
    return haze
  }
  const [ahead, behind] = [curtain(), curtain()]
  ahead.rotation.y = -Math.PI / 2
  behind.rotation.y = Math.PI / 2
  behind.layers.set(DRAWN_ONCE)
  return {
    curtains: [ahead, behind],
    follow(x: number) {
      const deep = MathUtils.smoothstep(x, REPEAT.from, HAZED)
      // High enough to hide the tallest wall beyond.
      for (const curtain of [ahead, behind]) curtain.position.y = 34 + deep * (BLANK.height - 12)
      ahead.position.x = Math.max(RIGHT + 1, x + SIGHT - 1)
      behind.position.x = x - SIGHT + 1
      behind.material.opacity = deep
      behind.visible = deep > 0
    },
  }
}

const buildStretches = async (m: Materials, hang: (fittings: Fittings) => Object3D[], floor: number): Promise<Group> => {
  const [batch, detail, fittings] = [new Batch(), new Batch(), noFittings()]
  const [from, to] = [RIGHT, RIGHT + REPEAT.metres]
  const middle = (from + to) / 2
  buildFacade(batch, detail, m, fittings, m.stone, stretch, from)
  buildCornice(batch, m, middle, REPEAT.metres, TOP)
  buildRoof(batch, m, middle, REPEAT.metres, TOP)
  layGround(batch, m, from, to, floor)
  buildBlankWall(batch, detail, m, { from, to, origin: MOUTH + 0.4, z: OPPOSITE, turn: 180, stones: m.sandstone })
  // Nobody can climb up here, so the shops higher up are never seen close to.
  fittings.shown = fittings.shown.filter(({ at: [, y] }) => y < SHOWN_WITHIN)
  const { pole, deck, rail } = scaffolding(batch, detail, m)
  for (let bay = 1; bay <= REPEAT.bays; bay++) pole(from + bay * BAY)
  for (const { y } of balconies) {
    deck(from, to, y)
    rail([from, y, BALCONY], [to, y, BALCONY])
  }
  const one = new Group()
  one.add(batch.build(LENGTH), detail.build(LENGTH), ...hang(fittings), await placePlants(planPlants(BAYS, REPEAT.bays)))
  const all = new Group()
  for (let i = 0; i < STRETCHES; i++) {
    const copy = one.clone()
    copy.position.x = i * REPEAT.metres
    all.add(copy)
  }
  all.traverse(part => { part.layers.set(DRAWN_ONCE); part.castShadow = false })
  return all
}

const layGround = (batch: Batch, m: Materials, from: number, to: number, floor: number) => {
  batch.add(m.paving, block(to - from, 0.2, OPPOSITE + 0.4), { at: [(from + to) / 2, floor - 0.1, OPPOSITE / 2 + 0.2] })
  batch.add(m.concrete, block(to - from, 0.12, 1.6), { at: [(from + to) / 2, floor - 0.02, 0.8] })
}

/**
 * One alley's slice of a ring around the middle of the roundabout.
 * A whole number of texture `tile`s goes round each slice, so that neighbouring slices join up.
 */
const ringSlice = (inner: number, outer: number, height: number, tile = 1) => {
  const half = TURN * Math.PI / 360
  const ring = new RingGeometry(inner, outer, 36, 6, -half, half * 2)
  const across = Math.max(1, Math.round(half * (inner + outer) / tile)) * tile
  const [position, uv] = [ring.getAttribute('position'), ring.getAttribute('uv')]
  for (let i = 0; i < position.count; i++) {
    const [x, y] = [position.getX(i), position.getY(i)]
    uv.setXY(i, i % 37 / 36 * across, Math.hypot(x, y))
  }
  return ring.rotateX(-Math.PI / 2).translate(ROUNDABOUT.x, height, ROUNDABOUT.z)
}
const KERB = 0.06
/** Radii of the rings of brick. Thin bands of stone divide them. */
const PAVED = { middle: [0, 2.6, 4.2, 6.2, ROUNDABOUT.plaza], outside: [ROUNDABOUT.road, 22, ROUNDABOUT.front + 0.4, ROUNDABOUT.front * 1.3] } as const
const BAND = 0.16

/** The part of the roundabout that belongs to this alley. The other alleys draw the rest. */
const buildRoundabout = async (batch: Batch, m: Materials): Promise<Object3D[]> => {
  const { x, z, plaza, road } = ROUNDABOUT
  const here: Placement = { at: [0, 0, 0] }
  batch.add(m.asphalt, ringSlice(plaza, road, 0, manifest.materials.asphalt.metres), here)
  for (const rings of [PAVED.middle, PAVED.outside]) rings.slice(1).forEach((outer, i) => {
    batch.add(m.paving, ringSlice(rings[i]!, outer, KERB, manifest.materials.paving.metres), here)
    if (i > 0) batch.add(m.kerb, ringSlice(rings[i]! - BAND / 2, rings[i]! + BAND / 2, KERB + 0.004), here)
  })
  const [white, yellow] = [new MeshStandardMaterial({ color: '#cfcfc8', roughness: 0.8 }), new MeshStandardMaterial({ color: '#c9a227', roughness: 0.8 })]
  for (const [radius, out] of [[plaza, 1], [road, -1]] as const) {
    batch.add(m.kerb, ringSlice(radius - 0.12, radius + 0.12, KERB + 0.01), here)
    const half = TURN * Math.PI / 360
    const face = new CylinderGeometry(radius + out * 0.12, radius + out * 0.12, KERB + 0.03, 18, 1, true, Math.PI / 2 - half, half * 2)
    batch.add(m.kerb, face, { at: [x, KERB / 2, z] })
    for (const lane of [0.32, 0.52]) batch.add(yellow, ringSlice(radius + out * lane - 0.04, radius + out * lane + 0.04, 0.012), here)
  }
  const lanes = (plaza + road) / 2
  for (let i = 0; i < 9; i++) {
    const angle = ((i + 0.5) / 9 - 0.5) * TURN
    if (Math.abs(angle) < 9) continue
    const radians = angle * Math.PI / 180
    batch.add(white, block(0.1, 0.01, 1.3), { at: [x + lanes * Math.cos(radians), 0.008, z - lanes * Math.sin(radians)], turn: [0, angle, 0] })
  }
  for (let stripe = plaza + 0.9; stripe < road - 0.6; stripe += 1.15) batch.add(white, block(0.6, 0.01, 3), { at: [x + stripe, 0.008, z] })

  const [bollard, lamp] = await Promise.all([model('bollard'), model('lampPost')])
  return [
    scatter(bollard, BOLLARDS.map(([x, z]): Placement => ({ at: [x, KERB, z] }))),
    scatter(lamp, LAMPS.map(({ at: [x, z], turn }): Placement => ({ at: [x, KERB, z], turn: [0, turn, 0] }))),
  ]
}

/** A spot measured from the centre of the roundabout, facing outwards. */
const ringSpot = (degrees: number, out: number, turn: number, scale = 1): Placement => {
  const radians = degrees * Math.PI / 180
  return { at: [out * Math.cos(radians), KERB, -out * Math.sin(radians)], turn: [0, degrees + turn, 0], scale }
}
/** The circle of soil around each tree, trimmed with brick. */
const BED = { radius: 1.05, trim: 0.2, bricks: 34 }

/** A tree's flared foot and roots. `trunk` is the trunk's radius and `grain` is the height of one repeat of its bark, in metres. */
const growRoots = (bark: Material, trunk: number, grain: number, seed: number): Object3D => {
  const random = dice(seed)
  const angles: number[] = []
  for (let angle = random.between(0, 30); angle < 350; angle += random.between(44, 66)) angles.push(angle * Math.PI / 180)
  const roots = new Batch()

  const [AROUND, RINGS, HEIGHT] = [96, 20, 0.7]
  const skirt = new CylinderGeometry(1, 1, HEIGHT, AROUND, RINGS, true)
  const [position, uv] = [skirt.getAttribute('position'), skirt.getAttribute('uv')]
  for (let i = 0; i < position.count; i++) {
    const [angle, up] = [Math.atan2(position.getZ(i), position.getX(i)), position.getY(i) + HEIGHT / 2]
    const ridge = angles.reduce((sum, root) => sum + Math.exp(-(((Math.atan2(Math.sin(angle - root), Math.cos(angle - root))) / 0.3) ** 2)), 0)
    const fade = 1 - up / HEIGHT
    // The top dips inside the trunk, and the wobble makes the seam uneven.
    const lean = 1.03 - 0.16 * up / HEIGHT + 0.035 * Math.sin(angle * 9 + seed) + 0.03 * Math.sin(angle * 17)
    const out = trunk * (lean + 0.22 * Math.exp(-up / 0.2) * fade + 1.05 * ridge * Math.exp(-up / 0.15) * fade)
    position.setXYZ(i, Math.cos(angle) * out, up - 0.03, Math.sin(angle) * out)
    uv.setXY(i, uv.getX(i), up / grain)
  }
  skirt.computeVertexNormals()
  roots.add(bark, skirt, { at: [0, 0, 0] })

  for (const angle of angles) {
    const [reach, thick, sway] = [random.between(0.8, 0.98) * BED.radius, trunk * random.between(0.42, 0.6), random.between(-0.4, 0.4)]
    const path = new CatmullRomCurve3([0, 0.3, 0.55, 0.8, 1].map((along, i) => {
      const [out, turned] = [trunk * 0.9 + along * (reach - trunk * 0.9), angle + sway * along ** 2 + (i % 2 === 0 ? 0.06 : -0.06) * along]
      return new Vector3(Math.cos(turned) * out, [0.1, 0.03, -0.005, -0.02, -0.05][i]!, Math.sin(turned) * out)
    }))
    const [LENGTHS, SIDES] = [24, 12]
    const root = new TubeGeometry(path, LENGTHS, thick, SIDES)
    const [spots, bend] = [root.getAttribute('position'), root.getAttribute('uv')]
    for (let i = 0; i < spots.count; i++) {
      const along = Math.floor(i / (SIDES + 1)) / LENGTHS
      const middle = path.getPointAt(along)
      const knots = 1 + 0.12 * Math.sin(along * 19 + angle * 5)
      const point = new Vector3().fromBufferAttribute(spots, i).sub(middle).multiplyScalar((1 - 0.8 * along ** 0.8) * knots).add(middle)
      spots.setXYZ(i, ...point.toArray())
      // Swap the texture's axes so the bark runs along the root.
      bend.setXY(i, bend.getY(i) * 0.6, bend.getX(i) * reach / grain)
    }
    root.computeVertexNormals()
    roots.add(bark, root, { at: [0, 0, 0] })
  }
  return roots.build()
}

const plantGarden = async (mortar: Material): Promise<Group> => {
  const [{ Tree }, rootySoil] = await Promise.all([import('@dgreenheck/ez-tree'), material('rootySoil', { color: '#a08d7a', roughness: 1 })])
  use('ezTree')
  const grow = (preset: string, seed: number) => {
    const tree = new Tree()
    tree.loadPreset(preset)
    tree.options.seed = seed
    tree.generate()
    return tree
  }
  const garden = new Group()
  const random = dice(12)
  const bricks = [new MeshStandardMaterial({ color: '#8d5a44', roughness: 0.9 }), new MeshStandardMaterial({ color: '#7d4c3a', roughness: 0.9 }), new MeshStandardMaterial({ color: '#99684f', roughness: 0.9 })] as const
  const [steel, soil] = [new MeshStandardMaterial({ color: '#2f4a3a', roughness: 0.5 }), new MeshStandardMaterial({ color: '#2b2019', roughness: 1 })]
  for (const { degrees, out, preset, scale, seed } of TREES) {
    const tree = grow(preset, seed)
    tree.applyMatrix4(matrix(ringSpot(degrees, out, 0, scale)))
    const bed = new Batch()
    const earth = new CylinderGeometry(BED.radius, BED.radius, 0.03, 32)
    const uv = earth.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * BED.radius * 2, uv.getY(i) * BED.radius * 2)
    bed.add(rootySoil, earth, { at: [0, 0, 0] })
    bed.add(mortar, new CylinderGeometry(BED.radius + BED.trim, BED.radius + BED.trim, 0.02, 40), { at: [0, 0, 0] })
    for (let i = 0; i < BED.bricks; i++) {
      const [angle, out] = [i / BED.bricks * 360, BED.radius + BED.trim / 2]
      const radians = angle * Math.PI / 180
      const long = Math.PI * 2 * BED.radius / BED.bricks - 0.012
      bed.add(random.pick(bricks), block(BED.trim - 0.012, 0.09, long), { at: [Math.cos(radians) * out, 0.015, -Math.sin(radians) * out], turn: [0, angle, 0] })
    }
    const pit = bed.build()
    pit.add(growRoots(tree.branchesMesh.material as Material, tree.options.branch.radius[0] * scale, tree.options.branch.length[0] / tree.options.branch.sections[0] * scale, seed))
    pit.applyMatrix4(matrix(ringSpot(degrees, out, 0)))
    garden.add(tree, pit)
  }
  for (const { degrees, out, length } of PLANTERS) {
    const planter = new Group()
    const box = new Mesh(block(0.95, 0.8, length), steel)
    box.position.y = 0.4
    const earth = new Mesh(block(0.85, 0.04, length - 0.1), soil)
    earth.position.y = 0.8
    planter.add(box, earth)
    for (let along = -length / 2 + 0.4; along < length / 2; along += 0.55) {
      const bush = grow('Bush 1', Math.round(degrees + along * 100))
      bush.applyMatrix4(matrix({ at: [0, 0.78, along], scale: 0.055 }))
      planter.add(bush)
    }
    planter.applyMatrix4(matrix(ringSpot(degrees, out, 0)))
    garden.add(planter)
  }
  return garden
}

/** The statue, garden and benches in the middle of the roundabout. */
const buildMiddle = async (stone: Material, mortar: Material): Promise<Group> => {
  const [rider, bench, garden] = await Promise.all([model('rider'), model('bench'), plantGarden(mortar)])
  const middle = new Group()
  middle.position.set(ROUNDABOUT.x, 0, ROUNDABOUT.z)
  const drum = (radius: number, height: number, bottom: number) => {
    const piece = new Mesh(new CylinderGeometry(radius, radius, height, 40), stone)
    const uv = piece.geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * radius * 6, uv.getY(i) * height)
    piece.position.y = bottom + height / 2
    return piece
  }
  const { radius, height } = PLINTH
  const plinth = [drum(radius + 0.3, 0.3, 0), drum(radius - 0.05, height - 0.5, 0.3), drum(radius + 0.08, 0.2, height - 0.2)]
  rider.position.y = height
  middle.add(...plinth, rider, garden, scatter(bench, BENCHES.map(([degrees, out]) => ringSpot(degrees, out, -90))))
  middle.traverse(part => { part.layers.set(DRAWN_ONCE); part.castShadow = false })
  return middle
}

/** Stand-ins for the other alleys while the light in the middle is baked, so it comes evenly from all sides. */
const buildOtherSides = (stone: Material): Group => {
  const sides = new Batch()
  for (let n = 1; n < ROUNDABOUT.alleys; n++) {
    const radians = n * TURN * Math.PI / 180
    for (const side of [-1, 1]) {
      const [out, along] = [ROUNDABOUT.front + 0.5, side * 11.5]
      sides.add(stone, block(1, 21, 14.8), {
        at: [ROUNDABOUT.x + out * Math.cos(radians) + along * Math.sin(radians), 10.5, ROUNDABOUT.z - out * Math.sin(radians) + along * Math.cos(radians)],
        turn: [0, n * TURN, 0],
      })
    }
  }
  return sides.build()
}

const SUNLIGHT = 3.8
/** An even sky, for baking the light in the middle of the roundabout. */
const OVERCAST = new Color(0.62, 0.6, 0.64)
/** Each alley has its own sun, so the middle of the roundabout has none. The light fades between the two across the road. */
const CIRCLE = {
  x: ROUNDABOUT.x, z: ROUNDABOUT.z,
  sun: { from: ROUNDABOUT.plaza, to: ROUNDABOUT.front + 2 },
  baked: { from: ROUNDABOUT.front, to: ROUNDABOUT.front + 12 },
  deep: { from: 10, to: REPEAT.from },
}
/** The shop's tubes can be heard humming from this many metres away. */
const HEARD = 8

/** The offset from the shop's floor plan to the alley, for each door. */
const TO_SHOPS = SHOP_DOORS.map(([x, y]) => new Vector3(x - DOOR.x, y, -0.12))

export const street: DreamScene = {
  name: 'street',
  shot: { feet: [-11.6, 0, 6.3], yaw: -46, pitch: 38, fov: 82 },
  picturedAt: 0,
  closeUps: {
    behind: { shot: { feet: [-11.6, 0, 5], yaw: 90, pitch: 4, fov: 78 }, picturedAt: 0 },
    mouth: { shot: { feet: [-31, 0, 6.5], yaw: -80, pitch: 2, fov: 80 }, picturedAt: 0 },
    seam: { shot: { feet: [-14, 0, 6.4], yaw: 60, pitch: -28, fov: 80 }, picturedAt: 0 },
    tree: { shot: { feet: [-41.5, 0, -5.2], yaw: 153, pitch: -24, fov: 70 }, picturedAt: 0 },
    plaza: { shot: { feet: [-36, 0, 14.5], yaw: 38, pitch: 5, fov: 88 }, picturedAt: 4 },
    ministry: { shot: { feet: [-33, 0, 11], yaw: -108, pitch: 9, fov: 82 }, picturedAt: 1 },
    steps: { shot: { feet: [-26, 0, 17], yaw: -110, pitch: -22, fov: 84 }, picturedAt: 1 },
    top: { shot: { feet: [-4, 8 * STOREY, 1], yaw: 150, pitch: -4, fov: 86 }, picturedAt: 0 },
    deadEnd: { shot: { feet: [18, 5 * STOREY, 0.95], yaw: -84, pitch: -2, fov: 74 }, picturedAt: 0 },
    loopEnd: { shot: { feet: [LOOPS_AT - 0.05, 0, 4.5], yaw: -88, pitch: 4, fov: 78 }, picturedAt: 0 },
    loopStart: { shot: { feet: [LOOPS_AT - 0.05 - REPEAT.metres, 0, 4.5], yaw: -88, pitch: 4, fov: 78 }, picturedAt: 0 },
    backEnd: { shot: { feet: [LOOPS_AT - 0.05, 0, 4.5], yaw: 88, pitch: 4, fov: 78 }, picturedAt: 0 },
    backStart: { shot: { feet: [LOOPS_AT - 0.05 - REPEAT.metres, 0, 4.5], yaw: 88, pitch: 4, fov: 78 }, picturedAt: 0 },
    fog: { shot: { feet: [27, 0, 4.5], yaw: -88, pitch: 4, fov: 78 }, picturedAt: 0 },
    along: { shot: { feet: [-9, 0, 5.4], yaw: -84, pitch: 8, fov: 72 }, picturedAt: 0 },
    bakery: { shot: { feet: [-8, 0, 2.4], yaw: 0, pitch: -3, fov: 62 }, picturedAt: 0 },
    restaurant: { shot: { feet: [12, 0, 2.4], yaw: 0, pitch: -3, fov: 62 }, picturedAt: 0 },
    clothes: { shot: { feet: [20, 0, 2.4], yaw: 0, pitch: -3, fov: 62 }, picturedAt: 0 },
    coffee: { shot: { feet: [16, STOREY, 1.35], yaw: 0, pitch: -2, fov: 90 }, picturedAt: 0 },
    door: { shot: { feet: [0.7, 3 * STOREY, 1.45], yaw: 14, pitch: -3, fov: 72 }, picturedAt: 0 },
    enter: { shot: { feet: [0, 3 * STOREY, 0.1], yaw: 19, pitch: -7, fov: 82 }, picturedAt: 1.5 },
  },
  async load(stage) {
    const scene = new Scene()
    const [m, sunset] = await Promise.all([loadMaterials(), sky('sunset')])
    scene.background = sunset
    scene.backgroundIntensity = 1.1
    scene.backgroundRotation.y = SUN_IN_PHOTO - Math.atan2(SUN.z, SUN.x)

    const [batch, detail] = [new Batch(), new Batch()]
    const fittings = noFittings()
    buildFacade(batch, detail, m, fittings, m.stone, facade, LEFT)
    buildFacade(batch, detail, m, fittings, m.dark, planFacade(5, 1, 5, 0), LEFT - BAY)
    buildCornice(batch, m, CENTRE, BAYS * BAY, TOP)
    batch.add(m.dark, block(BAYS * BAY + 8, TOP + 0.9, 0.3), { at: [CENTRE - 2, TOP / 2, -14] })
    batch.add(m.dark, block(BAYS * BAY + 8, 0.3, 14), { at: [CENTRE - 2, TOP + 0.6, -7.2] })
    const floor = KERB + 0.012
    layGround(batch, m, MOUTH, RIGHT, floor)
    // A stone sill hides where the alley's straight brick meets the round brick outside.
    batch.add(m.concrete, block(0.45, 0.12, OPPOSITE), { at: [MOUTH + 0.1, floor - 0.05, OPPOSITE / 2] })
    buildRoof(batch, m, CENTRE, BAYS * BAY, TOP)
    buildBlankWall(batch, detail, m, { from: MOUTH + 0.4, to: RIGHT, z: OPPOSITE, turn: 180, stones: m.sandstone })
    buildBlankWall(batch, detail, m, { from: OPPOSITE, to: OPPOSITE + 16, z: MOUTH, turn: -90, stones: m.sunnySandstone })
    buildMinistry(batch, detail, m)
    buildBalconies(batch, detail, m)
    buildStairs(detail, m)

    const [plants, hang, middle, souvenirs, furniture] = await Promise.all([
      placePlants(PLANTS), loadFittings(), buildMiddle(m.sandstone[1]!, m.joint), theShop(), buildRoundabout(batch, m),
    ])
    const shutDoor = buildShutDoor()
    const shutDoors = SHOP_DOORS.map(([x, y]) => {
      const door = shutDoor.clone()
      door.position.set(x, y, -0.12)
      return door
    })
    let turned = 0
    const furnishings = planFurnishings()
    // There is only one shop. It moves behind whichever door is closest.
    let here = 0
    const turnMiddle = (alleys: number) => {
      turned = (turned + alleys + ROUNDABOUT.alleys) % ROUNDABOUT.alleys
      furnishings.forEach(({ gate, turn }) => { gate.isOpen = turn !== turned })
    }
    const openShopAt = (door: number) => {
      here = door
      souvenirs.room.position.copy(TO_SHOPS[door]!)
    }
    scene.add(souvenirs.room)
    openShopAt(0)
    const neighbour = ({ seed, bays, storeys, at, turn }: typeof CORNER) => {
      const [solid, fine] = [new Batch(), new Batch()]
      const theirs = noFittings()
      const [width, height] = [bays * BAY, storeys * STOREY]
      buildFacade(solid, fine, m, theirs, m.dark, planFacade(seed, bays, storeys, 0), -width / 2)
      buildCornice(solid, m, 0, width, height)
      buildRoof(solid, m, 0, width, height)
      solid.add(m.dark, block(width, height, 0.2), { at: [0, height / 2, -1] })
      const [walls, trimmings] = [solid.build(), new Group()]
      trimmings.add(fine.build(), ...hang(theirs))
      for (const half of [walls, trimmings]) half.applyMatrix4(matrix({ at, turn }))
      return { walls, trimmings }
    }
    const corner = neighbour(CORNER)
    const details = [plants, detail.build(LENGTH), corner.trimmings, ...hang(fittings), ...furniture, middle, souvenirs.room, ...shutDoors]

    const [haze, stretches] = [buildHaze(), await buildStretches(m, hang, floor)]
    stretches.visible = false
    const sun = new DirectionalLight(new Color(1, 0.6, 0.3), SUNLIGHT)
    sun.position.copy(SUN).multiplyScalar(70).add(new Vector3(4, 14, 3))
    sun.target.position.set(4, 14, 3)
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(4096)
    Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 30, bottom: -26, near: 1, far: 160 })
    // Keep this small, or shadows detach from the feet of things.
    sun.shadow.bias = -0.0001
    sun.shadow.normalBias = 0.05
    sun.shadow.radius = 3
    scene.add(batch.build(LENGTH), corner.walls, ...details, sun, sun.target, ...haze.curtains, stretches)

    blendLight(scene, CIRCLE)
    await bakeLight(stage, scene, { centre: [(MOUTH + RIGHT) / 2, 22, 4.2], size: [RIGHT - MOUTH, 46, 8.4], probes: [15, 9, 3], bounces: 1, details })
    sun.intensity = 0
    scene.background = OVERCAST
    await bakeLight(stage, scene, { centre: [ROUNDABOUT.x + CIRCLE.baked.to / 2, 22, ROUNDABOUT.z], size: [CIRCLE.baked.to, 46, 4], probes: [8, 6, 1], bounces: 2, details, standIns: buildOtherSides(m.sunnySandstone[1]!) })
    scene.background = sunset
    sun.intensity = SUNLIGHT
    scene.fog = new Fog(HAZE, 15, SIGHT)
    scene.environment = sunset
    scene.environmentRotation.copy(scene.backgroundRotation)
    scene.environmentIntensity = 0.06

    return {
      scene,
      solids: planSolids(),
      gates: furnishings.map(({ gate }) => gate),
      look: { film: 'video', exposure: 1.9, bloom: 0.25, grain: 0.07, vignette: 0.4, saturation: 0.08, contrast: 0.12, fringe: 0.0006 },
      repeats: { x: ROUNDABOUT.x, z: ROUNDABOUT.z, count: ROUNDABOUT.alleys, until: HAZED, mouth: { x: MOUTH, height: BLANK.height, from: 0, to: OPPOSITE } },
      doorway: { room: souvenirs.room, at: () => new Vector3(...SHOP_DOORS[here]!), opening: DOOR },
      begin() {
        scene.add(souvenirs.room)
        souvenirs.room.visible = false
        souvenirs.reset()
        openShopAt(0)
        let stepped = 0
        let noise: { city: ReturnType<typeof cityNoise>; tubes: ReturnType<typeof hum> } | undefined
        return {
          startSound() {
            const [city, tubes] = [cityNoise(), hum()]
            noise = { city, tubes }
            return () => { city.stop(); tubes.stop(); noise = undefined }
          },
          handOver: ({ feet, pose }) => ({ ...pose, feet: feet.clone().sub(TO_SHOPS[here]!).setY(0).toArray() }),
          update(seconds, player) {
            const away = alleysAway(player.feet)
            if (away !== 0) {
              player.turnAbout(ROUNDABOUT.x, ROUNDABOUT.z, -away * TURN)
              middle.rotation.y -= away * TURN * Math.PI / 180
              turnMiddle(-away)
              for (const turned of [scene.backgroundRotation, scene.environmentRotation]) turned.y -= away * TURN * Math.PI / 180
            }
            if (player.feet.x > LOOPS_AT) player.shift(new Vector3(-REPEAT.metres, 0, 0))
            haze.follow(player.feet.x)
            stretches.visible = player.feet.x + SIGHT > RIGHT
            middle.visible = player.feet.x < HAZED
            const { feet, steps } = player
            if (steps !== stepped) {
              stepped = steps
              footstep(feet.y > 0.3 ? 'metal' : 'stone')
            }
            souvenirs.flicker(seconds)
            souvenirs.hideBacks(player.eye.position)
            const closest = nearestDoor(feet)
            if (closest !== here) openShopAt(closest)
            // The stand-in is hidden as the player walks in through it.
            shutDoors.forEach((shut, i) => { shut.visible = i !== here || feet.z > 0.4 })
            souvenirs.door.update(seconds, feet.clone().sub(TO_SHOPS[here]!))
            const toDoor = feet.distanceTo(new Vector3(...SHOP_DOORS[here]!))
            noise?.tubes.setNearness(MathUtils.smoothstep(HEARD - toDoor, 0, HEARD - 0.5))
            noise?.city.update(seconds)
            return isInShop(feet) ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
}
