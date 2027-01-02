import { AmbientLight, Color, DataUtils, DirectionalLight, HalfFloatType, Plane, Scene, Vector3, type DataTexture } from 'three'
import { sky } from '../../engine/assets.ts'
import type { DreamScene } from '../../engine/dream.ts'
import { bakeLight, castOnce, liftBaked, openToSky, reflectionsAt, reflectOnly } from '../../engine/light.ts'
import { mirrorWall, polish } from '../../engine/polish.ts'
import { footstep, listenFrom, loopSound } from '../../engine/sound.ts'
import { DRAWN_ONCE } from '../../engine/stage.ts'
import { pourWater } from '../../engine/water.ts'
import { buildStairwell, DAYLIGHT, SUNSET, UNDERGROUND } from './concrete-stairs.ts'
import { glimpses } from './glimpse.ts'
import { buildHall, WINDOWS } from './mall-hall.ts'
import { carry, FROM_STATION, MALL, planMall, TO_PLAZA } from './mall-plan.ts'
import { WATER } from './land.ts'
import { buildOutlook } from './outlook.ts'
import { TO_MALL } from './metro-plan.ts'
import { FROM_MALL } from './plaza-plan.ts'
import { carryOver, FOV, hasLeft } from './stairwell.ts'

/** The sun's compass angle in the sky photo, in radians. */
const SUN_IN_PHOTO = 0.629
/** High up behind the shops, so that the whole mall is in shade and the hill is in full sun. */
const TO_SUN = new Vector3(0.45, 0.93, 0.9).normalize()

/** Dims the sun in a sky photo, for a scene that has its own sun. */
const withoutSun = (photo: DataTexture): DataTexture => {
  const { data } = photo.image as { data: Uint16Array }
  if (photo.type !== HalfFloatType) throw new Error('This expects a half-float sky')
  const most = DataUtils.toHalfFloat(3)
  for (let i = 0; i < data.length; i++) if (data[i]! > most) data[i] = most
  photo.needsUpdate = true
  return photo
}

const FILM = { exposure: 2.25, balance: [1.05, 1, 0.93] } as const

