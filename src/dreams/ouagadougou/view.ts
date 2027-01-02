import { type BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, Scene, Vector3, type Object3D } from 'three'
import { material, model, sky } from '../../engine/assets.ts'
import type { World } from '../../engine/dream.ts'
import { GROVE_TALL, photographTrees, pickPicture, standBillboards, type Billboard, type Picture } from '../../engine/billboards.ts'
import { dice } from '../../engine/kit.ts'
import { growLeaves, leafMaterial, type Tuft } from '../../engine/leaves.ts'
import { castOnce, sharpenShadows, weather } from '../../engine/light.ts'
import { rest } from '../../engine/pace.ts'
import { Quads } from '../../engine/quads.ts'
import { DRAWN_ONCE, type Stage } from '../../engine/stage.ts'
import { pourWater } from '../../engine/water.ts'
import { buildArch } from './arch.ts'
import { buildBoat } from './boat.ts'
import { buildBuilding, type BuildingKit } from './buildings.ts'
import { facadeMaterial } from './facade.ts'
import { HOUSE } from './cafe-house.ts'
import { buildStairwell, DAYLIGHT, SUNSET } from './concrete-stairs.ts'
import { glimpses } from './glimpse.ts'
import { FROM_MALL, HIGH } from './plaza-plan.ts'
import { meadow } from './meadow.ts'
import { buildMegabuilding, type MegaKit } from './megabuildings.ts'
import { isUnderMega, planMegabuildings, type Mega } from './megabuildings-plan.ts'
import { buildPlaza } from './plaza.ts'
import { buildLamps, buildRoads, startTraffic } from './roads.ts'
import { wornSurface } from './surfaces.ts'
import { ARCH, fromPlayer, fromRiver, ground, nearestPlayer, planBuildings, PLAZA_HEIGHT, QUAY, room, SUN_SLOPE, type Building } from './valley.ts'
import { buildQuays, fillWaterfront, sail } from './waterfront.ts'

const TO_SUN = new Vector3(ARCH.x, SUN_SLOPE * -ARCH.z, ARCH.z).normalize()
/** The sun's compass angle in the sky photo, in radians, and its height in degrees. */
const SUN_IN_PHOTO = { turn: 0.657, height: 2.1 } as const

const FILM = { exposure: 1, balance: [0.95, 1, 1.07] } as const

/** `bend` is where the coarse land behind the plaza starts. */
const MAP = { back: ARCH.z - 6000, bend: 700, front: 2700, side: 4600 } as const
/** `rowAt` gives each row's z, from 0 for the front row to 1 for the back one. */
const shapeLand = async (deep: number, rowAt: (v: number) => number) => {
  const land = new PlaneGeometry(2, 1, 290, deep).rotateX(-Math.PI / 2)
  const position = land.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [u, z] = [position.getX(i), rowAt(0.5 - position.getZ(i))]
    const x = MAP.side * (u * 0.2 + u ** 3 * 0.8)
    const isPlaza = Math.abs(x) < 26 && z > -16 && z < 30
    position.setXYZ(i, x, isPlaza ? PLAZA_HEIGHT - 10 : ground(x, z), z)
    if (i % 400 === 0) await rest()
  }
  land.computeVertexNormals()
  const [normal, colours] = [land.getAttribute('normal'), [] as number[]]
  const [rock, grass] = [new Color('#4d4b42'), new Color('#22370f')]
  for (let i = 0; i < position.count; i++) {
    const patchy = Math.sin(position.getX(i) * 0.05) * Math.sin(position.getZ(i) * 0.043) * 0.15
    colours.push(...rock.clone().lerp(grass, MathUtils.smoothstep(normal.getY(i) + patchy, 0.12, 0.5)).toArray())
  }
  land.setAttribute('color', new Float32BufferAttribute(colours, 3))
  return land
}
/** The valley, from behind the plaza to the horizon. It is finest near the plaza. */
const shapeValley = (): Promise<BufferGeometry[]> => Promise.all([
  shapeLand(330, v => MAP.bend + (MAP.back - MAP.bend) * (v * 0.2 + v ** 2 * 0.8)),
  shapeLand(56, v => MAP.front + (MAP.bend - MAP.front) * v),
])

