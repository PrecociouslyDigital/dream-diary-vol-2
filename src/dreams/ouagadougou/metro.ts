import { Color, Group, HemisphereLight, MathUtils, PointLight, Scene } from 'three'
import type { DreamScene } from '../../engine/dream.ts'
import { captureReflections } from '../../engine/light.ts'
import { polish } from '../../engine/polish.ts'
import { chime, footstep, listenFrom, loopSound, playExactly } from '../../engine/sound.ts'
import { buildStairwell, DAYLIGHT, UNDERGROUND } from './concrete-stairs.ts'
import { FROM_STATION } from './mall-plan.ts'
import { glimpses } from './glimpse.ts'
import { brakingAt, cars, clunkBetween, CRUISES, doorsAt, leftToGo, planDoors, planStation, speedAt, STATION, STOPS_AT, TO_MALL } from './metro-plan.ts'
import { buildTrain } from './metro-train.ts'
import { buildStation } from './metro-station.ts'
import { buildReminder } from './reminder.ts'
import { carryOver, FOV, hasLeft } from './stairwell.ts'

const FILM = { exposure: 1.3, balance: [0.94, 0.98, 1.1] } as const
/** The recording starts a little before the train brakes. */
const ARRIVAL = { from: CRUISES - 3.2, fade: 1.5 } as const
/** The sideways speed a clunk gives the hand straps, in metres per second for each unit of loudness. */
const JOLT = 0.035
const DARK = new Color('#050506')

/** You come round on a train, with a meeting to get to. */
export const metro: DreamScene = {
  name: 'metro',
  shot: { feet: [1.6, 0, STATION.track - 0.45], yaw: 214, pitch: 3, fov: FOV },
  picturedAt: 7.4,
  closeUps: {
    door: { shot: { feet: [2.745, 0, STATION.track - 0.5], yaw: 180, pitch: 14, fov: 74 }, picturedAt: 2 },
    car: { shot: { feet: [-6, 0, STATION.track], yaw: -90, pitch: -2, fov: 70 }, picturedAt: 1 },
    arrived: { shot: { feet: [1.6, 0, STATION.track - 0.45], yaw: 205, pitch: -1, fov: 68 }, picturedAt: STOPS_AT + 4.5 },
    platform: { shot: { feet: [-10, 0, 3.4], yaw: -84, pitch: 6, fov: 70 }, picturedAt: STOPS_AT + 4.5 },
    tunnel: { shot: { feet: [16, 0, 2.6], yaw: -50, pitch: 2, fov: 70 }, picturedAt: STOPS_AT + 4.5 },
  },
  async load(stage) {
    const scene = new Scene()
    scene.background = DARK
    const [{ station, tunnel, passBy, floor }, stairs, { train, slide, move, sway }, reminder] = await Promise.all([buildStation(), buildStairwell(TO_MALL, { below: UNDERGROUND, above: DAYLIGHT }, FILM, 'above'), buildTrain(), buildReminder()])
    const sliding = new Group().add(station, stairs)
    const lights = cars.flatMap(middle => middle === 0 ? [-8, -2.7, 2.7, 8] : [middle - 7, middle, middle + 7]).map(x => {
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
    scene.add(sliding, tunnel, train, ...lights, murk, reminder.panel)
    await captureReflections(stage, scene, [0, 1.5, STATION.track], 0.55)
    polish(scene, floor, { eyes: [stage.camera, glimpses.station.eye], sky: DARK, unseen: [], wet: 0, dusty: 0.15 })
    glimpses.station.room = { scene, stairwell: TO_MALL, film: FILM, unseen: [] }
    const doors = { solid: planDoors(), isOpen: false }
    return {
      scene, solids: planStation(), gates: [doors],
      look: { film: 'video', ...FILM, bloom: 0.16, grain: 0.05, vignette: 0.34, saturation: 0.1, contrast: 0.1, fringe: 0.0006 },
      begin(from) {
        // Someone who comes back from the mall finds the train already stopped.
        const hasArrived = from === 'after'
        let [clock, stepped, heard] = [hasArrived ? 60 : 0, 0, 0]
        let stopArriving: (() => void) | undefined
        let ride: ReturnType<typeof loopSound> | undefined
        reminder.reset(hasArrived)
        doors.isOpen = hasArrived
        slide(hasArrived ? 1 : 0)
        move(hasArrived ? 0 : 1)
        return {
          update(seconds, player) {
            if (clock < STOPS_AT && clock + seconds >= STOPS_AT) chime()
            if (!hasArrived && clock < ARRIVAL.from && clock + seconds >= ARRIVAL.from) stopArriving = playExactly('trainArrives', 0.5, ARRIVAL.fade)
            clock += seconds
            const isAboard = player.feet.z < STATION.edge
            ride?.setVolume(0.06 + 0.85 * (speedAt(clock) / 15) ** 0.7 * (isAboard ? 1 : 0))
            sliding.position.x = leftToGo(clock)
            passBy(leftToGo(clock))
            move(leftToGo(clock) / leftToGo(0))
            const rumble = speedAt(clock) / 15
            const hears = ride?.playedTo() ?? heard
            sway(seconds, { braking: brakingAt(clock), jolt: clunkBetween(heard, hears) * JOLT * rumble, rumble })
            heard = hears
            const open = MathUtils.smootherstep(doorsAt(clock), 0, 1)
            slide(open)
            doors.isOpen = open > 0.8
            reminder.update(seconds, player.eye)
            listenFrom(player.eye)
            if (player.steps !== stepped) {
              stepped = player.steps
              footstep(isAboard ? 'metal' : 'stone')
            }
            return hasLeft(TO_MALL, 'up', player.feet) ? 'leaving' : 'staying'
          },
          startSound() {
            ride = loopSound('trainRide')
            return () => { ride?.stop(); stopArriving?.() }
          },
          handOver: player => carryOver(player.pose, TO_MALL, FROM_STATION),
        }
      },
    }
  },
}
