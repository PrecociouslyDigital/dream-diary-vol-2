import { Color, DirectionalLight, DoubleSide, Float32BufferAttribute, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, Scene, Vector3, type Object3D } from 'three'
import { material, model, sky } from '../../engine/assets.ts'
import type { World } from '../../engine/dream.ts'
import { block, dice } from '../../engine/kit.ts'
import { growLeaves, leafMaterial, type Tuft } from '../../engine/leaves.ts'
import { castOnce, sharpenShadows, weather } from '../../engine/light.ts'
import { rest } from '../../engine/pace.ts'
import { Quads } from '../../engine/quads.ts'
import { DRAWN_ONCE, type Stage } from '../../engine/stage.ts'
import { pourWater } from '../../engine/water.ts'
import { buildArch } from './arch.ts'
import { buildBuilding, growTree, type BuildingKit } from './buildings.ts'
import { facadeMaterial } from './facade.ts'
import { buildPlaza } from './plaza.ts'
import { buildLamps, buildRoads, startTraffic } from './roads.ts'
import { ARCH, fromRiver, ground, planBuildings, PLAZA_HEIGHT, QUAY, room } from './valley.ts'
import { buildQuays, fillWaterfront, sail } from './waterfront.ts'

/** Low and over the right shoulder. It shines along the valley, so neither side puts the arch in shadow. */
const TO_SUN = new Vector3(0.58, 0.235, 0.77).normalize()
/** The sun's compass angle in the sky photo, in radians. */
const SUN_IN_PHOTO = 0.66

const MAP = { left: -1200, right: 1400, back: -3200, front: 600 } as const
/** The valley, from the plaza to the last bend of the river. */
const shapeLand = async () => {
  const STEP = 12.5
  const [wide, deep] = [MAP.right - MAP.left, MAP.front - MAP.back]
  const land = new PlaneGeometry(wide, deep, wide / STEP, deep / STEP).rotateX(-Math.PI / 2).translate((MAP.left + MAP.right) / 2, 0, (MAP.front + MAP.back) / 2)
  const position = land.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)]
    const isPlaza = Math.abs(x) < 26 && z > -16 && z < 30
    position.setY(i, isPlaza ? PLAZA_HEIGHT - 10 : ground(x, z))
    if (i % 400 === 0) await rest()
  }
  land.computeVertexNormals()
  const [normal, colours] = [land.getAttribute('normal'), [] as number[]]
  const [rock, scrub] = [new Color('#4d4a41'), new Color('#38452a')]
  for (let i = 0; i < position.count; i++) {
    const patchy = Math.sin(position.getX(i) * 0.05) * Math.sin(position.getZ(i) * 0.043) * 0.15
    colours.push(...rock.clone().lerp(scrub, MathUtils.smoothstep(normal.getY(i) + patchy, 0.35, 0.75)).toArray())
  }
  land.setAttribute('color', new Float32BufferAttribute(colours, 3))
  return land
}

const loadMaterials = async () => {
  const [plaster, boards, earth, tin, wood, brick, ashlar, stone] = await Promise.all([
    material('plaster', { vertexColors: true, roughness: 0.95 }), material('concrete', { vertexColors: true, roughness: 0.95 }),
    material('rootySoil', { vertexColors: true, roughness: 1 }), material('tinSheet', { vertexColors: true, roughness: 0.75, metalness: 0.2 }), material('doorWood', { vertexColors: true, roughness: 0.9 }),
    material('mossyBrick', { vertexColors: true, roughness: 0.95 }), material('ashlar', { vertexColors: true, roughness: 0.95 }), material('granite', { vertexColors: true, roughness: 0.85 }),
  ])
  const arch = boards.clone()
  Object.assign(arch, { vertexColors: false, color: new Color('#94989a') })
  // Stretched, so that the texture doesn't visibly repeat on something this big.
  for (const map of ['map', 'normalMap', 'roughnessMap'] as const) {
    arch[map] = arch[map]!.clone()
    arch[map].repeat.setScalar(1 / 34)
  }
  const sheet = tin.clone()
  sheet.map = null
  return {
    plaster, sheet, facade: facadeMaterial(), land: new MeshStandardMaterial({ normalMap: earth.normalMap, vertexColors: true, roughness: 1 }), earth, tin, wood, brick, ashlar, stone,
    concrete: weather(boards, 0.7), arch: weather(arch),
    plain: new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide }),
    // `forest` is seen from across the valley, `canopy` from across the street, and `sprig` from across a table.
    forest: leafMaterial({ growth: 'clump', leaves: 3000, long: 9, seed: 7 }), canopy: leafMaterial({ growth: 'clump', leaves: 620, long: 21, seed: 5 }), sprig: leafMaterial({ growth: 'clump', leaves: 130, long: 44, seed: 8 }), trailing: leafMaterial({ growth: 'strands', leaves: 900, long: 13, seed: 6 }), blossom: leafMaterial({ growth: 'clump', leaves: 110, long: 44, seed: 9 }),
  }
}

