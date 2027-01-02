import { Color, HemisphereLight, MathUtils, Mesh, PlaneGeometry, PointLight, Scene, Vector3, type Group, type Object3D } from 'three'
import { material } from '../../engine/assets.ts'
import { dice } from '../../engine/kit.ts'
import { captureReflections } from '../../engine/light.ts'
import { footstep, listenFrom, loopSound, playSound, soundFrom } from '../../engine/sound.ts'
import { hush, say } from '../../engine/subtitles.ts'
import { sceneWith } from '../../engine/scene.ts'
import type { Moment } from '../../engine/dream.ts'
import { STROLL, type PlayerFor } from '../../engine/player.ts'
import { midCheck } from '../../engine/pistol/action.ts'
import { FULL } from '../../engine/pistol/measure.ts'
import { loadPistol, PISTOL_ACTIONS } from '../../engine/pistol/pistol.ts'
import { buildRoom, lampOf, loadLumber, switchLamp, tearDown } from './build.ts'
import { ARRIVED, clear } from './clearing.ts'
import { fallen, FALL, LANDS, turnBetween, yawTo, type Tackle } from './fall.ts'
import { IN_SIGHT, isInside, planMaze, rightOf, solidsOf, type Flank, type Maze } from './plan.ts'

/** Seconds between the first shot and the end of the dream. */
const AFTER_A_SHOT = 0.25
const LAMPLIGHT = new Color(1, 0.93, 0.82)
const BRIGHTNESS = 9.5
/** The dream starts halfway through a press check. This is how long the slide stays back, in seconds. */
const ALREADY_LOOKING = 0.6
/** How many rooms ahead and behind have their lamps on. */
const LIT = 1
/** Seconds a lamp takes to come on. */
const WARMS_UP = 0.35
/** It is silent from `reach` metres away. */
const GENERATOR = { volume: 0.16, reach: 15 }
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

