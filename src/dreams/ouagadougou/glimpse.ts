import { Color, HalfFloatType, Mesh, PerspectiveCamera, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type BufferGeometry, type Camera, type Object3D, type Scene, type Texture } from 'three'
import { openingOnScreen } from '../../engine/opening.ts'
import { DRAWN_ONCE, type Balance } from '../../engine/stage.ts'
import { canSeeDown, frame, type Stairwell } from './stairwell.ts'

/** `unseen` are heavy things that can't be seen from the stairs. */
type Room = { scene: Scene; stairwell: Stairwell; film: { exposure: number; balance: Balance }; unseen: readonly Object3D[] }
/** A room at the bottom of some stairs, seen through the arch from the scene above. `eye` is the player's camera, moved into the room's own scene. */
export type Glimpse = { eye: PerspectiveCamera; room?: Room }
const unseen = (): Glimpse => {
  const eye = new PerspectiveCamera()
  eye.layers.enable(DRAWN_ONCE)
  return { eye }
}
/** The rooms fill in their own `room` when they load. */
export const glimpses = { station: unseen(), mall: unseen() }

/** Shows the room on a flat piece that closes off the stairs. The piece's corners are measured from `stairwell`. The room is drawn live whenever `main` can see it, so it has real depth. The piece glows with `glow` until the room has loaded. `undo` cancels what the scene multiplies its colours by. */
export const showGlimpse = (shape: BufferGeometry, glimpse: Glimpse, { main, stairwell, glow, undo }: { main: Camera; stairwell: Stairwell; glow: Color; undo: Color }): Mesh => {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType })
  const uniforms = { picture: { value: target.texture as Texture }, tint: { value: new Color() }, glow: { value: glow.clone().multiply(undo) }, isDrawn: { value: false } }
  const window = new Mesh(shape, new ShaderMaterial({
    uniforms,
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: 'uniform sampler2D picture;\nuniform vec3 tint, glow;\nuniform bool isDrawn;\nvoid main() { gl_FragColor = vec4( isDrawn ? texelFetch( picture, ivec2( gl_FragCoord.xy ), 0 ).rgb * tint : glow, 1.0 ); }',
  }))
  shape.computeBoundingBox()
  const { min, max } = shape.boundingBox!
  const corners = [[min.x, min.y], [max.x, min.y], [max.x, max.y], [min.x, max.y]].map(([x, y]) => new Vector3(x, y, min.z).applyMatrix4(frame(stairwell)))
  const size = new Vector2()
  window.onBeforeRender = (renderer, _, camera) => {
    const { eye, room } = glimpse
    if (!room || camera !== main || !(camera instanceof PerspectiveCamera) || !canSeeDown(stairwell, camera.position)) return
    const { width, height } = renderer.getDrawingBufferSize(size)
    target.setSize(width, height)
    const seen = openingOnScreen(camera, corners, { width, height })
    if (seen.isEmpty()) return
    target.scissorTest = true
    target.scissor.set(seen.min.x, height - seen.max.y, seen.max.x - seen.min.x, seen.max.y - seen.min.y)
    Object.assign(eye, { fov: camera.fov, aspect: camera.aspect, near: 0.1, far: 6000 })
    eye.updateProjectionMatrix()
    frame(room.stairwell).multiply(frame(stairwell).invert()).multiply(camera.matrixWorld).decompose(eye.position, eye.quaternion, eye.scale)
    const [onto, { autoClear }, { needsUpdate }] = [renderer.getRenderTarget(), renderer, renderer.shadowMap]
    renderer.autoClear = true
    renderer.shadowMap.needsUpdate = false
    renderer.setRenderTarget(target)
    const hidden = room.unseen.filter(part => part.visible)
    for (const part of hidden) part.visible = false
    renderer.render(room.scene, eye)
    for (const part of hidden) part.visible = true
    renderer.setRenderTarget(onto)
    renderer.autoClear = autoClear
    renderer.shadowMap.needsUpdate = needsUpdate
    uniforms.tint.value.setRGB(...room.film.balance).multiplyScalar(room.film.exposure).multiply(undo)
    uniforms.isDrawn.value = true
  }
  return window
}