/** Forest over the valley's sides, and trees between the buildings. */
const plantTrees = (kit: BuildingKit) => {
  const random = dice(404)
  for (let i = 0; i < 30000; i++) {
    const [x, z] = [random.between(-760, 980), random.between(-3100, 90)]
    const { inland } = fromRiver(x, z)
    if (inland < QUAY.width + 3 || (Math.abs(x) < 30 && z > -20 && z < 40) || (Math.abs(x - ARCH.x) < ARCH.wide && Math.abs(z - ARCH.z) < 48)) continue
    const isFaint = z < -1700
    if (isFaint && random.chance(0.5)) continue
    const height = ground(x, z)
    const steep = Math.hypot(ground(x + 4, z) - height, ground(x, z + 4) - height) / 4
    const isForest = height > 96 || steep > 0.75
    if (!isForest && random.chance(0.85)) continue
    // A steep slope has more surface for the same patch of the map.
    for (let more = isForest ? Math.hypot(1, steep) : 1; more > 0; more--) {
      const [tx, tz] = [x + random.between(-6, 6), z + random.between(-6, 6)]
      const isInFront = Math.hypot(tx, tz) < 420 && tz < 0 && tx > tz * 0.35
      const wanted = random.between(8, 14) * (isForest ? 1.9 : 1) * (isFaint ? 1.5 : 1)
      const tall = isInFront ? Math.min(wanted, room(tx, tz)) : wanted
      if (tall > 4) growTree(kit, { at: [tx, ground(tx, tz), tz], tall, shape: random.pick(['round', 'round', 'round', 'parasol']), isDistant: isForest && !isInFront }, i)
    }
  }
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
  /** Moves the river, the boats and the traffic on. */
  pass(seconds: number): void
}

/** The whole valley, from the plaza to the horizon. Both dreams in Ouagadougou look out on it. */
const build = async (stage: Stage): Promise<View> => {
  const scene = new Scene()
  const [m, air] = await Promise.all([loadMaterials(), sky('sunset')])
  scene.background = scene.environment = air
  scene.backgroundRotation.y = scene.environmentRotation.y = SUN_IN_PHOTO - Math.atan2(TO_SUN.z, TO_SUN.x)
  scene.environmentIntensity = 0.75

  const land = new Mesh(await shapeLand(), m.land)
  land.receiveShadow = true
  const quads = new Quads(160)
  const kit: BuildingKit = { quads, plaster: m.plaster, concrete: m.concrete, tin: m.tin, sheet: m.sheet, facade: m.facade, plain: m.plain, tufts: [], forest: [] }
  for (const [i, building] of planBuildings().entries()) {
    buildBuilding(kit, building)
    if (i % 20 === 0) await rest()
  }
  plantTrees(kit)
  await rest()
  buildQuays(quads, m.concrete, m.earth)
  buildRoads(quads, m)
  const traffic = startTraffic()
  const { still, sailing } = await fillWaterfront(quads, m)
  const skyline = await model('brutalKit')
  skyline.traverse(part => { if (part instanceof Mesh) { part.material = m.arch; part.geometry.computeVertexNormals() } })
  skyline.scale.setScalar(36)
  skyline.position.set(190, 10, -2350)
  const gondola = await model('gondola')
  // The model has no floor above the waterline.
  const boards = new Mesh(block(6.4, 0.04, 0.78), m.wood.clone())
  Object.assign(boards.material, { vertexColors: false, color: new Color('#6a4a30') })
  boards.position.set(-0.4, 0.3, 0)
  gondola.add(boards)
  const plaza = await buildPlaza({ ...m, leafy: m.sprig, flower: m.blossom })
  const nearby = [plaza.whole, leafMesh(plaza.leaves, m.sprig, 1), leafMesh(plaza.flowers, m.blossom, 2)]
  for (const part of nearby) part.traverse(piece => piece.layers.set(DRAWN_ONCE))

  const { water, flow } = pourWater(scene, { width: MAP.right - MAP.left, depth: MAP.front - MAP.back, sky: air, toSun: TO_SUN, sunlight: new Color(1, 0.62, 0.3).multiplyScalar(5), mud: new Color('#3c4230').multiplyScalar(0.5), haze: new Color('#a9a7bd') })
  water.position.set((MAP.left + MAP.right) / 2, 0, (MAP.front + MAP.back) / 2)
  scene.add(land, await quads.build(), leafMesh(kit.tufts, m.canopy, 4), leafMesh(kit.forest, m.forest, 5), buildLamps(), traffic.vehicles, buildArch(m.arch, m), still, skyline, ...sailing.map(s => s.boat), ...nearby, gondola, water)

  const shine = (at: Vector3, half: number, pixels: number, far: number) => {
    const sun = new DirectionalLight(new Color(1, 0.7, 0.46), 9)
    sun.target.position.copy(at)
    sun.position.copy(TO_SUN).multiplyScalar(far / 2).add(at)
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(pixels)
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half * 0.6, bottom: -half * 0.6, near: 1, far })
    Object.assign(sun.shadow, { bias: -0.0005, normalBias: half * 0.0009, radius: 2 })
    return sun
  }
  const suns = [shine(new Vector3(0, PLAZA_HEIGHT, 0), 30, 2048, 400), shine(new Vector3(60, 120, -700), 1150, 4096, 3600)]
  scene.add(...suns, ...suns.map(s => s.target), new HemisphereLight('#a9bbe2', '#6f6a66', 0.9))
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

  return {
    gondola, pass,
    world: {
      scene,
      sight: { near: 0.1, far: 7000 },
      air: { toSun: TO_SUN, bright: new Color('#ffb98a').multiplyScalar(1.1), dim: new Color('#9db0cf').multiplyScalar(0.72), density: 0.0006, thinsBy: 140 },
      look: { film: 'video', exposure: 1.1, bloom: 0.18, grain: 0.04, vignette: 0.3, saturation: 0.14, contrast: 0.1, fringe: 0.0004, balance: [0.88, 1, 1.17] },
    },
  }
}

let built: Promise<View> | undefined
/** Both dreams share one view, so each has to set `gondola.visible` when it begins. */
export const loadView = (stage: Stage): Promise<View> => built ??= build(stage)
