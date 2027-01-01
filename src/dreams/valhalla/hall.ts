import { Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshStandardMaterial, PointLight, Scene, Vector3, type Material, type Object3D } from 'three'
import { material, model, sky } from '../../engine/assets.ts'
import type { DreamScene } from '../../engine/dream.ts'
import { Batch, block, clad, sift } from '../../engine/kit.ts'
import { captureReflections, castOnce } from '../../engine/light.ts'
import { place } from '../../engine/layout.ts'
import { rest } from '../../engine/pace.ts'
import { sitting } from '../../engine/player.ts'
import { echo, listenFrom, loopSound, soundFrom } from '../../engine/sound.ts'
import { say } from '../../engine/subtitles.ts'
import { flicker, light } from './fire.ts'
import { BENCH_MOVES, CLEARED, FLOOR, flames, HEARTH, HIGH_TABLE, HIM, INSIDE, PLAYER, TABLE_TOP, TAKEN_OUT, WINDOW, type Box } from './plan.ts'
import { sitDown, stirring } from './posture.ts'
import { BEGINNING, next } from './story.ts'

/** Low enough to reach his face through the windows. */
const SUN = new Vector3(-1, 0.24, 0.17).normalize()
const SUN_IN_PHOTO = 0.63
const FIRELIGHT = new Color(1, 0.5, 0.18)

const isIn = ({ x, y, z }: Vector3, { from, to }: Box) => x > from[0] && x < to[0] && y > from[1] && y < to[1] && z > from[2] && z < to[2]
const FURNITURE = /^(TableWood|BenchWood)_Mat$/
const LAID = /^(DrinkingHorn|PlateSteel)_Mat$/
const HORN = 'DrinkingHorn_Mat'
/** Furniture is all below this. The building uses the same wood higher up. */
const HEAD_HEIGHT = 1.2

const buildHall = async (): Promise<Object3D> => {
  const [found, floor, beam, table] = await Promise.all([model('meadHall'), material('hallFloor', { color: '#a08a78' }), material('hallBeam', { color: '#8d6a4c' }), material('hallTable', { color: '#a5805f' })])
  const isTaken = (middle: Vector3, { name }: Material) =>
    (isIn(middle, TAKEN_OUT) && middle.y > FLOOR + 0.005 && (FURNITURE.test(name) || LAID.test(name)))
    || (LAID.test(name) && isIn(middle, CLEARED))
    || (name === HORN && middle.z > HIGH_TABLE)
  const hall = new Group()
  const furniture = sift(found, (middle, m) => FURNITURE.test(m.name) && middle.y < HEAD_HEIGHT && !isTaken(middle, m))
  await rest()
  const shell = sift(found, (middle, m) => !(FURNITURE.test(m.name) && middle.y < HEAD_HEIGHT) && !isTaken(middle, m))
  await rest()
  const reclad = (root: Object3D, choose: (name: string) => Material | undefined) => root.traverse(part => {
    if (!(part instanceof Mesh)) return
    const chosen = choose((part.material as Material).name)
    if (!chosen) return
    part.geometry = clad(part.geometry)
    part.material = chosen
  })
  const bench = sift(found, (middle, { name }) => name === 'BenchWood_Mat' && isIn(middle, TAKEN_OUT))
  reclad(bench, () => table)
  bench.position.x = BENCH_MOVES
  reclad(furniture, () => table)
  reclad(shell, name => ({ WoodFloor_Mat: floor, lambert18: beam })[name])

  // The model has no front wall, so this is a copy of the back one, turned around. The back wall stands on the dais, so a board fills the gap under the copy.
  const front = sift(found, (middle, { name }) => (middle.z < -14.19 && /^(Walls_Mat|WallMoulding_Mat|lambert23)$/.test(name)) || (middle.z < -13.5 && Math.abs(middle.x) < 5 && name === 'Pillar_Mat'))
  front.rotation.y = Math.PI
  const boards = new Batch()
  boards.add(beam, block(INSIDE.right - INSIDE.left + 0.4, 0.34, 0.24), { at: [0, 0.16, 14.34] })
  for (const z of [-6.25, 10.64]) boards.add(beam, block(0.1, 3.5, 5), { at: [8.5, 1.74, z] })
  boards.add(beam, block(3, 0.9, 0.1), { at: [-0.1, 7.2, 14.45] })
  hall.add(furniture, bench, shell, front, boards.build())
  hall.traverse(part => {
    if (!(part instanceof Mesh)) return
    part.castShadow = part.receiveShadow = true
    // Some of the model's tangents are zero, which draws black. The shader can work them out itself.
    part.geometry.deleteAttribute('tangent')
    const painted = part.material as Material
    painted.shadowSide = DoubleSide
    if (painted instanceof MeshStandardMaterial && painted.name === HORN) painted.color.set('#b59a78')
  })
  return hall
}

