import {
  Box3, BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Scene, ShapeGeometry, Shape, SpotLight, Vector2, Vector3,
  type Object3D,
} from 'three'
import type { ModelId } from '../../../assets.manifest.ts'
import { material, model, sky } from '../../engine/assets.ts'
import type { DreamScene, Metres } from '../../engine/dream.ts'
import { Batch, block, dice, scatter, slice, within, type Placement } from '../../engine/kit.ts'
import { place } from '../../engine/layout.ts'
import { bakeLight, captureReflections } from '../../engine/light.ts'
import type { Solid } from '../../engine/physics.ts'
import { BOX, caramelHeap, chocolateTower, kitBox } from './snacks.ts'
import { stock, UNIT, type Face, type Goods, type Theme } from './stock.ts'

const CEILING = 2.75
const LONG_ENOUGH_TO_WAKE = 45

type Point = readonly [x: number, z: number]
/** The shop narrows from its front window to a stub of wall at the far end. */
const CORNERS = { frontLeft: [-4.7, 0], backLeft: [0.1, -12], backRight: [1.6, -12], frontRight: [4.1, 0] } as const satisfies Record<string, Point>

type Wall = { from: Point; to: Point }
const LEFT: Wall = { from: CORNERS.frontLeft, to: CORNERS.backLeft }
const RIGHT: Wall = { from: CORNERS.backRight, to: CORNERS.frontRight }
const BACK: Wall = { from: CORNERS.backLeft, to: CORNERS.backRight }
const FRONT: Wall = { from: CORNERS.frontRight, to: CORNERS.frontLeft }

const lengthOf = ({ from, to }: Wall) => Math.hypot(to[0] - from[0], to[1] - from[1])
/** Turns something whose z axis runs along the wall, so that its +x side faces into the shop. */
const turnOf = ({ from, to }: Wall) => Math.atan2(to[0] - from[0], to[1] - from[1]) * 180 / Math.PI + 180
const pointOn = ({ from, to }: Wall, metres: number): Point => {
  const t = metres / lengthOf({ from, to })
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
}

const PEAS: Theme = ['peasGreen', 'peasGreen', 'peasCarrot']
const CRISPS: Theme = ['chipBag', 'snackTrio']
const LUCKY: Theme = ['catGold', 'catWhite', 'catOrange', 'globeSnow', 'globeHouse', 'torii', 'liberty', 'pagoda']
const KNICKKNACKS: Theme = ['dolls', 'dollRed', 'catPainted', 'globeSnow', 'eiffel', 'torii', 'globeHouse', 'liberty']
const PLUSH: Theme = ['plushBear', 'plushElephant', 'plushDino', 'plushWhale', 'dolls', 'catPainted']

const WALL_SCALE = 1.28
const againstWall = (wall: Wall, themes: readonly Theme[], start: number): Face[] => themes.map((theme, i) => {
  const [x, z] = pointOn(wall, start + (i + 0.5) * UNIT.length * WALL_SCALE)
  return { unit: { at: [x, 0, z], turn: [0, turnOf(wall), 0], scale: WALL_SCALE }, side: 1, theme }
})
const ISLAND = { x: 0.05, from: -3.4 }
const island = ([[LUCKY, CRISPS], [KNICKKNACKS, LUCKY], [PLUSH, KNICKKNACKS]] as const).flatMap(([left, right], i): Face[] => {
  const unit: Placement = { at: [ISLAND.x, 0, ISLAND.from - i * UNIT.length] }
  return [{ unit, side: -1, theme: left }, { unit, side: 1, theme: right }]
})
const FACES: readonly Face[] = [
  ...againstWall(LEFT, [PEAS, PEAS, LUCKY, CRISPS, KNICKKNACKS, PLUSH], 1.5),
  ...againstWall(RIGHT, [KNICKKNACKS, PLUSH, LUCKY, CRISPS], 2.6),
  ...island,
]

const TUBES: readonly { at: Metres; turn: number; strength: number }[] = [
  { at: [-1.9, CEILING, -1.7], turn: 90, strength: 1 }, { at: [1.9, CEILING, -1.7], turn: 90, strength: 1 },
  { at: [-1.2, CEILING, -4.4], turn: 90, strength: 1 }, { at: [1.7, CEILING, -4.4], turn: 90, strength: 0.35 },
  { at: [0.5, CEILING, -7.1], turn: 90, strength: 1 }, { at: [0.8, CEILING, -9.8], turn: 90, strength: 0.9 },
]
const FLUORESCENT = new Color(0.93, 1.06, 0.96)
const FLICKERING = 3

