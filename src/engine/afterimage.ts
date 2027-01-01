import { DepthTexture, FramebufferTexture, MathUtils, Matrix4, Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer } from 'three'

/** How the edge of the old ground looks. 'cut' stops where the last frame did. */
export type Edge = 'soft circle' | 'cut'
const EDGE = 'soft circle' as Edge
/** Whether the old ground stays in view after the scene changes. What the dreamer was holding always stays. */
export const KEEPS_GROUND = false as boolean
/** The picture for a soft circle is this many times as wide and as tall as the screen. */
export const WIDER = EDGE === 'soft circle' ? 2 : 1
/**
 * Metres from the feet. At `down`, the solid ground fills the screen of a player looking at their feet.
 * At `ahead`, the whole circle is below the screen of a player looking ahead.
 */
const CIRCLE = { down: { solid: 3.6, gone: 5.6 }, ahead: { solid: 0.9, gone: 1.5 } }
const GRID = { across: 256, down: 144 }

/**
 * What the dreamer was looking down at when the dream changed. It stays under them in the next dream until they look up.
 * It is a relief: a sheet pushed out to how far away each part of the picture was. A tree right in front of them still stands up from the ground.
 */
export class Afterimage {
  readonly scene = new Scene()
  readonly #relief: Mesh<PlaneGeometry, ShaderMaterial>
  readonly #exact = { value: new FramebufferTexture(1, 1) }
  readonly #wide = { value: new FramebufferTexture(1, 1) }
  #depth = new WebGLRenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1) })

  constructor() {
    this.#relief = new Mesh(new PlaneGeometry(2, 2, GRID.across, GRID.down), new ShaderMaterial({
      uniforms: {
        exact: this.#exact, wide: this.#wide, depth: { value: null }, unproject: { value: new Matrix4() },
        feet: { value: new Vector3() }, solid: { value: CIRCLE.down.solid }, gone: { value: CIRCLE.down.gone }, strength: { value: 1 }, sharpness: { value: 1 },
      },
      vertexShader: `
        uniform sampler2D depth;
        uniform mat4 unproject;
        varying vec3 spot;
        varying vec2 at;
        void main() {
          at = position.xy * 0.5 + 0.5;
          float far = textureLod(depth, clamp(at, 0.002, 0.998), 0.0).r;
          #ifndef USE_REVERSED_DEPTH_BUFFER
            far = far * 2.0 - 1.0;
          #endif
          vec4 place = unproject * vec4(position.xy, far, 1.0);
          spot = place.xyz / place.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(spot, 1.0);
        }`,
      // The pictures are already in the screen's own colours.
      fragmentShader: `
        uniform sampler2D exact;
        uniform sampler2D wide;
        uniform vec3 feet;
        uniform float solid;
        uniform float gone;
        uniform float strength;
        uniform float sharpness;
        varying vec3 spot;
        varying vec2 at;
        void main() {
          vec2 seen = (at - 0.5) * ${WIDER.toFixed(1)} + 0.5;
          vec2 inside = min(seen, 1.0 - seen);
          vec3 colour = mix(texture2D(wide, at).rgb, texture2D(exact, seen).rgb, sharpness * step(0.0, min(inside.x, inside.y)));
          vec2 border = min(at, 1.0 - at);
          float fade = ${EDGE === 'soft circle' ? '(1.0 - smoothstep(solid, gone, distance(spot, feet))) * smoothstep(0.0, 0.12, min(border.x, border.y))' : '1.0'};
          gl_FragColor = vec4(colour, fade * strength);
        }`,
      transparent: true,
    }))
    this.#relief.frustumCulled = false
    this.scene.add(this.#relief)
  }

  /** Copies what is on the canvas now. */
  take(renderer: WebGLRenderer, which: 'exact' | 'wide') {
    const { width, height } = renderer.getDrawingBufferSize(new Vector2())
    const slot = which === 'exact' ? this.#exact : this.#wide
    slot.value.dispose()
    slot.value = new FramebufferTexture(width, height)
    renderer.copyFramebufferToTexture(slot.value)
  }

  /** Draws how far away everything is. */
  measure(renderer: WebGLRenderer, scene: Scene, eye: PerspectiveCamera) {
    this.#depth.dispose()
    this.#depth = new WebGLRenderTarget(GRID.across * 2, GRID.down * 2, { depthTexture: new DepthTexture(GRID.across * 2, GRID.down * 2) })
    renderer.setRenderTarget(this.#depth)
    renderer.clear()
    renderer.render(scene, eye)
    renderer.setRenderTarget(null)
    this.#relief.material.uniforms['depth']!.value = this.#depth.depthTexture
  }

  /** Puts the relief under someone who is looking down exactly as they were when it was taken. */
  lay(eye: PerspectiveCamera, feet: Vector3) {
    const wide = eye.clone()
    widen(wide)
    wide.updateMatrixWorld()
    this.#relief.material.uniforms['unproject']!.value.multiplyMatrices(wide.matrixWorld, wide.projectionMatrixInverse)
    this.#relief.material.uniforms['feet']!.value.copy(feet)
  }

  /** `glance` runs from 1, looking straight at it, to 0, looking ahead. A soft circle shrinks as the player looks up. Its middle stays solid. */
  drawIn(glance: number) {
    const { solid, gone, strength, sharpness } = this.#relief.material.uniforms
    // Shrinks slowly at first, to keep the edge near the top of the screen.
    const size = glance ** 0.7
    solid!.value = MathUtils.lerp(CIRCLE.ahead.solid, CIRCLE.down.solid, size)
    gone!.value = MathUtils.lerp(CIRCLE.ahead.gone, CIRCLE.down.gone, size)
    strength!.value = EDGE === 'soft circle' ? 1 : Math.min(1, glance / 0.12)
    sharpness!.value = MathUtils.smoothstep(glance, 0.72, 0.99)
  }
}

/** Opens a camera up so that it sees `WIDER` times as much each way. */
export const widen = (eye: PerspectiveCamera) => {
  eye.fov = Math.atan(Math.tan(eye.fov * Math.PI / 360) * WIDER) * 360 / Math.PI
  eye.updateProjectionMatrix()
}