/** A few limp leaves, in a bowl that is much too big for them. */
const buildSalad = async () => {
  const [bowl, lettuce] = await Promise.all([model('woodenBowl'), model('lettuceBowl')])
  lettuce.traverse(part => {
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
    part.material = Object.assign(part.material.clone(), { side: DoubleSide, roughness: 0.62, metalness: 0 })
    part.material.color.lerp(new Color('#7d8040'), 0.6).multiplyScalar(0.5)
  })
  const salad = new Group()
  lettuce.scale.set(0.58, 0.5, 0.58)
  lettuce.position.y = 0.028
  bowl.scale.set(1.05, 0.66, 1.05)
  salad.add(bowl, lettuce)
  return salad
}

const seatOldViking = async () => {
  const man = await model('oldViking')
  const skins: Mesh[] = []
  man.traverse(part => {
    if (!(part instanceof Mesh)) return
    part.geometry = sitDown(part.geometry)
    part.updateMorphTargets()
    skins.push(part)
    part.castShadow = part.receiveShadow = true
  })
  man.position.set(HIM.x, FLOOR, HIM.z)
  man.rotation.y = -Math.PI / 2
  return {
    body: man,
    stir(time: number) {
      const { breath, lean } = stirring(time)
      for (const { morphTargetInfluences } of skins) morphTargetInfluences!.splice(0, 2, breath, lean)
    },
  }
}

const layTable = async () => {
  const [salad, fork, tankard] = await Promise.all([buildSalad(), model('woodenFork'), model('tankard')])
  const y = TABLE_TOP
  return [
    place('valhalla salad', salad, { at: [HIM.x - 0.77, y, HIM.z - 0.1] }),
    place('valhalla fork', fork, { at: [HIM.x - 0.86, y, HIM.z + 0.2], turn: [0, 168, 0] }),
    place('valhalla tankard', tankard, { at: [HIM.x - 0.9, y, HIM.z - 0.62], turn: [0, -50, 0] }),
  ]
}

const HIS_HEAD = new Vector3(HIM.x - HIM.leans, HIM.head, HIM.z)
/** How far off him still counts as looking at him, in radians. */
const NEAR_ENOUGH = 0.35

const START = { feet: [PLAYER.x, FLOOR, PLAYER.z], yaw: -90, pitch: -3, fov: 50 } as const
const AT_HIM = { ...START, yaw: -42, pitch: -4 } as const

