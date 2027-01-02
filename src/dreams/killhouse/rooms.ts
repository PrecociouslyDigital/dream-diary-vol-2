import { Color, HemisphereLight, MathUtils, Mesh, PlaneGeometry, PointLight, Scene, Vector3, type Group } from 'three'
import { material } from '../../engine/assets.ts'
import { dice } from '../../engine/kit.ts'
import { captureReflections } from '../../engine/light.ts'
import { footstep, loopSound, playSound } from '../../engine/sound.ts'
import type { DreamScene, Moment } from '../../engine/dream.ts'
import type { Player } from '../../engine/player.ts'
import { midCheck } from '../../engine/pistol/action.ts'
import { FULL } from '../../engine/pistol/measure.ts'
import { loadPistol } from '../../engine/pistol/pistol.ts'
import { buildRoom, lampOf, loadLumber, tearDown } from './build.ts'
import { ARRIVED, clear } from './clearing.ts'
import { fallen, FALL, type Tackle } from './fall.ts'
import { IN_SIGHT, isInside, planMaze, rightOf, solidsOf, type Flank, type Maze } from './plan.ts'

/** Seconds between the first shot and the end of the dream. */
const AFTER_A_SHOT = 0.25
const LAMPLIGHT = new Color(1, 0.93, 0.82)
const BRIGHTNESS = 9.5
/** The dream starts halfway through a press check. This is how long the slide stays back, in seconds. */
const ALREADY_LOOKING = 0.6
const FLOOR = 400
/** The seed of the maze in pictures. */
const PICTURED = 11

/** Every visit has new turns, except in pictures. */
const roll = () => dice(new URLSearchParams(location.search).has('picture') ? PICTURED : Math.floor(Math.random() * 2 ** 31))

const layFloor = async () => {
  const slab = await material('pouredConcrete', { color: '#a9a59d' })
  const shape = new PlaneGeometry(FLOOR, FLOOR)
  const uv = shape.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * FLOOR, uv.getY(i) * FLOOR)
  const floor = new Mesh(shape, slab)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  return floor
}

/** How the dream is ending, and for how long it has been. */
type Ending = { kind: 'shot'; for: number } | { kind: 'tackled'; for: number; tackle: Tackle }