const buildShell = async (batch: Batch, scene: Scene) => {
  const [lino, tiles, plaster] = await Promise.all([
    material('lino', { color: '#fff8e4', roughness: 0.4 }), material('ceilingTile', { color: '#f2eedb', metalness: 0 }), material('plaster', { color: '#fff6d8' }),
  ])
  const outline = new Shape([CORNERS.frontLeft, CORNERS.frontRight, CORNERS.backRight, CORNERS.backLeft].map(([x, z]) => new Vector2(x, -z)))
  const floor = new Mesh(new ShapeGeometry(outline), lino)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const ceiling = new Mesh(new ShapeGeometry(outline), tiles)
  ceiling.rotation.x = Math.PI / 2
  ceiling.scale.y = -1
  ceiling.position.y = CEILING
  tiles.side = 2
  scene.add(floor, ceiling)

  const skirting = new MeshStandardMaterial({ color: '#4a4038', roughness: 0.7 })
  for (const wall of [LEFT, RIGHT, BACK]) {
    const [x, z] = pointOn(wall, lengthOf(wall) / 2)
    const turn: Metres = [0, turnOf(wall), 0]
    batch.add(plaster, block(0.1, CEILING, lengthOf(wall)), { at: [x, CEILING / 2, z], turn })
    batch.add(skirting, block(0.13, 0.1, lengthOf(wall)), { at: [x, 0.05, z], turn })
  }
  const width = lengthOf(FRONT)
  const middle = (CORNERS.frontLeft[0] + CORNERS.frontRight[0]) / 2
  const frame = new MeshStandardMaterial({ color: '#6c7072', roughness: 0.4, metalness: 0.5 })
  batch.add(plaster, block(width, 0.45, 0.1), { at: [middle, CEILING - 0.22, 0] })
  batch.add(plaster, block(width, 0.5, 0.1), { at: [middle, 0.25, 0] })
  for (let i = 0; i <= 6; i++) batch.add(frame, block(0.07, CEILING, 0.12), { at: [CORNERS.frontLeft[0] + width * i / 6, CEILING / 2, 0] })
}

const buildTubes = () => {
  const housing = new MeshStandardMaterial({ color: '#cfd1c8', roughness: 0.5 })
  const group = new Group()
  const lamps = TUBES.map(({ at, turn, strength }) => {
    const lit = new MeshBasicMaterial({ color: FLUORESCENT.clone().multiplyScalar(26 * strength) })
    const fitting = new Group()
    const tray = new Mesh(new BoxGeometry(0.28, 0.05, 1.3), housing)
    tray.position.y = -0.025
    fitting.add(tray)
    for (const side of [-0.07, 0.07]) {
      const tube = new Mesh(new CylinderGeometry(0.016, 0.016, 1.2, 8), lit)
      tube.rotation.x = Math.PI / 2
      tube.position.set(side, -0.072, 0)
      fitting.add(tube)
    }
    fitting.position.set(...at)
    fitting.rotation.y = turn * Math.PI / 180
    group.add(fitting)
    return lit
  })
  return { group, lamps }
}

/** The baked light has soft shadows only, so these add the crisper ones under things. */
const buildShadowLights = () => ([[-1.9, -1.9], [1.8, -2.3], [0.5, -6.8]] as const).flatMap(([x, z]) => {
  const light = new SpotLight(FLUORESCENT, 14, 9, 1.25, 1, 1.6)
  light.position.set(x, CEILING - 0.12, z)
  light.target.position.set(x, 0, z)
  light.castShadow = true
  light.shadow.mapSize.setScalar(1024)
  light.shadow.radius = 5
  light.shadow.bias = -0.0008
  light.shadow.normalBias = 0.02
  return [light, light.target]
})

const roughShelves = (units: readonly Placement[]): Group => {
  const batch = new Batch()
  const enamel = new MeshStandardMaterial({ color: '#c9c9c0' })
  for (const unit of units) {
    const board = (size: Metres, height: number) => batch.add(enamel, new BoxGeometry(...size), within(unit, { at: [0, height, 0] }))
    board([0.03, 1.6, UNIT.length], 0.8)
    for (const height of UNIT.shelves) board([0.8, 0.02, UNIT.length], height)
  }
  return batch.build()
}

const measure = async (ids: Iterable<ModelId>): Promise<Map<ModelId, Goods>> => new Map(await Promise.all([...new Set(ids)].map(async id => {
  const size = new Box3().setFromObject(await model(id)).getSize(new Vector3())
  return [id, { id, width: size.x, height: size.y, depth: size.z }] as const
})))

