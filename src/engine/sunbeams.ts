import { Effect, EffectAttribute } from 'postprocessing'
import { METRES_AHEAD } from './depth.ts'
import { Matrix4, Uniform, Vector3, type Color, type DirectionalLight, type PerspectiveCamera } from 'three'

/** Shafts of sunlight in the air, wherever nothing blocks the sun. */
export type Beams = {
  sun: DirectionalLight
  colour: Color
  /** How much of the light the air scatters per metre. */
  density: number
  /** What the sky is multiplied by, for air that is hazier than in its photo. */
  sky: Color
  /** The scene repeats after this many metres along x and z. The sun's shadows only cover the copy whose low corner is at `corner` on both. */
  period: number
  corner: number
  /** How many times each line of sight checks for the sun. Fewer is faster and grainier. */
  steps?: number
}

const USUAL_STEPS = 36
/** Metres from the eye. Past here the beams are too fine to see. */
const REACH = 75

/** Walks along each line of sight, and adds light at every step that the sun can reach. */
export class SunbeamsEffect extends Effect {
  readonly #beams: Beams
  readonly #eye: PerspectiveCamera

  constructor(eye: PerspectiveCamera, beams: Beams) {
    const steps = beams.steps ?? USUAL_STEPS
    super('SunbeamsEffect', `${METRES_AHEAD}
      uniform highp sampler2DShadow shade;
      uniform mat4 toShade;
      uniform mat4 unproject;
      uniform vec3 eye;
      uniform vec3 ahead;
      uniform vec3 toSun;
      uniform vec3 light;
      uniform vec3 sky;
      void mainImage(const in vec4 seen, const in vec2 uv, const in float depth, out vec4 colour) {
        vec4 far = unproject * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
        vec3 way = normalize(far.xyz / far.w - eye);
        float reach = min(metresAhead(depth) / dot(way, ahead), ${REACH.toFixed(1)});
        float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        float lit = 0.0;
        for (int i = 0; i < ${steps}; i++) {
          // Steps are shorter close to the eye, where the beams look widest.
          float from = float(i) / ${steps}.0;
          float to = float(i + 1) / ${steps}.0;
          float along = mix(from * from, to * to, jitter) * reach;
          vec3 spot = eye + way * along;
          spot.xz = mod(spot.xz - (${beams.corner.toFixed(3)}), ${beams.period.toFixed(3)}) + (${beams.corner.toFixed(3)});
          vec4 place = toShade * vec4(spot, 1.0);
          #ifdef USE_REVERSED_DEPTH_BUFFER
            float near = place.z + 0.001;
          #else
            float near = place.z - 0.001;
          #endif
          lit += texture(shade, vec3(place.xy, near)) * (to * to - from * from) * reach * exp(-along * ${beams.density.toFixed(5)});
        }
        // Air sends most of the light onwards, so beams are brightest when you look towards the sun.
        float facing = dot(way, toSun);
        float glow = 0.14 + 0.86 * 0.51 / pow(1.49 - 1.4 * facing, 1.5);
        // The sun in a sky photo can be nearly as bright as the buffer can store.
        vec3 behind = depth == 1.0 ? min(seen.rgb, vec3(500.0)) * sky : seen.rgb;
        colour = vec4(behind + light * lit * ${beams.density.toFixed(5)} * glow, seen.a);
      }`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['shade', new Uniform(null)], ['toShade', new Uniform(beams.sun.shadow.matrix)], ['unproject', new Uniform(new Matrix4())], ['eye', new Uniform(new Vector3())],
        ['ahead', new Uniform(new Vector3())], ['toSun', new Uniform(beams.sun.position.clone().sub(beams.sun.target.position).normalize())], ['light', new Uniform(beams.colour)], ['sky', new Uniform(beams.sky)],
      ]),
    })
    this.#beams = beams
    this.#eye = eye
  }

  override update() {
    this.uniforms.get('shade')!.value = this.#beams.sun.shadow.map?.depthTexture ?? null
    this.uniforms.get('unproject')!.value.multiplyMatrices(this.#eye.matrixWorld, this.#eye.projectionMatrixInverse)
    this.uniforms.get('eye')!.value.setFromMatrixPosition(this.#eye.matrixWorld)
    this.#eye.getWorldDirection(this.uniforms.get('ahead')!.value)
  }
}
