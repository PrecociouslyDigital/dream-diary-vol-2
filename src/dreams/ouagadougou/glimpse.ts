import { Color, HalfFloatType, Matrix4, PerspectiveCamera, Scene, ShaderMaterial, WebGLRenderTarget, type Texture } from 'three'
import { DRAWN_ONCE, type Balance, type Stage } from '../../engine/stage.ts'
import { frame, LOWER, STAIRS, type Stairwell } from './stairwell.ts'

/** What someone coming down a flight of stairs sees through the arch at the bottom. The room there is in another scene, so this is a picture of it. */
export type Glimpse = { picture: { value: Texture | null }; toPicture: { value: Matrix4 }; film: { value: Color }; isTaken: { value: boolean } }
const unseen = (): Glimpse => ({ picture: { value: null }, toPicture: { value: new Matrix4() }, film: { value: new Color() }, isTaken: { value: false } })
/** One for each room that stairs lead down to. */
export const glimpses = { station: unseen(), mall: unseen() } as const

/** Takes the picture from where the scenes change, so that the change can't be seen. `film` is what the room's scene multiplies its colours by. Call it before `polish`. */
export const takeGlimpse = async (stage: Stage, scene: Scene, glimpse: Glimpse, stairwell: Stairwell, film: { exposure: number; balance: Balance }) => {
  await stage.send({ scene })
  const { renderer } = stage
  const target = new WebGLRenderTarget(1024, 1024, { type: HalfFloatType, samples: 4 })
  const eye = new PerspectiveCamera(74, 1, 0.1, 6000)
  const place = frame(stairwell)
  eye.position.set(LOWER, 1.62 - STAIRS.rise / 2, STAIRS.run / 2).applyMatrix4(place)
  eye.lookAt(eye.position.clone().set(LOWER, 1.3 - STAIRS.rise, STAIRS.run).applyMatrix4(place))
  eye.layers.enable(DRAWN_ONCE)
  eye.updateMatrixWorld()
  const { autoClear } = renderer
  renderer.autoClear = true
  renderer.setRenderTarget(target)
  renderer.render(scene, eye)
  renderer.setRenderTarget(null)
  renderer.autoClear = autoClear
  glimpse.picture.value = target.texture
  glimpse.toPicture.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse).multiply(place)
  glimpse.film.value.setRGB(...film.balance).multiplyScalar(film.exposure)
  glimpse.isTaken.value = true
}

/** Shows a glimpse on flat geometry, whose corners are measured from the stairwell. It glows with `glow` until the picture has been taken. `undo` cancels what the scene multiplies its colours by. */
export const glimpseMaterial = ({ picture, toPicture, film, isTaken }: Glimpse, glow: Color, undo: Color): ShaderMaterial => new ShaderMaterial({
  uniforms: { picture, toPicture, film, isTaken, glow: { value: glow }, undo: { value: undo } },
  vertexShader: 'uniform mat4 toPicture;\nvarying vec4 onPicture;\nvoid main() {\n\tonPicture = toPicture * vec4( position, 1.0 );\n\tgl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );\n}',
  fragmentShader: 'uniform sampler2D picture;\nuniform vec3 film, glow, undo;\nuniform bool isTaken;\nvarying vec4 onPicture;\nvoid main() {\n\tvec3 seen = isTaken ? texture2D( picture, onPicture.xy / onPicture.w * 0.5 + 0.5 ).rgb * film : glow;\n\tgl_FragColor = vec4( seen * undo, 1.0 );\n}',
})
