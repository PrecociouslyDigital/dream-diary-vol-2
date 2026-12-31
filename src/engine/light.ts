import { CubeCamera, DirectionalLight, HalfFloatType, PMREMGenerator, WebGLCubeRenderTarget, type LightShadow, type Object3D, type Scene } from 'three'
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

const PROBES_AT_ONCE = 12
const rest = () => new Promise(resolve => setTimeout(resolve))

/** Lets everything that glows in the scene light everything else. It works in small bites, so another scene can play meanwhile. */
export const bakeLight = async ({ renderer }: Stage, scene: Scene, { details, standIns, ...room }: Room) => {
  const grid = new LightProbeGridWebGL(...room.size, ...room.probes)
  grid.position.set(...room.centre)
  scene.add(grid)
  // Nothing moves during the bake, so each light only needs to draw its shadows once.
  const shadows: LightShadow[] = []
  scene.traverse(part => { if (part instanceof DirectionalLight && part.castShadow) shadows.push(part.shadow) })
  for (const shadow of shadows) { shadow.autoUpdate = false; shadow.needsUpdate = true }
  const total = room.probes[0] * room.probes[1] * room.probes[2]
  for (let pass = 0; pass <= room.bounces; pass++) for (let start = 0; start < total; start += PROBES_AT_ONCE) {
    const shown = details.filter(d => d.visible)
    for (const detail of shown) detail.visible = false
    if (standIns) scene.add(standIns)
    grid.bake(renderer, scene, { pass, start, count: Math.min(PROBES_AT_ONCE, total - start), cubemapSize: 8, near: 0.03, far: 60 })
    for (const detail of shown) detail.visible = true
    if (standIns) scene.remove(standIns)
    await rest()
  }
  for (const shadow of shadows) shadow.autoUpdate = true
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