const TABLE = { at: [-0.75, 0, -2.15] as Metres, size: [1.15, 0.72, 0.62] as Metres }
const STAND = { at: [2.35, 0, -2.05] as Metres, size: [0.72, 0.74, 0.62] as Metres }
const COUNTER = { at: [0.95, 0, -10] as Metres, size: [1.5, 0.95, 0.55] as Metres }

const buildDisplays = (batch: Batch) => {
  const laminate = new MeshStandardMaterial({ color: '#b98f5e', roughness: 0.45 })
  const cloth = new MeshStandardMaterial({ color: '#a32c2c', roughness: 0.95 })
  const top = ({ at, size }: typeof TABLE, m: MeshStandardMaterial, sides: MeshStandardMaterial) => {
    batch.add(m, block(size[0], 0.035, size[2]), { at: [at[0], size[1] - 0.0175, at[2]] })
    batch.add(sides, block(size[0] - 0.05, size[1] - 0.04, size[2] - 0.05), { at: [at[0], (size[1] - 0.04) / 2, at[2]] })
  }
  top(TABLE, cloth, cloth)
  top(STAND, new MeshStandardMaterial({ color: '#c9ccc6', roughness: 0.3, metalness: 0.6 }), new MeshStandardMaterial({ color: '#7c8a8a', roughness: 0.6 }))
  top(COUNTER, laminate, laminate)
}

const displayKits = (): Object3D[] => {
  const top = TABLE.size[1]
  const [x, , z] = TABLE.at
  const flat = (layer: number, turn: number): Placement => ({ at: [x - 0.32, top + BOX.depth * (layer + 0.5), z + BOX.height / 2 - 0.02], turn: [-90, turn, 0] })
  return [
    place('chocolate tower', chocolateTower(), { at: [x + 0.12, top, z + 0.06], scale: 1.25 }),
    place('small chocolate tower', chocolateTower(), { at: [x + 0.42, top, z + 0.14], scale: 0.7, turn: [0, 20, 0] }),
    scatter(kitBox(), [
      flat(0, 3), flat(1, -4), flat(2, 2),
      { at: [x - 0.32, top + BOX.depth * 3, z - 0.1], turn: [-12, 14, 0] },
      { at: [x + 0.13, top, z - 0.24], turn: [-6, 0, 0] }, { at: [x + 0.45, top, z - 0.22], turn: [-6, -8, 0] },
    ]),
  ]
}

const PAN = { rim: 0.045, radius: 0.1 }

const panOfShrimp = async (): Promise<Object3D> => {
  const [pan, shrimp] = await Promise.all([model('pan'), model('shrimp')])
  const heap = caramelHeap(shrimp, PAN.radius)
  heap.position.y = PAN.rim
  const group = new Group()
  group.add(pan, heap)
  return place('pan of caramel shrimp', group, { at: [STAND.at[0], STAND.size[1] + 0.08, STAND.at[2] + 0.05], scale: 1.6 })
}

const buildClutter = async (): Promise<Object3D[]> => {
  const [register, sign, camera, cards, cartons, gumball, crab, beach, whale, ray, bear] = await Promise.all(
    (['register', 'wetFloor', 'camera', 'postcards', 'cartons', 'gumball', 'magnetCrab', 'magnetBeach', 'plushWhale', 'plushRay', 'plushBear'] as const).map(model))
  const random = dice(6)
  const board = pointOn(RIGHT, lengthOf(RIGHT) - 1.55)
  const facing: Metres = [0, turnOf(RIGHT) + 90, 0]
  const magnets = (seed: number): Placement[] => Array.from({ length: 40 }, (_, i) => i).filter(i => i % 2 === seed).map(i => ({
    at: [-0.42 + (i % 8) * 0.12, 0.08 + Math.floor(i / 8) * 0.125, 0.02], turn: [0, 0, random.between(-12, 12)],
  }))
  const magnetBoard = new Group()
  const steel = new Mesh(new PlaneGeometry(1.05, 0.72), new MeshStandardMaterial({ color: '#d9dbd3', roughness: 0.4 }))
  steel.position.set(0, 0.34, 0.012)
  magnetBoard.add(steel, scatter(crab!, magnets(0)), scatter(beach!, magnets(1)))
  return [
    place('register', register!, { at: [COUNTER.at[0] - 0.2, COUNTER.size[1], COUNTER.at[2]] }),
    place('wet floor sign', sign!, { at: [1.35, 0, -5.4], turn: [0, 24, 0] }),
    place('security camera', camera!, { at: [0.45, CEILING - 0.42, -11.4], turn: [0, 0, 0] }),
    place('postcards', cards!, { at: [board[0] - 0.09, 1.62, board[1]], turn: facing, scale: 1.4 }),
    place('magnets', magnetBoard, { at: [board[0] - 0.08, 0.82, board[1]], turn: facing }),
    place('gumball machine', gumball!, { at: [3.25, 0, -0.95], turn: [0, -60, 0] }),
    scatter(cartons!, [{ at: [-3.75, 0, -0.75], turn: [0, 20, 0] }, { at: [-3.7, 0.34, -0.8], turn: [0, 65, 0], scale: 0.85 }, { at: [1.35, 0, -11.5], turn: [0, 5, 0] }]),
    scatter(whale!, [{ at: [ISLAND.x, 1.6, -4.4], turn: [0, 60, 0] }]), scatter(ray!, [{ at: [ISLAND.x + 0.05, 1.6, -5.4], turn: [0, 20, 0] }]),
    scatter(bear!, [{ at: [ISLAND.x - 0.05, 1.6, -3.3], turn: [0, 10, 0] }, { at: [ISLAND.x + 0.1, 1.6, -3.65], turn: [0, -20, 0], scale: 0.9 }]),
  ]
}

