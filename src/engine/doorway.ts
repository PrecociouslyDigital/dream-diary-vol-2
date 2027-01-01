import { EffectAttribute, Effect } from 'postprocessing'
import { Box2, DepthTexture, HalfFloatType, Matrix4, PerspectiveCamera, Uniform, Vector2, Vector3, WebGLRenderTarget, type Color, type Object3D, type Scene, type Texture, type WebGLRenderer } from 'three'
import { METRES_AHEAD } from './depth.ts'
import { openingOnScreen } from './opening.ts'

/** A room from the next scene that can be seen from this one. Only `DoorwayEffect` draws it, so the scene needs a stand-in behind the opening. */
export type Doorway = {
  room: Object3D
  /** The middle of the doorstep, on the face of the wall. The door faces +z. */
  at(): Vector3
  opening: { width: number; height: number }
}

const ROOM = 2
/** Nearer than `CLEAR` metres, the room looks as it will from inside. It fades to the stand-in by `HAZY`. */
const [CLEAR, HAZY] = [4, 11]
const AT_THE_DOOR = 0.3

/** Draws the room on top of this scene's film, wherever nothing stands in front of it. */
export class DoorwayEffect extends Effect {
  readonly #target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1) })
  readonly #scene: Scene
  readonly #eye: PerspectiveCamera
  readonly #doorway: Doorway
  /** Sees only the part of the screen that the opening takes up. */
  readonly #peephole = new PerspectiveCamera()

  constructor(scene: Scene, eye: PerspectiveCamera, doorway: Doorway) {
    super('DoorwayEffect', `${METRES_AHEAD}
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
        float street = metresAhead(depth) / slant;
        float isShown;
        if (eye.z > door.z) {
          // Outside, show the room only through the opening, where nothing is in front of it.
          float reach = (door.z - eye.z) / way.z;
          vec3 hit = eye + way * reach - door;
          isShown = step(reach, street + 0.02) * step(0.0, reach) * step(abs(hit.x), opening.x * 0.5) * step(0.0, hit.y) * step(hit.y, opening.y);
        } else {
          float far = texture2D(roomDepth, uv).r;
          #ifdef USE_REVERSED_DEPTH_BUFFER
            far = 1.0 - far;
          #endif
          float there = metresAhead(far) / slant;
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
    this.#peephole.layers.set(ROOM)
    this.#peephole.matrixAutoUpdate = false
  }

  get clearness(): number {
    const away = this.#eye.position.distanceTo(this.#doorway.at())
    return Math.min(1, Math.max(0, (HAZY - away) / (HAZY - CLEAR)))
  }

  /** Whether any of the room is on screen and near enough to draw. */
  get isInSight(): boolean { return this.clearness > 0 && !this.#openingOnScreen().isEmpty() }

  /** Up close or inside the room, this is the whole screen. */
  #openingOnScreen(): Box2 {
    const { width, height } = this.#target
    const step = this.#doorway.at()
    if (this.#eye.position.z < step.z + AT_THE_DOOR) return new Box2(new Vector2(), new Vector2(width, height))
    const { width: wide, height: tall } = this.#doorway.opening
    const corners = [[-wide / 2, 0], [wide / 2, 0], [wide / 2, tall], [-wide / 2, tall]].map(([x, y]) => new Vector3(x, y, 0).add(step))
    return openingOnScreen(this.#eye, corners, { width, height })
  }

  override update(renderer: WebGLRenderer) {
    this.uniforms.get('clearness')!.value = this.clearness
    this.uniforms.get('unproject')!.value.multiplyMatrices(this.#eye.matrixWorld, this.#eye.projectionMatrixInverse)
    this.uniforms.get('eye')!.value.setFromMatrixPosition(this.#eye.matrixWorld)
    this.#eye.getWorldDirection(this.uniforms.get('ahead')!.value)
    this.uniforms.get('door')!.value = this.#doorway.at()
    const { min, max } = this.#openingOnScreen()
    const { width, height } = this.#target
    this.#target.viewport.set(min.x, height - max.y, max.x - min.x, max.y - min.y)
    const { near, far, fov, aspect, matrixWorld } = this.#eye
    Object.assign(this.#peephole, { near, far, fov, aspect })
    this.#peephole.matrix.copy(matrixWorld)
    this.#peephole.matrixWorldNeedsUpdate = true
    this.#peephole.setViewOffset(width, height, min.x, min.y, max.x - min.x, max.y - min.y)

    const [background, target, alpha] = [this.#scene.background as Color | Texture | null, renderer.getRenderTarget(), renderer.getClearAlpha()]
    this.#scene.background = null
    this.#doorway.room.visible = true
    renderer.setRenderTarget(this.#target)
    renderer.setClearAlpha(0)
    renderer.clear()
    renderer.render(this.#scene, this.#peephole)
    renderer.setClearAlpha(alpha)
    renderer.setRenderTarget(target)
    this.#doorway.room.visible = false
    this.#scene.background = background
  }

  override setSize(width: number, height: number) { this.#target.setSize(width, height) }
}
