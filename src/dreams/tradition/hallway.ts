import { Color, HemisphereLight, MathUtils, Scene, Vector3 } from 'three'
import { captureReflections } from '../../engine/light.ts'
import type { Gate } from '../../engine/physics.ts'
import { AFTER_A_SHOT, loadPistol, PISTOL_ACTIONS } from '../../engine/pistol/pistol.ts'
import { STROLL, type PlayerFor } from '../../engine/player.ts'
import { sceneWith } from '../../engine/scene.ts'
import { footstep, listenFrom, loopSound, playAt, soundFrom } from '../../engine/sound.ts'
import { advance, spotOf, turnedAway, WAITING } from './charge.ts'
import { buildHallway } from './hall-build.ts'
import { DOOR, doorAt, facedFrom, FLOOR, HALL, lapFrom, solids, START, STOREY, TOP } from './hall-plan.ts'
import { buildTarget } from './target.ts'

/** How near the middle of the view the target has to be before the player counts as looking at it. */
const IN_VIEW = Math.cos(MathUtils.degToRad(24))
const CHEST = 1.15
const DOWN = new Vector3(0, -1, 0)
type Look = PlayerFor['surfaceAlong']
const AT_DOOR = { feet: [-0.62, FLOOR, HALL.back + 0.75] as const, yaw: 7, pitch: -3, fov: 64 }

