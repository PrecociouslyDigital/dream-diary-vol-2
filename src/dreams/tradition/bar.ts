import { Color, HemisphereLight, Scene } from 'three'
import { captureReflections } from '../../engine/light.ts'
import { sitting } from '../../engine/player.ts'
import { sceneWith } from '../../engine/scene.ts'
import { listenFrom, loopSound, playSound, soundFrom } from '../../engine/sound.ts'
import { say } from '../../engine/subtitles.ts'
import { PLAYER } from './bar-plan.ts'
import { buildBar, PALM_AT } from './bar-room.ts'
import { saidBetween } from './bar-story.ts'
import { buildDesk, DESK_ACTIONS } from './desk.ts'
import { seatPartner } from './partner.ts'

const START = { feet: PLAYER.feet, yaw: 0, pitch: -14, fov: 56 } as const

/** Seconds between shadow redraws while no crayon is moving. */
const SHADOWS_EVERY = 0.2

/** The booth where the player fills in the report across from their partner. */
export const diveBar = sceneWith(DESK_ACTIONS, {
  name: 'bar',
  gait: sitting({ eyes: PLAYER.eyes, turns: PLAYER.turns }),
  shot: START,
  picturedAt: 0.5,
  closeUps: {
    face: { shot: { ...START, pitch: -1, fov: 18 }, picturedAt: 0.2 },
    report: { shot: START, picturedAt: 2, taps: { 0.1: 'lean in' } },
    narrative: { shot: START, picturedAt: 2.6, taps: { 0.1: 'lean in', 1.2: 'page right' } },
    hands: { shot: { ...START, pitch: -24, fov: 22 }, picturedAt: 0.2 },
    right: { shot: { ...START, yaw: -60 }, picturedAt: 0.2 },
  },
  async load(stage) {
    const scene = new Scene()
    scene.background = new Color('#050404')
    const [room, partner, desk] = await Promise.all([buildBar(), seatPartner(), buildDesk(stage.renderer)])
    scene.add(room, partner.body, desk.group, new HemisphereLight('#a08a80', '#4a3a30', 0.5))
    await captureReflections(stage, scene, [0.3, 1.3, 0], 0.5)
    return {
      scene,
      solids: [{ centre: [0, -0.5, PLAYER.feet[2]], size: [4, 1, 4] }],
      look: { film: 'video', exposure: 1.15, bloom: 0.4, grain: 0.06, vignette: 0.42, saturation: 0.08, contrast: 0.1, fringe: 0.0004 },
      begin() {
        let [time, sinceShadows] = [0, Infinity]
        let rub: ReturnType<typeof loopSound> | undefined
        desk.begin()
        return {
          startSound() {
            const murmur = loopSound('barMurmur')
            murmur.setVolume(0.34)
            const sign = soundFrom(PALM_AT)
            const buzz = loopSound('neonBuzz', sign)
            buzz.setVolume(0.5)
            rub = loopSound('crayonRub')
            rub.setVolume(0)
            return () => {
              for (const sound of [murmur, buzz, rub]) sound?.stop()
              sign.disconnect()
            }
          },
          update(seconds, player) {
            for (const line of saidBetween(time, time + seconds)) say(line)
            time += seconds
            listenFrom(player.eye)
            if (desk.update(seconds, player)) void playSound('crayonDrop', 0.2)
            rub?.setVolume(Math.min(0.7, desk.rubbing * 3))
            partner.sit(time, player.glance)
            sinceShadows += seconds
            if (desk.isMoving || sinceShadows > SHADOWS_EVERY) {
              stage.renderer.shadowMap.needsUpdate = true
              sinceShadows = 0
            }
            return desk.isSigned ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
})
