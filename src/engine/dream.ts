import type { Scene } from 'three'
import type { SoundId } from '../../assets.manifest.ts'
import type { Doorway } from './doorway.ts'
import type { Look, Repeats, Stage } from './stage.ts'
import type { Gait, Player } from './player.ts'
import type { Gate, Loose, Solid } from './physics.ts'

export type Metres = readonly [x: number, y: number, z: number]

/** Where a scene starts you and which way you look. Angles are in degrees. */
export type Shot = { feet: Metres; yaw: number; pitch: number; fov: number }

export type Moment = 'staying' | 'leaving'

export type World = {
  scene: Scene
  solids: readonly Solid[]
  gates?: readonly Gate[]
  loose?: readonly Loose[]
  gait?: Gait
  look: Look
  /** Draws the scene again at even turns around an upright line. Anything on the `DRAWN_ONCE` layer is drawn only once. */
  repeats?: Repeats
  doorway?: Doorway
  /** Drawn over everything else, from a camera that never moves. */
  held?: Scene
  /** Resets the scene each time the player enters. Scenes that share objects take them back here. */
  begin(): Visit
}

/** One time through a scene. */
export type Visit = {
  update(seconds: number, player: Player): Moment
  /** Starts the sounds that play for as long as the player is here, and returns a way to stop them. */
  startSound?(): () => void
  /** Where the player comes out in the next scene, if they should walk into it without a cut. */
  handOver?(player: Player): Shot
}

export type DreamScene = {
  name: string
  shot: Shot
  /** Extra pictures, taken with `npm run shoot -- <scene>-<name>`. */
  closeUps?: Readonly<Record<string, { shot: Shot; picturedAt: number }>>
  /** How many seconds into the scene `npm run shoot` takes its picture. */
  picturedAt: number
  load(stage: Stage): Promise<World>
}

/** Scenes play in order. Leaving the last one starts the next dream. */
export type Dream = { name: string; scenes: readonly [DreamScene, ...DreamScene[]]; sounds: readonly SoundId[] }
