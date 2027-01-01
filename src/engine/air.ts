import { Effect, EffectAttribute } from 'postprocessing'
import { METRES_AHEAD } from './depth.ts'
import { Matrix4, Uniform, Vector3, type Color, type PerspectiveCamera } from 'three'

/** Haze that is thickest on the ground and thins with height. */
export type Air = {
  toSun: Vector3
  /** The colour of the haze towards the sun, and away from it. */
  bright: Color
  dim: Color
  /** What the sky photo is multiplied by, towards the sun and away from it. */
  skyBright: Color
  skyDim: Color
  /** The sun itself, drawn over the one in the photo. `wide` is its width in degrees. */
  disc: { colour: Color; wide: number }
  /** How much of the light the haze scatters per metre, at height 0. */
  density: number
  /** How many metres up the haze is about a third as thick. */
  thinsBy: number
}

/** The sky is hazed as if it were this many metres away, which blends the horizon into it. */
const REACH = 15000

/** Lays the haze over the picture, using each pixel's depth. */
export class AirEffect extends Effect {
  readonly #eye: PerspectiveCamera

  constructor(eye: PerspectiveCamera, { toSun, bright, dim, skyBright, skyDim, disc, density, thinsBy }: Air) {
    super('AirEffect', `${METRES_AHEAD}
      uniform mat4 unproject;
      uniform vec3 eye, ahead, toSun, bright, dim, skyBright, skyDim, disc;
      void mainImage(const in vec4 seen, const in vec2 uv, const in float depth, out vec4 colour) {
        vec4 far = unproject * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
        vec3 way = normalize(far.xyz / far.w - eye);
        float reach = depth == 1.0 ? ${REACH.toFixed(1)} : metresAhead(depth) / dot(way, ahead);
        float rise = way.y * reach / ${thinsBy.toFixed(1)};
        float thinning = abs(rise) < 0.001 ? 1.0 : (1.0 - exp(-rise)) / rise;
        float clear = exp(-${density.toFixed(6)} * exp(-max(eye.y, 0.0) / ${thinsBy.toFixed(1)}) * reach * thinning);
        float facing = 0.5 + 0.5 * dot(way, toSun);
        float off = facing > 0.5 ? degrees(asin(min(length(cross(way, toSun)), 1.0))) : 90.0;
        vec3 haze = mix(dim, bright, exp(-off / 2.5));
        vec3 behind = seen.rgb;
        if (depth == 1.0) {
          // The photo's own sun is far brighter than the sky around it, and disc replaces it.
          behind = min(behind, vec3(3.0)) * mix(skyDim, skyBright, pow(facing, 12.0));
          float isSun = 1.0 - smoothstep(${(disc.wide * 0.46).toFixed(3)}, ${(disc.wide * 0.54).toFixed(3)}, off);
          behind = mix(behind, disc, isSun);
          clear = max(clear, isSun * 0.8);
        }
        colour = vec4(mix(haze, behind, clear), seen.a);
      }`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['unproject', new Uniform(new Matrix4())], ['eye', new Uniform(new Vector3())], ['ahead', new Uniform(new Vector3())],
        ['toSun', new Uniform(toSun)], ['bright', new Uniform(bright)], ['dim', new Uniform(dim)], ['skyBright', new Uniform(skyBright)], ['skyDim', new Uniform(skyDim)], ['disc', new Uniform(disc.colour)],
      ]),
    })
    this.#eye = eye
  }

  override update() {
    this.uniforms.get('unproject')!.value.multiplyMatrices(this.#eye.matrixWorld, this.#eye.projectionMatrixInverse)
    this.uniforms.get('eye')!.value.setFromMatrixPosition(this.#eye.matrixWorld)
    this.#eye.getWorldDirection(this.uniforms.get('ahead')!.value)
  }
}
