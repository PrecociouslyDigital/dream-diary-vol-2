import { EffectAttribute, Effect } from 'postprocessing'
import { DepthTexture, HalfFloatType, Matrix4, Uniform, Vector2, Vector3, WebGLRenderTarget, type Color, type Object3D, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from 'three'

/** A room from the next scene that can be seen from this one. */
export type Doorway = {
  room: Object3D
  /** The middle of the doorstep, on the face of the wall. The door faces +z. */
  at(): Vector3
  opening: { width: number; height: number }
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
      uniform mat4 unproject;
      uniform vec3 eye;
      uniform vec3 ahead;
      uniform vec3 door;
      uniform vec2 opening;
      void mainImage(const in vec4 film, const in vec2 uv, const in float depth, out vec4 colour) {
        vec4 seen = texture2D(room, uv);
        vec4 far = unproject * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
        vec3 way = normalize(far.xyz / far.w - eye);
        float slant = dot(way, ahead);
        float street = -getViewZ(depth) / slant;
        float isShown;
        if (eye.z > door.z) {
          // Outside, show the room only through the opening, where nothing is in front of it.
          float reach = (door.z - eye.z) / way.z;
          vec3 hit = eye + way * reach - door;
          isShown = step(reach, street + 0.02) * step(0.0, reach) * step(abs(hit.x), opening.x * 0.5) * step(0.0, hit.y) * step(hit.y, opening.y);
        } else {
          float there = -getViewZ(texture2D(roomDepth, uv).r) / slant;
          isShown = step(there, street + 0.03 + there * 0.02);
        }
        colour = vec4(mix(film.rgb, seen.rgb + film.rgb * (1.0 - seen.a), clearness * isShown), film.a);
      }`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([['room', new Uniform(null)], ['roomDepth', new Uniform(null)], ['clearness', new Uniform(0)],
        ['unproject', new Uniform(new Matrix4())], ['eye', new Uniform(new Vector3())], ['ahead', new Uniform(new Vector3())], ['door', new Uniform(new Vector3())],
        ['opening', new Uniform(new Vector2(doorway.opening.width, doorway.opening.height))],
      ]),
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
    this.uniforms.get('unproject')!.value.multiplyMatrices(this.#eye.matrixWorld, this.#eye.projectionMatrixInverse)
    this.uniforms.get('eye')!.value.setFromMatrixPosition(this.#eye.matrixWorld)
    this.#eye.getWorldDirection(this.uniforms.get('ahead')!.value)
    this.uniforms.get('door')!.value = this.#doorway.at()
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
