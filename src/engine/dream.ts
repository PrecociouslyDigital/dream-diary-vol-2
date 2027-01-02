import type { Scene } from 'three'
import type { SoundId } from '../../assets.manifest.ts'
import type { Doorway } from './doorway.ts'
import type { Air } from './air.ts'
import type { Action } from './actions.ts'
import type { Beams } from './sunbeams.ts'
import type { Look, Repeats, Sight, Stage } from './stage.ts'
import type { Gait, PlayerFor } from './player.ts'
import type { Gate, Loose, Mound, Solid } from './physics.ts'

export type Metres = readonly [x: number, y: number, z: number]

/** Where a scene starts you and which way you look. Angles are in degrees. */
export type Shot = { feet: Metres; yaw: number; pitch: number; fov: number }

/** Leaving goes on to the next scene, and returning goes back to the one before. */
export type Moment = 'staying' | 'leaving' | 'returning'
/** Which scene the player comes from: one earlier in the dream, or a later one they turned back from. */
export type From = 'before' | 'after'

/** Something the dreamer looks down at, which can still be there when the dream changes. `glance` runs from 0 when they look ahead to 1 when they look right at it. */
export type Carried = { scene: Scene; update(seconds: number, glance: number): void }

/** `A` is everything the player can do in it besides walking. */
export type World<A extends Action = never> = {
  scene: Scene
  solids: readonly (Solid | Mound)[]
  gates?: readonly Gate[]
  loose?: readonly Loose[]
  look: Look
  /** Draws the scene again at even turns around an upright line. Anything on the `DRAWN_ONCE` layer is drawn only once. */
  repeats?: Repeats
  doorway?: Doorway
  beams?: Beams
  air?: Air
  sight?: Sight
  /** Drawn over everything else, from a camera that never moves. */
  held?: Scene
  carried?: Carried
  /** Resets the scene each time the player enters. Scenes that share objects take them back here. */
  begin(from: From): Visit<A>
}

/** One time through a scene. */
export type Visit<A extends Action = never> = {
  readonly update: (seconds: number, player: PlayerFor<A>) => Moment
  /** Starts the sounds that play for as long as the player is here, and returns a way to stop them. */
  startSound?(): () => void
  /** Where the player comes out in the next scene, if they should walk into it without a cut. */
  handOver?(player: PlayerFor): Shot
  /** The same, for the scene before. Every scene that lets the player return needs it. */
  handBack?(player: PlayerFor): Shot
}

/** `taps` are things the player does on the way to the picture, with the second they do each one at. */
export type CloseUp<A extends Action = Action> = { shot: Shot; picturedAt: number; taps?: Readonly<Record<number, A>> }

/** A scene whose player can do more than walk is made by `sceneWith`, which fills in `actions`. */
export type DreamScene<A extends Action = never> = {
  name: string
  actions?: readonly A[]
  /** How the player moves. They stroll if this is left out. */
  gait?: Gait
  shot: Shot
  /** Extra pictures, taken with `npm run shoot -- <scene>-<name>`. */
  closeUps?: Readonly<Record<string, CloseUp<A>>>
  /** How many seconds into the scene `npm run shoot` takes its picture. */
  picturedAt: number
  load(stage: Stage): Promise<World<A>>
}

export type AnyScene = DreamScene<Action>

/** Scenes play in order. Leaving the last one starts the next dream. */
export type Dream = {
  name: string
  scenes: readonly [AnyScene, ...AnyScene[]]
  sounds: readonly SoundId[]
  /** Set this when an earlier scene borrows objects from a later one. The scenes then load together, last to first. */
  isShared?: true
}
