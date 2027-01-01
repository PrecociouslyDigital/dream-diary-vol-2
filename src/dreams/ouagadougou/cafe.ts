import { Vector3 } from 'three'
import type { DreamScene } from '../../engine/dream.ts'
import { footstep, listenFrom } from '../../engine/sound.ts'
import { HIGH, planPlaza } from './plaza-plan.ts'
import { BEGINNING, isSettled, look } from './settle.ts'
import { ARCH } from './valley.ts'
import { loadView } from './view.ts'

const TO_ARCH = new Vector3(ARCH.x, 0, ARCH.z).normalize()

/** The view from the café. It ends once someone has stood and taken it in. */
export const plaza: DreamScene = {
  name: 'plaza',
  shot: { feet: [0, HIGH, 1.5], yaw: -6, pitch: -2, fov: 60 },
  picturedAt: 0,
  closeUps: {
    arch: { shot: { feet: [0, HIGH, 1.5], yaw: -1, pitch: 9, fov: 30 }, picturedAt: 0 },
    city: { shot: { feet: [0, HIGH, 1.5], yaw: -14, pitch: -5, fov: 24 }, picturedAt: 0 },
    back: { shot: { feet: [0, HIGH, 2], yaw: 165, pitch: 2, fov: 70 }, picturedAt: 0 },
    above: { shot: { feet: [0, 420, 260], yaw: 0, pitch: -32, fov: 60 }, picturedAt: 0 },
  },
  async load(stage) {
    const { world, gondola, pass } = await loadView(stage)
    return {
      ...world,
      solids: planPlaza(),
      begin() {
        gondola.visible = false
        let gaze = BEGINNING
        let stepped = 0
        let walked = 0
        return {
          update(seconds, player) {
            pass(seconds)
            listenFrom(player.eye)
            if (player.steps !== stepped) {
              stepped = player.steps
              footstep('stone')
            }
            const speed = seconds > 0 ? (player.metresWalked - walked) / seconds : 0
            walked = player.metresWalked
            gaze = look(gaze, { seconds, speed, facing: player.looking.setY(0).normalize().dot(TO_ARCH) })
            return isSettled(gaze) ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
}
