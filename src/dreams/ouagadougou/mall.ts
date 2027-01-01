import { AmbientLight, Color, DataUtils, DirectionalLight, HalfFloatType, Scene, Vector3, type DataTexture } from 'three'
import { sky } from '../../engine/assets.ts'
import type { DreamScene } from '../../engine/dream.ts'
import { bakeLight, castOnce, liftBaked, openToSky, reflectionsAt, reflectOnly } from '../../engine/light.ts'
import { polish } from '../../engine/polish.ts'
import { footstep, listenFrom } from '../../engine/sound.ts'
import { DRAWN_ONCE } from '../../engine/stage.ts'
import { pourWater } from '../../engine/water.ts'
import { buildStairwell } from './concrete-stairs.ts'
import { buildHall } from './mall-hall.ts'
import { FROM_STATION, MALL, planMall, TO_PLAZA } from './mall-plan.ts'
import { buildOutlook, WATER } from './outlook.ts'
import { FROM_MALL } from './plaza-plan.ts'
import { carryOver, inStairwell } from './stairwell.ts'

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
/** What the light in the stairwells looks like from the landing. */
export const DAYLIGHT = new Color(0.9, 1, 1.12).multiplyScalar(5)
export const SUNSET = new Color(1.3, 0.95, 0.72).multiplyScalar(4)
export const UNDERGROUND = new Color(1, 0.97, 0.94).multiplyScalar(3.4)

/** An empty mall between the station and the plaza, with one side open to the river. */
export const mall: DreamScene = {
  name: 'mall',
  shot: { feet: [-12.6, 0, 6.3], yaw: 3, pitch: 2.5, fov: 64 },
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

    const [{ hall, floor, props, details }, { outlook, rough, blow }, arrival, exit] = await Promise.all([buildHall(), buildOutlook(), buildStairwell(FROM_STATION, { below: UNDERGROUND, above: DAYLIGHT }, FILM), buildStairwell(TO_PLAZA, { below: DAYLIGHT, above: SUNSET }, FILM)])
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
    const surroundings = await reflectionsAt(stage, scene, [0, 2.2, 5])
    hall.traverse(part => part.layers.set(DRAWN_ONCE))
    for (const part of hall.children) reflectOnly(part, surroundings, part === props ? 0.25 : 0.8)
    liftBaked(hall, new Color(4, 3.5, 3))
    polish(scene, floor, { eye: stage.camera, sky: noon, unseen: [water], wet: 0.36, dusty: 1 })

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
            listenFrom(player.eye)
            if (player.steps !== stepped) {
              stepped = player.steps
              footstep('stone')
            }
            return inStairwell(TO_PLAZA, player.feet).z < -0.25 && player.feet.x > MALL.right ? 'leaving' : 'staying'
          },
          handOver: player => carryOver(player.pose, TO_PLAZA, FROM_MALL),
        }
      },
    }
  },
}