const planSolids = (): Solid[] => {
  const wallSolid = (wall: Wall): Solid => {
    const [x, z] = pointOn(wall, lengthOf(wall) / 2)
    return { centre: [x, CEILING / 2, z], size: [0.12, CEILING, lengthOf(wall)], turn: [0, turnOf(wall), 0] }
  }
  return [
    { centre: [0, -0.5, -6], size: [12, 1, 14] },
    ...[LEFT, RIGHT, BACK, FRONT].map(wallSolid),
    ...FACES.map(({ unit }): Solid => {
      const scale = unit.scale ?? 1
      return { centre: [unit.at[0], 0.8 * scale, unit.at[2]], size: [0.86 * scale, 1.6 * scale, UNIT.length * scale], turn: unit.turn ?? [0, 0, 0] }
    }),
    ...[TABLE, STAND, COUNTER].map(({ at, size }): Solid => ({ centre: [at[0], size[1] / 2, at[2]], size })),
  ]
}

export const shop: DreamScene = {
  name: 'shop',
  shot: { feet: [0.95, 0, -0.5], yaw: 7, pitch: -9, fov: 78 },
  picturedAt: 1,
  async load(stage) {
    const scene = new Scene()
    const dusk = await sky('dusk')
    scene.background = dusk
    scene.backgroundIntensity = 0.12

    const batch = new Batch()
    await buildShell(batch, scene)
    buildDisplays(batch)
    const { group: tubes, lamps } = buildTubes()
    const shelves = slice(await model('storeShelves'), 'z', -2.35, -1.15)
    const units = FACES.filter(f => f.side === 1).map(f => f.unit)
    scene.add(tubes, batch.build(), ...buildShadowLights())

    const sizes = await measure(FACES.flatMap(f => f.theme))
    const goods = await Promise.all([...stock(FACES, sizes, 14)].map(async ([id, placements]) => scatter(await model(id), placements)))
    const details = [scatter(shelves, units), ...goods, ...displayKits(), await panOfShrimp(), ...await buildClutter()]
    scene.add(...details)

    bakeLight(stage, scene, { centre: [-0.3, CEILING / 2, -6], size: [9.4, CEILING, 12.4], probes: [8, 3, 11], bounces: 2, details, standIns: roughShelves(units) })
    captureReflections(stage, scene, [0.9, 1.5, -2.2], 0.3)

    const flicker = lamps[FLICKERING]!
    const random = dice(2)
    let time = 0
    let next = 0
    return {
      scene,
      solids: planSolids(),
      look: { film: 'video', exposure: 1.35, bloom: 0.22, grain: 0.07, vignette: 0.42, saturation: 0.05, contrast: 0.1, fringe: 0.0006 },
      update(seconds, player) {
        time += seconds
        if (time > next) {
          flicker.color.copy(FLUORESCENT).multiplyScalar(random.chance(0.7) ? 9 : random.between(1, 22))
          next = time + random.between(0.03, random.chance(0.2) ? 1.4 : 0.12)
        }
        return player.metresWalked > LONG_ENOUGH_TO_WAKE ? 'leaving' : 'staying'
      },
    }
  },
}