export const meadHall: DreamScene = {
  name: 'meadhall',
  shot: START,
  picturedAt: 1,
  closeUps: {
    hand: { shot: { ...AT_HIM, pitch: -13, yaw: -46, fov: 16 }, picturedAt: 0.5 },
    him: { shot: AT_HIM, picturedAt: 0.5 },
    face: { shot: { ...AT_HIM, pitch: -2, fov: 20 }, picturedAt: 0.5 },
    salad: { shot: { ...AT_HIM, pitch: -12, fov: 22 }, picturedAt: 0.5 },
    left: { shot: { ...START, yaw: START.yaw + PLAYER.turns }, picturedAt: 0.5 },
    right: { shot: { ...START, yaw: START.yaw - PLAYER.turns }, picturedAt: 0.5 },
  },
  async load(stage) {
    const scene = new Scene()
    const [hall, air, man, table] = await Promise.all([buildHall(), sky('sunset'), seatOldViking(), layTable()])
    scene.background = scene.environment = air
    scene.backgroundRotation.y = scene.environmentRotation.y = SUN_IN_PHOTO - Math.atan2(SUN.z, SUN.x)
    scene.backgroundIntensity = 1.6
    scene.environmentIntensity = 0.05

    const fire = light([...flames, ...[-0.42, -0.2, 0.02, 0.25, 0.45].map((along, i) => ({ at: [HEARTH[0], HEARTH[1], HEARTH[2] + along] as const, height: [0.5, 0.8, 0.95, 0.7, 0.45][i]!, width: 0.5 }))])
    scene.add(hall, man.body, ...table, fire.mesh)

    const sun = new DirectionalLight(new Color(1, 0.78, 0.5), 11)
    sun.position.copy(SUN).multiplyScalar(30)
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(4096)
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 11, bottom: -11, near: 1, far: 60 })
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.02
    const glows = [
      { at: [6.7, 1.1, HEARTH[2]], strength: 34 }, { at: [-0.1, 4.5, -2.96], strength: 9 }, { at: [-0.1, 4.5, 7.31], strength: 9 }, { at: [0, 2.6, -12.4], strength: 7 },
    ].map(({ at: [x, y, z], strength }) => {
      const lamp = new PointLight(FIRELIGHT, strength, 0, 2)
      lamp.position.set(x!, y!, z!)
      return { lamp, strength }
    })
    // Stands in for the glow of the windows on his face.
    const daylight = new PointLight(new Color(1, 0.84, 0.64), 17, 0, 2)
    daylight.position.set(-6.9, 2, HIM.z + 0.5)
    scene.add(sun, sun.target, daylight, new HemisphereLight('#d8c3a5', '#8a6242', 2.8), ...glows.map(g => g.lamp))
    await castOnce(stage, scene, sun)
    await captureReflections(stage, scene, [-4, 1.8, 2.3], 0.8)

    return {
      scene,
      solids: [{ centre: [PLAYER.x, FLOOR - 0.5, PLAYER.z], size: [4, 1, 4] }],
      gait: sitting(PLAYER),
      beams: { sun, colour: new Color(1, 0.7, 0.38).multiplyScalar(1.6), density: 0.03, steps: 64, sky: new Color(1, 1, 1), period: 60, corner: -30 },
      look: { film: 'video', exposure: 1.1, bloom: 0.35, grain: 0.06, vignette: 0.4, saturation: 0.12, contrast: 0.12, fringe: 0.0005 },
      begin() {
        let [time, story] = [0, BEGINNING]
        return {
          startSound() {
            const hearth = loopSound('hearth', soundFrom(new Vector3(...HEARTH)))
            hearth.setVolume(0.8)
            // The others are out fighting.
            const outside = soundFrom(new Vector3(...WINDOW))
            const battle = loopSound('farBattle', echo(2.8, outside))
            battle.setVolume(0.1)
            return () => {
              hearth.stop()
              battle.stop()
              // Cuts off the last of the echo.
              outside.disconnect()
            }
          },
          update(seconds, player) {
            listenFrom(player.eye)
            time += seconds
            const toHim = HIS_HEAD.clone().sub(player.eye.position)
            const moved = next(story, { seconds, isLooking: player.looking.angleTo(toHim) < NEAR_ENOUGH })
            story = moved.story
            if (moved.says) say(moved.says)
            fire.burn(seconds)
            man.stir(time)
            glows.forEach(({ lamp, strength }, i) => { lamp.intensity = strength * flicker(time + i * 3.7) })
            return story.kind === 'over' ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
}
