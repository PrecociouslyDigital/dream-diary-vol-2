import type { Object3D, Scene } from 'three'
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js'
import type { Metres } from './dream.ts'
import type { Stage } from './stage.ts'

type Room = { centre: Metres; size: Metres; probes: Metres; bounces: number }

/**
 * Lets everything that glows in the scene light everything else, once, at load time.
 *
 * The bake draws the scene thousands of times. Pass small or intricate props as `details` to leave them out of it.
 */
export const bakeLight = (stage: Stage, scene: Scene, room: Room, details: readonly Object3D[]) => {
  const grid = new LightProbeGridWebGL(...room.size, ...room.probes)
  grid.position.set(...room.centre)
  scene.add(grid)
  for (const detail of details) detail.visible = false
  grid.bake(stage.renderer, scene, { bounces: room.bounces, cubemapSize: 8, near: 0.03, far: 60 })
  for (const detail of details) detail.visible = true
}
