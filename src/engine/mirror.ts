import { Plane, Vector4, type Camera, type PerspectiveCamera, type Scene, type Texture, type Color, type WebGLRenderer } from 'three'

/**
 * Wrap a mirror's drawing in this. It puts `sky` behind the picture, and leaves out what is behind `surface`.
 * The scene has no background of its own, because the stage draws the sky in a separate pass.
 */
export const drawMirrored = (scene: Scene, { sky, surface }: { sky: Texture | Color; surface: Plane }, draw: () => void) => {
  const { background, onBeforeRender } = scene
  scene.background = sky
  scene.onBeforeRender = (renderer, _, eye) => cutAt(surface, eye, renderer)
  draw()
  Object.assign(scene, { background, onBeforeRender })
}

const [here, cut, corner] = [new Plane(), new Vector4(), new Vector4()]
/** three.js cuts a mirror's view off at its surface, but it expects an ordinary depth buffer. This does the same for a reversed one. */
const cutAt = (surface: Plane, eye: Camera, { capabilities }: WebGLRenderer) => {
  if (!capabilities.reversedDepthBuffer) return
  here.copy(surface).applyMatrix4(eye.matrixWorldInverse)
  cut.set(here.normal.x, here.normal.y, here.normal.z, here.constant)
  const { elements } = eye.projectionMatrix
  corner.set((Math.sign(cut.x * elements[0]!) + elements[8]!) / elements[0]!, (Math.sign(cut.y * elements[5]!) + elements[9]!) / elements[5]!, -1, 1 / (eye as PerspectiveCamera).far)
  cut.divideScalar(-cut.dot(corner))
  elements[2] = cut.x
  elements[6] = cut.y
  elements[10] = cut.z - 1
  elements[14] = cut.w
  eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
}
