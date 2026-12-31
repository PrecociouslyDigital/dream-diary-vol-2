import { CubeCamera, HalfFloatType, PMREMGenerator, WebGLCubeRenderTarget, type Object3D, type Scene } from 'three'
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js'
import type { Metres } from './dream.ts'
import type { Stage } from './stage.ts'

type Room = {
  centre: Metres; size: Metres; probes: Metres; bounces: number
  /** Small or intricate props, which the bake leaves out. It draws the scene thousands of times. */
  details: readonly Object3D[]
  /** Simple shapes that only the bake sees, in place of the details that block light. */
  standIns?: Object3D
}

/** Lets everything that glows in the scene light everything else, once, at load time. */
export const bakeLight = (stage: Stage, scene: Scene, { details, standIns, ...room }: Room) => {
  const grid = new LightProbeGridWebGL(...room.size, ...room.probes)
  grid.position.set(...room.centre)
  scene.add(grid)
  for (const detail of details) detail.visible = false
  if (standIns) scene.add(standIns)
  grid.bake(stage.renderer, scene, { bounces: room.bounces, cubemapSize: 8, near: 0.03, far: 60 })
  for (const detail of details) detail.visible = true
  if (standIns) scene.remove(standIns)
}

/** Lets shiny things reflect the scene, as seen from one spot. */
export const captureReflections = ({ renderer }: Stage, scene: Scene, from: Metres, strength: number) => {
  const target = new WebGLCubeRenderTarget(256, { type: HalfFloatType })
  const eye = new CubeCamera(0.05, 100, target)
  eye.position.set(...from)
  eye.update(renderer, scene)
  const blur = new PMREMGenerator(renderer)
  scene.environment = blur.fromCubemap(target.texture).texture
  scene.environmentIntensity = strength
  blur.dispose()
  target.dispose()
}