const loadMaterials = async () => {
  const [plaster, boards, earth, tin, wood, brick, ashlar, stone, turf] = await Promise.all([
    material('plaster', { vertexColors: true, roughness: 0.95 }), material('concrete', { vertexColors: true, roughness: 0.95 }),
    material('rootySoil', { vertexColors: true, roughness: 1 }), material('tinSheet', { vertexColors: true, roughness: 0.75, metalness: 0.2 }), material('doorWood', { vertexColors: true, roughness: 0.9 }),
    material('mossyBrick', { vertexColors: true, roughness: 0.95 }), material('ashlar', { vertexColors: true, roughness: 0.95 }), material('granite', { vertexColors: true, roughness: 0.85 }), material('turf'),
  ])
  const arch = boards.clone()
  Object.assign(arch, { vertexColors: false, color: new Color('#b6babc') })
  // Stretched, so that the texture doesn't visibly repeat on something this big.
  for (const map of ['map', 'normalMap', 'roughnessMap'] as const) {
    arch[map] = arch[map]!.clone()
    arch[map].repeat.setScalar(1 / 34)
  }
  const sheet = tin.clone()
  sheet.map = null
  return {
    plaster, sheet, polished: Object.assign(stone.clone(), { roughness: 0.42, envMapIntensity: 1.3 }), facade: facadeMaterial(), land: meadow(turf.map!), earth, tin, wood, brick, ashlar, stone,
    concrete: weather(boards, 0.7), arch: weather(arch, 1.3, 12),
    plain: new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide }),
    // `canopy` is seen from across the street, and `sprig` from across a table.
    canopy: leafMaterial({ growth: 'clump', leaves: 620, long: 21, seed: 5 }), sprig: leafMaterial({ growth: 'clump', leaves: 130, long: 44, seed: 8 }), trailing: leafMaterial({ growth: 'strands', leaves: 900, long: 13, seed: 6 }), blossom: leafMaterial({ growth: 'clump', leaves: 110, long: 44, seed: 9 }),
  }
}

const TINTS = ['#ffffff', '#e9f2d8', '#cfe0b4', '#f4e6b8', '#b4cba6'] as const
/** Forest over the valley's sides, and trees between the buildings. Nobody gets near any of them, so they are flat. */
const plantTrees = (buildings: readonly Building[], megas: readonly Mega[]): Billboard[] => {
  const random = dice(404)
  const trees: Billboard[] = []
  const cellOf = (x: number, z: number) => `${Math.floor(x / 60)},${Math.floor(z / 60)}`
  const standing = Map.groupBy(buildings, ({ at: [x, , z] }) => cellOf(x, z))
  /** Whether a building is within `reach` metres of a spot. */
  const isBuilt = (x: number, z: number, reach: number) => [-60, 0, 60].some(dx => [-60, 0, 60].some(dz => (standing.get(cellOf(x + dx, z + dz)) ?? []).some(({ at, turn, wide, deep }) => {
    const angle = MathUtils.degToRad(turn)
    const [east, south] = [x - at[0], z - at[2]]
    const [across, out] = [east * Math.cos(angle) - south * Math.sin(angle), east * Math.sin(angle) + south * Math.cos(angle)]
    return Math.hypot(Math.max(0, Math.abs(across) - wide / 2), Math.max(0, Math.abs(out) - deep / 2)) < reach
  })))
  const [BAND, SIDE] = [400, 2700]
  const bands = (from: number, to: number) => Array.from({ length: Math.ceil((from - to) / BAND) }, (_, i) => from - i * BAND)
  // The bands behind the plaza go last, so that they don't reshuffle the other trees.
  for (const front of [...bands(100, ARCH.z - 4500), ...bands(2500, 100)]) {
    const isBehind = front > 100
    // Trees get bigger with distance, and turn into groves, so that fewer of them still make a thick forest.
    const plan = (x: number, z: number): { size: number; picture: Picture; covers: number } => {
      const size = MathUtils.clamp(fromPlayer(x, z) / 1100, isBehind ? 1.3 : 1, 2.6)
      return size > 1.25 ? { size, picture: 'grove', covers: size * 2.5 } : { size, picture: 'tree', covers: size }
    }
    const least = plan(0, front - BAND / 2).covers
    for (let i = (2 * SIDE * BAND) / (75 * least ** 2); i > 0; i--) {
      const [x, z] = [random.between(-SIDE, SIDE), front - random.between(0, BAND)]
      const { inland } = fromRiver(x, z)
      if (inland < QUAY.width + 3 || (Math.abs(x) < 30 && z > -20 && z < 40) || Math.abs(z - ARCH.z) < ARCH.thick / 2 + 40) continue
      const { size, picture, covers } = plan(x, z)
      if (isUnderMega(megas, x, z, covers * 3)) continue
      if (random.chance(1 - (least / covers) ** 2)) continue
      const height = ground(x, z)
      // Nobody can see onto the plateau from below.
      if (isBehind && height > 380 && ground(x * 0.9, z - 160) > 380) continue
      const steep = Math.hypot(ground(x + 4, z) - height, ground(x, z + 4) - height) / 4
      const isForest = height > 96 || steep > 0.6
      // Groves are too wide to stand among buildings.
      if (picture === 'grove' && !isForest && isBuilt(x, z, 1)) continue
      // A steep slope has more surface for the same patch of the map.
      for (let more = isForest ? Math.hypot(1, steep) : size > 1.25 ? 1 : 1.5; more > 0; more--) {
        const [tx, tz] = [x + random.between(-6, 6) * covers, z + random.between(-6, 6) * covers]
        const isInFront = Math.hypot(tx, tz) < 420 && tz < 0 && tx > tz * 0.35
        const wanted = (isForest ? random.between(9, 17) * 1.5 * size : random.between(5, 11) * Math.min(size, 1.6)) * (picture === 'grove' ? GROVE_TALL : 1)
        const tall = isInFront ? Math.min(wanted, room(tx, tz)) : wanted
        // The crown has to clear the walls, and any balcony or stairs on them.
        if (tall < 1.2 || (picture === 'tree' && isBuilt(tx, tz, tall * 0.42 + 1.4))) continue
        const player = nearestPlayer(tx, tz)
        trees.push({
          at: new Vector3(tx, ground(tx, tz) - tall * 0.06, tz), towards: new Vector3(player.x, player.z === 0 ? PLAZA_HEIGHT : 0, player.z), tall,
          picture: pickPicture(picture, random.roll()), isFlipped: random.chance(0.5), colour: new Color(random.pick(TINTS)).multiplyScalar(random.between(0.7, 1.4)),
        })
      }
    }
  }
  return trees.filter(({ at: { x, z } }) => x < HOUSE.left || x > HOUSE.right || z < HOUSE.front - 4 || z > HOUSE.front + HOUSE.deep + 4)
}

