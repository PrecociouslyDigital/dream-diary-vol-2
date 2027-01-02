import { Vector3 } from 'three'
import type { DreamScene } from '../../engine/dream.ts'
import { cityNoise, DOCKS, footstep, listenFrom } from '../../engine/sound.ts'
import { TO_PLAZA } from './mall-plan.ts'
import { FROM_MALL, HIGH, HOLE, isDownStairs, LOW, planPlaza } from './plaza-plan.ts'
import { BEGINNING, isSettled, look, PATIENCE } from './settle.ts'
import { carryOver, hasLeft, isOnLowerFlight, STAIRS } from './stairwell.ts'
import { ARCH } from './valley.ts'
import { loadView } from './view.ts'

const TO_ARCH = new Vector3(ARCH.x, 0, ARCH.z).normalize()

/** How far down the stairs someone goes before they have turned their back on the plaza. */
const GONE = HIGH - STAIRS.rise * 0.45

/** The view from the café. It ends once someone has taken it in, leaves the courtyard by the stairs, or has stayed too long. Before they step into the courtyard, they can turn back to the mall. */
export const plaza: DreamScene = {
  name: 'plaza',
  shot: { feet: [0, HIGH, 1.5], yaw: -5, pitch: -0.5, fov: 52 },
  picturedAt: 0,
  closeUps: {
    arch: { shot: { feet: [0, HIGH, 1.5], yaw: -1, pitch: 9, fov: 30 }, picturedAt: 0 },
    city: { shot: { feet: [0, HIGH, 1.5], yaw: -14, pitch: -5, fov: 24 }, picturedAt: 0 },
    back: { shot: { feet: [0, HIGH, 2], yaw: 165, pitch: 2, fov: 70 }, picturedAt: 0 },
    stairs: { shot: { feet: [2, HIGH - 2.6, 10.3], yaw: 0, pitch: 12, fov: 66 }, picturedAt: 0 },
    above: { shot: { feet: [0, 420, 260], yaw: 0, pitch: -32, fov: 60 }, picturedAt: 0 },
  },
  async load(stage) {
    const { world, gondola, outside, below, mirrorStill, pass } = await loadView(stage)
    return {
      ...world,
      solids: planPlaza(),
      begin() {
        gondola.visible = false
        mirrorStill(true)
        let docks: ReturnType<typeof cityNoise> | undefined
        let gaze = BEGINNING
        let stepped = 0
        let walked = 0
        let hasArrived = false
        let stayed = 0
        return {
          update(seconds, player) {
            pass(seconds)
            docks?.update(seconds)
            listenFrom(player.eye)
            if (player.steps !== stepped) {
              stepped = player.steps
              footstep('stone')
            }
            const speed = seconds > 0 ? (player.metresWalked - walked) / seconds : 0
            walked = player.metresWalked
            const { y } = player.feet
            outside.visible = !isOnLowerFlight(FROM_MALL, player.eye.position)
            below.visible = !isDownStairs(player.feet)
            hasArrived ||= y > HIGH - 0.1 && player.feet.z < HOLE.front - 0.5
            // The view only narrows near the top, so that it holds still for someone who turns back.
            if (hasArrived || y > HIGH - 0.9) player.settleView(plaza.shot.fov, seconds)
            if (!hasArrived && hasLeft(FROM_MALL, 'down', player.feet)) return 'returning'
            if (hasArrived) stayed += seconds
            if (stayed > PATIENCE) return 'leaving'
            if (hasArrived && y < GONE && y < LOW - 0.5) return 'leaving'
            if (y < LOW - 0.5) return 'staying'
            gaze = look(gaze, { seconds, speed, facing: player.looking.setY(0).normalize().dot(TO_ARCH) })
            return isSettled(gaze) ? 'leaving' : 'staying'
          },
          startSound() {
            docks = cityNoise(DOCKS)
            return docks.stop
          },
          handBack: player => carryOver(player.pose, FROM_MALL, TO_PLAZA),
        }
      },
    }
  },
}