/** A police officer climbs to the second floor of an apartment building. */
export const hallway = sceneWith(PISTOL_ACTIONS, {
  name: 'hallway',
  gait: { ...STROLL, lean: { reach: 0.42, tilt: 13 } },
  shot: START,
  picturedAt: 0.3,
  closeUps: {
    peek: { shot: AT_DOOR, picturedAt: 0.5 },
    noticed: { shot: AT_DOOR, picturedAt: 1.5 },
    rush: { shot: { ...AT_DOOR, feet: [-0.3, FLOOR, -4.6], yaw: 2 }, picturedAt: 2.5, taps: { 0.3: 'fire' } },
    shot: { shot: { ...AT_DOOR, feet: [-0.3, FLOOR, -4.6], yaw: 2 }, picturedAt: 2.2, taps: { 0.1: 'fire', 2: 'fire' } },
    landing: { shot: { feet: [-0.6, FLOOR * 0.62, -2.6], yaw: 0, pitch: 2, fov: 64 }, picturedAt: 0.3 },
  },
  async load(stage) {
    const scene = new Scene()
    scene.background = new Color('#0b0b0c')
    const [hall, target, pistol] = await Promise.all([buildHallway(), buildTarget(), loadPistol()])
    scene.add(hall.group, target.figure, target.spray, pistol.group, new HemisphereLight('#e8e4d4', '#5a5240', 0.7))
    const door: Gate = { solid: doorAt(DOOR.ajar), isOpen: false }
    hall.swing(DOOR.ajar)
    hall.furnish(1)
    pistol.group.position.y = -100
    await captureReflections(stage, scene, [0.5, FLOOR + 1.5, -4.6], 0.6)
    pistol.group.position.y = 0
    return {
      scene, solids, gates: [door],
      look: { film: 'video', exposure: 1.05, bloom: 0.35, grain: 0.06, vignette: 0.42, saturation: -0.02, contrast: 0.12, fringe: 0.0005 },
      begin() {
        let charge = WAITING
        let open: number = DOOR.ajar
        let ground = FLOOR
        /** Seconds since the target was shot. */
        let sinceShot: number | undefined
        let [isAlarmed, hasArrived, steps] = [false, false, 0]
        pistol.reset()
        target.reset()
        door.isOpen = false
        hall.swing(open)
        hall.castShadows()
        const standTarget = (player: Vector3, seconds: number, surfaceAlong: Look) => {
          const { x, z } = spotOf(charge)
          // It follows the stairs down.
          const below = surfaceAlong(new Vector3(x, ground + 0.9, z), DOWN, 6)?.at.y ?? ground
          ground += (below - ground) * (1 - Math.exp(-18 * seconds))
          const facing = Math.atan2(player.x - x, player.z - z) + MathUtils.degToRad(turnedAway(charge))
          const running = charge.kind === 'rushing' ? charge.for : 0
          const haste = Math.min(1, running * 5)
          const at = new Vector3(x, ground + Math.abs(Math.sin(running * 15)) * 0.035 * haste, z)
          target.stand(at, facing, Math.sin(running * 15) * 0.075 * haste, 0.11 * haste)
          return at
        }
        const fire = (at: Vector3, surfaceAlong: Look) => {
          if (!pistol.shot) return
          isAlarmed = true
          // The door stops a shot that doesn't go through the gap.
          const { from, way } = pistol.shot
          const wall = surfaceAlong(from, way, 30)
          const isClear = !wall || wall.at.distanceTo(from) > at.clone().setY(from.y).distanceTo(from) - 0.3
          if (isClear && target.shoot(from, way)) sinceShot ??= 0
        }
        let rush: { sound: ReturnType<typeof loopSound>; spot: ReturnType<typeof soundFrom> } | undefined
        return {
          startSound() {
            const city = loopSound('cityRoar')
            city.setVolume(0.035)
            return () => {
              city.stop()
              rush?.sound.stop()
              rush?.spot.disconnect()
            }
          },
          update(seconds, player) {
            listenFrom(player.eye)
            if (player.steps !== steps) {
              steps = player.steps
              footstep('stone', 0.7, steps % 2 === 0 ? 0.15 : -0.15)
            }
            hasArrived ||= player.feet.y > FLOOR - 0.05 && player.feet.z < TOP
            const lap = charge.kind === 'waiting' ? lapFrom(player.feet.y, hasArrived) : 0
            if (lap !== 0) player.shift(new Vector3(0, lap, 0))

            const surfaceAlong = player.surfaceAlong.bind(player)
            const eye = player.eye.position
            const { x, z } = spotOf(charge)
            let storey = charge.kind === 'waiting' ? facedFrom(player.feet.y) : 1
            const toIt = new Vector3(x, storey * STOREY + CHEST, z).sub(eye)
            const way = toIt.clone().normalize()
            const isSeen = way.dot(player.looking) > IN_VIEW && !surfaceAlong(eye, way, toIt.length())
            const was = charge.kind
            if (sinceShot === undefined) charge = advance(charge, { seconds, player: player.feet, isLevel: Math.abs(player.feet.y - storey * STOREY) < 0.5, isSeen, isAlarmed })
            if (charge.kind === 'touching') return 'leaving'
            if (charge.kind !== 'waiting' && storey === 2) {
              // It noticed them from the floor above, and only the second floor has a door that opens.
              player.shift(new Vector3(0, -STOREY, 0))
              storey = 1
            }
            if (charge.kind !== was && charge.kind === 'turning') void playAt('targetTurns', 0.9, new Vector3(x, FLOOR + CHEST, z))
            if (charge.kind !== was && charge.kind === 'rushing') {
              const spot = soundFrom(new Vector3(DOOR.x, FLOOR, HALL.back))
              rush = { spot, sound: loopSound('targetRushes', spot) }
            }
            hall.furnish(storey)
            if (charge.kind === 'waiting') ground = storey * STOREY
            else if (was === 'waiting') ground = FLOOR
            const at = standTarget(player.feet, seconds, surfaceAlong)

            rush?.sound.setVolume(charge.kind === 'rushing' ? Math.min(1, charge.speed / 4) : 0)
            const isFlinging = charge.kind === 'rushing' && at.z > HALL.back - 1.7
            if (isFlinging && !door.isOpen && open < DOOR.ajar + 1) void playAt('doorFlung', 1, new Vector3(DOOR.x, FLOOR + 1, HALL.back))
            if (isFlinging) open += (DOOR.flung - open) * (1 - Math.exp(-16 * seconds))
            door.isOpen = open > DOOR.ajar + 20
            hall.swing(open)

            if (pistol.update(seconds, player).includes('fired')) fire(at, surfaceAlong)
            target.update(seconds, surfaceAlong)
            if (charge.kind !== 'waiting') hall.castNearby()
            stage.renderer.shadowMap.needsUpdate = true
            if (sinceShot === undefined) return 'staying'
            sinceShot += seconds
            return sinceShot >= AFTER_A_SHOT ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
})
