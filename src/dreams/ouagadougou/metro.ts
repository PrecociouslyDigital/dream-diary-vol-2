import { Color, Group, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PointLight, Scene } from 'three'
import { model } from '../../engine/assets.ts'
import type { DreamScene } from '../../engine/dream.ts'
import { scatter } from '../../engine/kit.ts'
import { captureReflections } from '../../engine/light.ts'
import { polish } from '../../engine/polish.ts'
import { footstep, listenFrom } from '../../engine/sound.ts'
import { buildStairwell } from './concrete-stairs.ts'
import { FROM_STATION } from './mall-plan.ts'
import { DAYLIGHT, UNDERGROUND } from './mall.ts'
import { doorsAt, GATES, leftToGo, planDoors, planStation, speedAt, STATION, TO_MALL } from './metro-plan.ts'
import { buildTrain } from './metro-train.ts'
import { buildStation } from './metro-station.ts'
import { buildReminder } from './reminder.ts'
import { carryOver, inStairwell } from './stairwell.ts'

const FILM = { exposure: 1.3, balance: [0.94, 0.98, 1.1] } as const
const DARK = new Color('#050506')

/** You come round on a train as it pulls into the station, with a meeting to get to. */
export const metro: DreamScene = {
  name: 'metro',
  shot: { feet: [1.6, 0, STATION.track - 0.45], yaw: 205, pitch: -1, fov: 68 },
  picturedAt: 3.4,
  closeUps: {
    car: { shot: { feet: [-6, 0, STATION.track], yaw: -90, pitch: -2, fov: 70 }, picturedAt: 1 },
    arrived: { shot: { feet: [1.6, 0, STATION.track - 0.45], yaw: 205, pitch: -1, fov: 68 }, picturedAt: 17.5 },
    platform: { shot: { feet: [-10, 0, 3.4], yaw: -84, pitch: 6, fov: 70 }, picturedAt: 18 },
    gates: { shot: { feet: [14, 0, 4.4], yaw: -90, pitch: 2, fov: 66 }, picturedAt: 18 },
  },
  async load(stage) {
    const scene = new Scene()
    scene.background = DARK
    const [{ station, floor }, stairs, { train, slide }, gates, reminder] = await Promise.all([buildStation(), buildStairwell(TO_MALL, { below: UNDERGROUND, above: DAYLIGHT }, FILM), buildTrain(), model('ticketGates'), buildReminder()])
    gates.traverse(part => { if (part instanceof Mesh && part.material instanceof MeshStandardMaterial) Object.assign(part.material, { metalness: 0.2, roughness: 0.4 }) })
    const sliding = new Group().add(station, stairs, scatter(gates, [{ at: [GATES.x, 0, (GATES.z[0] + GATES.z[1]) / 2], turn: [0, 90, 0] }]))
    const lights = [-8, -2.7, 2.7, 8].map(x => {
      const light = new PointLight(new Color(1, 0.94, 0.84), 4.2, 9, 1.6)
      light.position.set(x, 2.15, STATION.track)
      return light
    })
    const onPlatform = [-16, 4, 17].map(x => {
      const light = new PointLight(new Color(1, 0.88, 0.72), 14, 16, 1.5)
      light.position.set(x, 3.6, 3.2)
      return light
    })
    sliding.add(...onPlatform)
    const murk = new HemisphereLight('#dfe8ea', '#8a7f74', 0.5)
    scene.add(sliding, train, ...lights, murk, reminder.panel)
    await captureReflections(stage, scene, [0, 1.5, STATION.track], 0.55)
    polish(scene, floor, { eye: stage.camera, sky: DARK, unseen: [], wet: 0, dusty: 0.15 })
    const doors = { solid: planDoors(), isOpen: false }
    return {
      scene, solids: planStation(), gates: [doors],
      look: { film: 'video', ...FILM, bloom: 0.16, grain: 0.05, vignette: 0.34, saturation: 0.1, contrast: 0.1, fringe: 0.0006 },
      begin() {
        let [clock, stepped] = [0, 0]
        reminder.reset()
        doors.isOpen = false
        slide(0)
        return {
          update(seconds, player) {
            clock += seconds
            sliding.position.x = leftToGo(clock)
            // The car rocks on the rails, less as it slows.
            const rock = speedAt(clock) / 15
            player.eye.position.y += Math.sin(clock * 9.1) * Math.sin(clock * 2.3) * 0.006 * rock
            player.eye.rotateZ(MathUtils.degToRad(Math.sin(clock * 3.7) * Math.sin(clock * 1.3) * 0.35 * rock))
            const open = MathUtils.smootherstep(doorsAt(clock), 0, 1)
            slide(open)
            doors.isOpen = open > 0.8
            reminder.update(seconds, player.eye)
            listenFrom(player.eye)
            if (player.steps !== stepped) {
              stepped = player.steps
              footstep(player.feet.z < STATION.edge ? 'metal' : 'stone')
            }
            return player.feet.x > STATION.right && inStairwell(TO_MALL, player.feet).z < -0.25 ? 'leaving' : 'staying'
          },
          handOver: player => carryOver(player.pose, TO_MALL, FROM_STATION),
        }
      },
    }
  },
}
