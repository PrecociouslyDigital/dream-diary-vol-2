import { EffectAttribute, Effect } from 'postprocessing'
import { HalfFloatType, DepthTexture, Uniform, Vector3, WebGLRenderTarget, type Color, type Object3D, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from 'three'

/** A room from the next scene that can be seen from this one. */
export type Doorway = {
  room: Object3D
  /** Where the door is now. */
  at(): Vector3
}

const ROOM = 2
/** Nearer than `CLEAR` metres, the room looks as it will from inside. Beyond `HAZY`, it is fully under this scene's film. */
const [CLEAR, HAZY] = [4, 11]

/** Draws the room again on top of this scene's film, wherever nothing stands in front of it. */
export class DoorwayEffect extends Effect {
  readonly #target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1) })
  readonly #scene: Scene
  readonly #eye: PerspectiveCamera
  readonly #doorway: Doorway

  constructor(scene: Scene, eye: PerspectiveCamera, doorway: Doorway) {
    super('DoorwayEffect', `
      uniform sampler2D room;
      uniform sampler2D roomDepth;
      uniform float clearness;
      void mainImage(const in vec4 film, const in vec2 uv, const in float depth, out vec4 colour) {
        vec4 seen = texture2D(room, uv);
        float there = -getViewZ(texture2D(roomDepth, uv).r);
        float hidden = step(-getViewZ(depth), there - 0.03 - there * 0.02);
        colour = vec4(mix(film.rgb, seen.rgb + film.rgb * (1.0 - seen.a), clearness * (1.0 - hidden)), film.a);
      }`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform<Texture | number | null>>([['room', new Uniform(null)], ['roomDepth', new Uniform(null)], ['clearness', new Uniform(0)]]),
    })
    this.uniforms.get('room')!.value = this.#target.texture
    this.uniforms.get('roomDepth')!.value = this.#target.depthTexture
    this.#scene = scene
    this.#eye = eye
    this.#doorway = doorway
    doorway.room.traverse(part => part.layers.enable(ROOM))
    // Lights have to be on the layer too, or the room's materials would be built a second time without them.
    scene.traverse(part => { if ('isLight' in part) part.layers.enable(ROOM) })
  }

  get clearness(): number {
    const away = this.#eye.position.distanceTo(this.#doorway.at())
    return Math.min(1, Math.max(0, (HAZY - away) / (HAZY - CLEAR)))
  }

  override update(renderer: WebGLRenderer) {
    this.uniforms.get('clearness')!.value = this.clearness
    const [background, layers, target, alpha] = [this.#scene.background as Color | Texture | null, this.#eye.layers.mask, renderer.getRenderTarget(), renderer.getClearAlpha()]
    this.#scene.background = null
    this.#eye.layers.set(ROOM)
    renderer.setRenderTarget(this.#target)
    renderer.setClearAlpha(0)
    renderer.clear()
    renderer.render(this.#scene, this.#eye)
    renderer.setClearAlpha(alpha)
    renderer.setRenderTarget(target)
    this.#eye.layers.mask = layers
    this.#scene.background = background
  }

  override setSize(width: number, height: number) { this.#target.setSize(width, height) }
}