const leafMesh = (tufts: readonly Tuft[], leafy: MeshStandardMaterial, seed: number) => {
  const mesh = new Mesh(growLeaves(tufts, seed), leafy)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

export type View = {
  /** What both dreams show. */
  world: Pick<World, 'scene' | 'air' | 'sight' | 'look'>
  gondola: Object3D
  /** It turns about the rowlock that holds it. */
  oar: Object3D
  /** Chooses whether the river mirrors a still picture of the valley or the real thing. The real thing draws much of the valley a second time. */
  mirrorStill(isStill: boolean): void
  /** Everything but the stairs. Hide it from anyone who is too far down them to see it. */
  outside: Object3D
  /** The city and the river. They are part of `outside`. Hide them from anyone who `isDownStairs`. */
  below: Object3D
  /** Moves the river, the boats and the traffic on. */
  pass(seconds: number): void
}

/** The whole valley, from the plaza to the horizon. */
const build = async (stage: Stage): Promise<View> => {
  const scene = new Scene()
  const [m, air] = await Promise.all([loadMaterials(), sky('sunset')])
  scene.background = scene.environment = air
  for (const rotation of [scene.backgroundRotation, scene.environmentRotation]) rotation.set(MathUtils.degToRad(SUN_IN_PHOTO.height) - Math.atan(SUN_SLOPE), SUN_IN_PHOTO.turn - Math.atan2(TO_SUN.z, TO_SUN.x), 0)
  scene.environmentIntensity = 0.75

  const land = new Group().add(...(await shapeValley()).map(shape => new Mesh(shape, m.land)))
  for (const part of land.children) part.receiveShadow = true
  const quads = new Quads(400)
  const [plasterWall, concreteWall, roof] = await Promise.all([wornSurface(m.plaster, 'wall', 3), wornSurface(m.concrete, 'wall', 4), wornSurface(m.concrete, 'roof', 5)])
  const walls = { plaster: plasterWall, concrete: concreteWall }
  const kit: BuildingKit = { quads, plaster: m.plaster, concrete: m.concrete, tin: m.tin, sheet: m.sheet, facade: m.facade, plain: m.plain, walls, roof, tufts: [] }
  const megas = planMegabuildings()
  const megaKit: MegaKit = { quads, concrete: m.arch, facade: m.facade, plain: m.plain, clumps: [], strands: [] }
  for (const mega of megas) {
    buildMegabuilding(megaKit, mega)
    await rest()
  }
  const buildings = planBuildings().filter(({ at: [x, , z], wide }) => !isUnderMega(megas, x, z, wide / 2))
  for (const [i, building] of buildings.entries()) {
    buildBuilding(kit, building)
    if (i % 20 === 0) await rest()
  }
  const trees = new Mesh(standBillboards(plantTrees(buildings, megas)), await photographTrees(stage.renderer))
  trees.castShadow = trees.receiveShadow = true
  await rest()
  buildQuays(quads, m.concrete, m.earth)
  buildRoads(quads, m)
  const traffic = startTraffic()
  const { still, sailing } = await fillWaterfront(quads, m)
  const skyline = await model('brutalKit')
  skyline.traverse(part => { if (part instanceof Mesh) { part.material = m.arch; part.geometry.computeVertexNormals() } })
  skyline.scale.setScalar(40)
  skyline.position.set(430, 10, ARCH.z - 4600)
  const { gondola, oar } = await buildBoat(m.wood)
  const plaza = await buildPlaza(m)
  const stairs = await buildStairwell(FROM_MALL, { below: DAYLIGHT, above: SUNSET }, FILM, { glimpse: glimpses.mall, main: stage.camera }, true)
  const nearby = [plaza.whole, leafMesh(plaza.leaves, m.sprig, 1), leafMesh(plaza.flowers, m.blossom, 2), leafMesh(plaza.conifers, m.canopy, 3)]
  for (const part of [...nearby, stairs]) part.traverse(piece => piece.layers.set(DRAWN_ONCE))

  const { water, still: mirror, flow } = pourWater(scene, { width: MAP.side * 2, depth: MAP.front - MAP.back, sky: air, toSun: TO_SUN, sunlight: new Color(1, 0.55, 0.2).multiplyScalar(1.6), mud: new Color('#3c4230').multiplyScalar(0.5), haze: new Color('#7f86a6').multiplyScalar(0.7) })
  water.position.set(0, 0, (MAP.front + MAP.back) / 2)
  const below = new Group().add(await quads.build(), leafMesh(kit.tufts, m.canopy, 4), leafMesh(megaKit.clumps, m.canopy, 5), leafMesh(megaKit.strands, m.trailing, 6), buildLamps(), traffic.vehicles, still, skyline, ...sailing.map(s => s.boat), water)
  const outside = new Group().add(land, trees, buildArch(m.arch, m), ...nearby, gondola, below)
  scene.add(outside, stairs)

  const shine = (at: Vector3, half: number, pixels: number, far: number, bias: number) => {
    const sun = new DirectionalLight(new Color(1, 0.55, 0.24), 5)
    sun.target.position.copy(at)
    sun.position.copy(TO_SUN).multiplyScalar(far / 2).add(at)
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(pixels)
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half * 0.6, bottom: -half * 0.6, near: 1, far })
    Object.assign(sun.shadow, { bias, normalBias: half * 0.0009, radius: 2 })
    return sun
  }
  const suns = [shine(new Vector3(0, PLAZA_HEIGHT, 0), 30, 2048, 400, -0.0005), shine(new Vector3(0, 900, ARCH.z / 2), 2700, 4096, 16000, -0.0001)]
  scene.add(...suns, ...suns.map(s => s.target), new HemisphereLight('#a3b8e6', '#6f6a66', 1.1))
  sharpenShadows(scene, { at: [0, PLAZA_HEIGHT, 0], radius: 24 })
  let clock = 0
  const pass = (seconds: number) => {
    clock += seconds
    flow(seconds)
    sail(sailing, seconds, clock)
    traffic.drive(seconds)
  }
  pass(0)
  for (const sun of suns) await castOnce(stage, scene, sun)
  gondola.visible = false
  mirror.take(stage.renderer, new Vector3(1, HIGH + 1.6, -1))

  return {
    gondola, oar, outside, below, mirrorStill: mirror.use, pass,
    world: {
      scene,
      sight: { near: 0.15, far: 16000 },
      air: { toSun: TO_SUN, bright: new Color('#ff9d58').multiplyScalar(0.6), dim: new Color('#7f97c4').multiplyScalar(0.42), skyBright: new Color(1.5, 1, 0.36), skyDim: new Color(0.62, 0.72, 0.95), disc: { colour: new Color(12, 6.5, 1.8), wide: 1.1 }, density: 0.00013, thinsBy: 600 },
      look: { film: 'video', ...FILM, bloom: 0.05, grain: 0.04, vignette: 0.3, saturation: 0.24, contrast: 0.1, fringe: 0.0004 },
    },
  }
}

let built: Promise<View> | undefined
/** Both dreams share one view, so each has to show or hide the gondola, and choose how the river mirrors, when it begins. */
export const loadView = (stage: Stage): Promise<View> => built ??= build(stage)
