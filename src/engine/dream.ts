import type { Scene } from 'three'
import type { Look, Stage } from './stage.ts'
import type { Player } from './player.ts'
import type { Solid } from './physics.ts'

export type Metres = readonly [x: number, y: number, z: number]

/** Where a scene starts you and which way you look. Angles are in degrees. */
export type Shot = { feet: Metres; yaw: number; pitch: number; fov: number }

export type Moment = 'staying' | 'leaving'

export type World = {
  scene: Scene
  solids: readonly Solid[]
  look: Look
  update(seconds: number, player: Player): Moment
}

export type DreamScene = {
  name: string
  shot: Shot
  /** How many seconds into the scene `npm run shoot` takes its picture. */
  picturedAt: number
  load(stage: Stage): Promise<World>
}

/** Scenes play in order. Leaving the last one wakes you up. */
export type Dream = { name: string; scenes: readonly [DreamScene, ...DreamScene[]] }