/** An empty mall between the station and the plaza, with one side open to the river. */
export const mall: DreamScene = {
  name: 'mall',
  shot: { feet: [-12.6, 0, 6.3], yaw: 3, pitch: 2.5, fov: FOV },
  picturedAt: 0,
  closeUps: {
    low: { shot: { feet: [-14, 0, 9.6], yaw: -60, pitch: 20, fov: 68 }, picturedAt: 0 },
    along: { shot: { feet: [-24.5, 0, 4.6], yaw: -86, pitch: 3, fov: 68 }, picturedAt: 0 },
    shops: { shot: { feet: [-12, 0, 2.2], yaw: 160, pitch: 4, fov: 68 }, picturedAt: 0 },
    back: { shot: { feet: [24, 0, 3.6], yaw: 78, pitch: 5, fov: 68 }, picturedAt: 0 },
  },
  async load(stage) {
    const scene = new Scene()
    const noon = withoutSun(await sky('noon'))
    const turn = SUN_IN_PHOTO - Math.atan2(TO_SUN.z, TO_SUN.x)
    scene.background = noon
    scene.backgroundRotation.set(0, turn, 0)

    const [{ hall, floor, mirrors, windows, props, goods, panels, roll, details }, { outlook, blades, rough, blow }, arrival, exit] = await Promise.all([buildHall(), buildOutlook(), buildStairwell(FROM_STATION, { below: UNDERGROUND, above: DAYLIGHT }, FILM, { glimpse: glimpses.station, main: stage.camera }), buildStairwell(TO_PLAZA, { below: DAYLIGHT, above: SUNSET }, FILM, 'above')])
    openToSky(outlook, noon, turn, 1)
    const { water, flow } = pourWater(scene, { width: 7000, depth: 260, sky: noon, toSun: TO_SUN, sunlight: new Color(1, 0.95, 0.85).multiplyScalar(0.5), mud: new Color('#1d4a5c').multiplyScalar(0.55), haze: new Color('#a8c4e0').multiplyScalar(0.8) })
    water.position.set(0, WATER.y, (WATER.near + WATER.far) / 2)
    for (const indoors of [hall, arrival, exit]) indoors.traverse(part => part.layers.set(DRAWN_ONCE))

    const sun = new DirectionalLight(new Color(1, 0.95, 0.86), 4.6)
    sun.target.position.set(0, 0, -250)
    sun.position.copy(TO_SUN).multiplyScalar(700).add(sun.target.position)
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(4096)
    Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 330, bottom: -330, near: 1, far: 1400 })
    Object.assign(sun.shadow, { bias: -0.00004, normalBias: 0.35, radius: 1.5 })
    scene.add(outlook, hall, arrival, exit, sun, sun.target, new AmbientLight('#dbe2e6', 0.36))
    await castOnce(stage, scene, sun)
    hall.traverse(part => part.layers.enable(0))
    const long = MALL.right - MALL.left
    await bakeLight(stage, scene, { centre: [0, 4.19, 8.04], size: [long - 0.1, 8.34, 17.88], probes: [19, 5, 8], bounces: 2, details: [...details, outlook], standIns: rough })
    scene.add(water)
    const from = [0, 2.2, 5] as const
    const surroundings = { seen: await reflectionsAt(stage, scene, from), from, low: [MALL.left, 0, -60] as const, high: [MALL.right, MALL.ceiling, MALL.front] as const }
    hall.traverse(part => part.layers.set(DRAWN_ONCE))
    for (const part of hall.children) reflectOnly(part, surroundings, part === props || part === panels ? 0.25 : part === windows ? 0 : 0.6)
    liftBaked(hall, new Color(4, 3.5, 3))
    const unseen = [water, blades]
    polish(scene, floor, { eyes: [stage.camera, glimpses.mall.eye], sky: noon, unseen, wet: 0.36, dusty: 1 })
    mirrorWall(scene, mirrors, new Plane(new Vector3(0, 0, -1), WINDOWS), { eyes: [stage.camera], sky: noon, unseen: [...unseen, goods] })

    glimpses.mall.room = { scene, stairwell: TO_PLAZA, film: FILM, unseen: [goods, windows, water, blades] }
    return {
      scene, solids: planMall(),
      sight: { near: 0.1, far: 6000 },
      air: { toSun: TO_SUN, bright: new Color('#c4d8ec').multiplyScalar(0.8), dim: new Color('#9dbde0').multiplyScalar(0.75), skyBright: new Color(0.6, 0.85, 1.15), skyDim: new Color(0.42, 0.72, 1.2), disc: { colour: new Color(8, 8, 7), wide: 0.5 }, density: 0.00014, thinsBy: 700 },
      look: { film: 'video', ...FILM, bloom: 0.08, grain: 0.035, vignette: 0.3, saturation: 0.3, contrast: 0.08, fringe: 0.0004 },
      begin() {
        let stepped = 0
        return {
          update(seconds, player) {
            flow(seconds)
            blow(seconds)
            roll(seconds)
            const carried = carry(player.feet, seconds)
            if (carried.x > 0) player.shift(new Vector3(carried.x, carried.y, 0))
            listenFrom(player.eye)
            if (player.steps !== stepped) {
              stepped = player.steps
              footstep('stone')
            }
            return hasLeft(FROM_STATION, 'down', player.feet) ? 'returning' : hasLeft(TO_PLAZA, 'up', player.feet) ? 'leaving' : 'staying'
          },
          startSound() {
            const water = loopSound('river')
            water.setVolume(0.12)
            return water.stop
          },
          handOver: player => carryOver(player.pose, TO_PLAZA, FROM_MALL),
          handBack: player => carryOver(player.pose, FROM_STATION, TO_MALL),
        }
      },
    }
  },
}