export const rooms = sceneWith(PISTOL_ACTIONS, {
  name: 'killhouse',
  gait: { ...STROLL, lean: { reach: 0.42, tilt: 13 } },
  shot: { feet: [0, 0, -1], yaw: 0, pitch: -2, fov: 64 },
  picturedAt: 0.3,
  closeUps: {
    ready: { shot: { feet: [0, 0, -1], yaw: 0, pitch: -2, fov: 64 }, picturedAt: 1.5 },
    magazine: { shot: { feet: [0, 0, -1], yaw: 0, pitch: -2, fov: 64 }, picturedAt: 2, taps: { 0.9: 'magazine' } },
    both: { shot: { feet: [0, 0, -1], yaw: 0, pitch: -2, fov: 64 }, picturedAt: 2.2, taps: { 0.9: 'magazine', 1.75: 'press check' } },
  },
  async load(stage) {
    const scene = new Scene()
    scene.background = new Color('black')
    const [lumber, floor, pistol] = await Promise.all([loadLumber(), layFloor(), loadPistol()])
    scene.add(floor, new HemisphereLight('#fff0d8', '#a8977c', 0.3), pistol.group)

    // Lamps with shadows are slow to draw, so only the player's room and the ones next to it are lit.
    const lamps = Array.from({ length: LIT * 2 + 1 }, () => {
      const lamp = new PointLight(LAMPLIGHT, BRIGHTNESS, 0, 2)
      lamp.castShadow = true
      lamp.shadow.mapSize.setScalar(1024)
      Object.assign(lamp.shadow.camera, { near: 0.25, far: 16 })
      // A bigger bias lets light through walls that are far from the lamp.
      lamp.shadow.bias = -0.00004
      lamp.shadow.normalBias = 0.015
      lamp.shadow.radius = 2
      lamp.shadow.autoUpdate = false
      return { light: lamp, room: undefined as number | undefined, warmth: 0 }
    })
    scene.add(...lamps.map(({ light }) => light))
    const casters: Object3D[] = []
    pistol.group.traverse(part => { if (part.castShadow) casters.push(part) })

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
      }
      for (const [i, group] of built) {
        const isLit = Math.abs(i - here) <= LIT
        switchLamp(lumber, group, isLit)
        const lamp = lamps[i % lamps.length]!
        if (!isLit || lamp.room === i) continue
        Object.assign(lamp, { room: i, warmth: 0 })
        lamp.light.position.copy(lampOf(maze.rooms[i]!))
      }
      // Every lamp draws its shadows without the pistol. The next frame adds it back for the lamp in this room.
      for (const part of casters) part.castShadow = false
      for (const { light } of lamps) light.shadow.needsUpdate = true
    }
    const glow = (seconds: number) => {
      for (const lamp of lamps) {
        lamp.warmth = Math.min(1, lamp.warmth + seconds / WARMS_UP)
        lamp.light.intensity = lamp.room === undefined ? 0 : BRIGHTNESS * lamp.warmth ** 2
      }
    }
    const startOver = () => {
      for (const group of built.values()) { scene.remove(group); tearDown(group) }
      built.clear()
      for (const lamp of lamps) lamp.room = undefined
      maze = planMaze(roll())
      solids = solidsOf(maze)
      showRooms(0)
      for (const lamp of lamps) lamp.warmth = 1
      glow(0)
    }
    startOver()
    // Out of the picture. Hiding it would hide its lights too, and every shader would compile twice.
    pistol.group.position.y = -100
    await captureReflections(stage, scene, [0, 1.5, -2.4], 0.75)
    pistol.group.position.y = 0

    const tackled = (player: PlayerFor, door: Maze['doors'][number], from: Flank): Tackle => {
      const { eye, pose } = player
      const right = rightOf(door.way)
      const push = new Vector3(right.x, 0, right.z).multiplyScalar(from === 'left' ? 1 : -1)
      const at = eye.position.clone()
      const halfView = Math.atan(Math.tan(MathUtils.degToRad(eye.fov / 2)) * Math.hypot(1, eye.aspect))
      return { eye: at, yaw: MathUtils.degToRad(pose.yaw), pitch: MathUtils.degToRad(pose.pitch), roll: eye.rotation.z, push, halfView, space: player.clearance(at, at.clone().addScaledVector(push, 3), 0.15) }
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
        let hasSpoken = false
        let generator: ReturnType<typeof loopSound> | undefined
        const end = (seconds: number, player: PlayerFor): Moment => {
          if (!ending) return 'staying'
          const hasLanded = ending.for >= LANDS
          ending.for += seconds
          if (ending.kind === 'shot') return ending.for >= AFTER_A_SHOT ? 'leaving' : 'staying'
          if (!hasLanded && ending.for >= LANDS) void playSound('bodyFalls', 1)
          // They watch the pistol skid away.
          const { tackle } = ending
          const toPistol = yawTo(player.eye.position, pistol.at)
          tackle.watching = tackle.watching === undefined ? toPistol : tackle.watching + turnBetween(tackle.watching, toPistol) * (1 - Math.exp(-9 * seconds))
          const { eye, turn } = fallen(tackle, ending.for)
          player.sweep(eye, turn)
          return ending.for >= FALL ? 'leaving' : 'staying'
        }
        return {
          startSound() {
            const air = loopSound('ventilation')
            air.setVolume(0.09)
            const { x, z } = maze.generator
            const spot = soundFrom(new Vector3(x, 0.4, z))
            generator = loopSound('generator', spot)
            return () => {
              air.stop()
              generator?.stop()
              spot.disconnect()
            }
          },
          update(seconds, player) {
            listenFrom(player.eye)
            const away = Math.hypot(player.feet.x - maze.generator.x, player.feet.z - maze.generator.z)
            generator?.setVolume(GENERATOR.volume * Math.max(0, 1 - away / GENERATOR.reach) ** 2)
            if (ending?.kind !== 'tackled' && player.steps !== steps) {
              steps = player.steps
              footstep('stone', 0.7, steps % 2 === 0 ? 0.15 : -0.15)
            }
            const outcome = ending ? undefined : clear(clearing, maze, { at: player.eye.position, looking: player.looking }, player.feet, Math.random())
            if (outcome?.kind === 'over') return 'leaving'
            if (outcome?.kind === 'clearing') clearing = outcome.clearing
            if (outcome?.kind === 'tackled') {
              const tackle = tackled(player, maze.doors[clearing.room]!, outcome.from)
              ending = { kind: 'tackled', for: 0, tackle }
              pistol.drop(tackle.push, player)
              hush()
            }
            const moment = end(seconds, player)

            const nearby = maze.rooms.findIndex(room => isInside(room, player.feet))
            glow(seconds)
            if (nearby >= 0 && nearby !== here) showRooms(here = nearby)
            else {
              for (const part of casters) part.castShadow = true
              lamps[here % lamps.length]!.light.shadow.needsUpdate = true
            }
            const events = pistol.update(seconds, player)
            if (events.includes('fired') && !ending) {
              ending = { kind: 'shot', for: 0 }
              hush()
            }
            if (events.includes('slide forward') && !hasSpoken) {
              hasSpoken = true
              say('I need to clear these rooms')
            }

            stage.renderer.shadowMap.needsUpdate = true
            return moment
          },
        }
      },
    }
  },
})