export const rooms: DreamScene = {
  name: 'killhouse',
  shot: { feet: [0, 0, -1], yaw: 0, pitch: -2, fov: 64 },
  picturedAt: 0.3,
  closeUps: {
    ready: { shot: { feet: [0, 0, -1], yaw: 0, pitch: -2, fov: 64 }, picturedAt: 1.5 },
    magazine: { shot: { feet: [0, 0, -1], yaw: 0, pitch: -2, fov: 64 }, picturedAt: 2, taps: { 0.9: 'KeyR' } },
    both: { shot: { feet: [0, 0, -1], yaw: 0, pitch: -2, fov: 64 }, picturedAt: 2.2, taps: { 0.9: 'KeyR', 1.75: 'Alt+KeyR' } },
  },
  async load(stage) {
    const scene = new Scene()
    scene.background = new Color('black')
    const [lumber, floor, pistol] = await Promise.all([loadLumber(), layFloor(), loadPistol()])
    scene.add(floor, new HemisphereLight('#fff0d8', '#a8977c', 0.3), pistol.group)

    // Each lamp lights every fifth room. Nobody can see further than two rooms each way, so the others are never missed.
    const lamps = Array.from({ length: IN_SIGHT * 2 + 1 }, () => {
      const lamp = new PointLight(LAMPLIGHT, BRIGHTNESS, 0, 2)
      lamp.castShadow = true
      lamp.shadow.mapSize.setScalar(1024)
      Object.assign(lamp.shadow.camera, { near: 0.25, far: 16 })
      // A bigger bias lets light through walls that are far from the lamp.
      lamp.shadow.bias = -0.00004
      lamp.shadow.normalBias = 0.015
      lamp.shadow.radius = 2
      lamp.shadow.autoUpdate = false
      return lamp
    })
    scene.add(...lamps)

    let maze: Maze = planMaze(roll())
    let solids = solidsOf(maze)
    const built = new Map<number, Group>()
    const showRooms = (here: number) => {
      const wanted = Array.from({ length: IN_SIGHT * 2 + 1 }, (_, i) => here - IN_SIGHT + i).filter(i => i >= 0 && i < maze.doors.length)
      for (const [i, group] of built) if (!wanted.includes(i)) {
        scene.remove(group)
        tearDown(group)
        built.delete(i)
      }
      for (const i of wanted) {
        if (built.has(i)) continue
        const group = buildRoom(lumber, maze.rooms[i]!, [maze.doors[i - 1], maze.doors[i]!])
        built.set(i, group)
        scene.add(group)
        const lamp = lamps[i % lamps.length]!
        lamp.position.copy(lampOf(maze.rooms[i]!))
        lamp.intensity = BRIGHTNESS
      }
      for (const lamp of lamps) lamp.shadow.needsUpdate = true
    }
    const startOver = () => {
      for (const group of built.values()) { scene.remove(group); tearDown(group) }
      built.clear()
      for (const lamp of lamps) lamp.intensity = 0
      maze = planMaze(roll())
      solids = solidsOf(maze)
      showRooms(0)
    }
    startOver()
    // Out of the picture. Hiding it would hide its lights too, and every shader would compile twice.
    pistol.group.position.y = -100
    await captureReflections(stage, scene, [0, 1.5, -2.4], 0.75)
    pistol.group.position.y = 0

    const tackled = (player: Player, door: Maze['doors'][number], from: Flank): Tackle => {
      const { eye, pose } = player
      const right = rightOf(door.way)
      const push = new Vector3(right.x, 0, right.z).multiplyScalar(from === 'left' ? 1 : -1)
      const at = eye.position.clone()
      const halfView = Math.atan(Math.tan(MathUtils.degToRad(eye.fov / 2)) * Math.hypot(1, eye.aspect))
      return { eye: at, yaw: MathUtils.degToRad(pose.yaw), pitch: MathUtils.degToRad(pose.pitch), push, halfView, space: player.clearance(at, at.clone().addScaledVector(push, 3), 0.15) }
    }

    return {
      scene,
      get solids() { return solids },
      look: { film: 'video', exposure: 1.15, bloom: 0.3, grain: 0.07, vignette: 0.45, saturation: -0.04, contrast: 0.12, fringe: 0.0006 },
      begin() {
        startOver()
        pistol.reset(midCheck(FULL, ALREADY_LOOKING))
        let clearing = ARRIVED
        let here = 0
        let ending: Ending | undefined
        let steps = 0
        const end = (seconds: number, player: Player): Moment => {
          if (!ending) return 'staying'
          ending.for += seconds
          if (ending.kind === 'shot') return ending.for >= AFTER_A_SHOT ? 'leaving' : 'staying'
          const { eye, turn } = fallen(ending.tackle, ending.for)
          player.sweep(eye, turn)
          return ending.for >= FALL ? 'leaving' : 'staying'
        }
        return {
          startSound() {
            const air = loopSound('ventilation')
            air.setVolume(0.09)
            return () => air.stop()
          },
          update(seconds, player) {
            if (ending?.kind !== 'tackled' && player.steps !== steps) {
              steps = player.steps
              footstep('stone', 0.7, steps % 2 === 0 ? 0.15 : -0.15)
            }
            const outcome = ending ? undefined : clear(clearing, maze, { at: player.eye.position, looking: player.looking }, player.feet)
            if (outcome?.kind === 'over') return 'leaving'
            if (outcome?.kind === 'clearing') clearing = outcome.clearing
            if (outcome?.kind === 'tackled') {
              const tackle = tackled(player, maze.doors[clearing.room]!, outcome.from)
              ending = { kind: 'tackled', for: 0, tackle }
              pistol.drop(tackle.push)
              void playSound('bodyFalls', 0.9)
            }
            const moment = end(seconds, player)

            const nearby = maze.rooms.findIndex(room => isInside(room, player.feet))
            if (nearby >= 0 && nearby !== here) showRooms(here = nearby)
            if (pistol.update(seconds, player).includes('fired')) ending ??= { kind: 'shot', for: 0 }

            // The pistol casts a moving shadow, which can reach through a doorway.
            for (const i of [here - 1, here, here + 1]) if (i >= 0) lamps[i % lamps.length]!.shadow.needsUpdate = true
            stage.renderer.shadowMap.needsUpdate = true
            return moment
          },
        }
      },
    }
  },
}
