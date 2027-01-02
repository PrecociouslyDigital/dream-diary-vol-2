import { CubeCamera, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Plane, PlaneGeometry, RepeatWrapping, RGBAFormat, Vector3, WebGLCubeRenderTarget, type Color, type Scene, type Texture, type WebGLRenderer } from 'three'
import { Water } from 'three/addons/objects/Water.js'
import { dice } from './kit.ts'
import { drawMirrored } from './mirror.ts'

const SIZE = 256

/** Small waves that repeat without a seam, as a normal map. */
const drawRipples = (): DataTexture => {
  const random = dice(12)
  const waves = Array.from({ length: 46 }, () => {
    const [across, down] = [Math.round(random.between(-13, 13)), Math.round(random.between(-13, 13))]
    return { across, down, phase: random.between(0, Math.PI * 2), tall: 1 / (2 + Math.hypot(across, down)) }
  })
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    let [slopeX, slopeY] = [0, 0]
    for (const { across, down, phase, tall } of waves) {
      const slope = Math.cos((x * across + y * down) / SIZE * Math.PI * 2 + phase) * tall
      slopeX += slope * across
      slopeY += slope * down
    }
    const long = Math.hypot(slopeX * 0.16, slopeY * 0.16, 1)
    pixels.set([slopeX * 0.16 / long, slopeY * 0.16 / long, 1 / long, 1].map(n => Math.round((n * 0.5 + 0.5) * 255)), (y * SIZE + x) * 4)
  }
  const ripples = new DataTexture(pixels, SIZE, SIZE, RGBAFormat)
  ripples.wrapS = ripples.wrapT = RepeatWrapping
  Object.assign(ripples, { magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true })
  return ripples
}

type River = { width: number; depth: number; sky: Texture; toSun: Vector3; sunlight: Color; mud: Color; haze: Color }

type Still = {
  /** Takes a picture of what the water mirrors around `eye`, in every direction. Call it once the scene is complete. */
  take(renderer: WebGLRenderer, eye: Vector3): void
  /** Chooses between that picture and a live reflection, which draws the scene a second time in every frame. The picture is good enough for someone who stays far above the water. */
  use(isStill: boolean): void
}

/** Flat water at height 0 that mirrors the scene and the sky. It leaves out anything on the `DRAWN_ONCE` layer. */
export const pourWater = (scene: Scene, { width, depth, sky, toSun, sunlight, mud, haze }: River): { water: Water; still: Still; flow(seconds: number): void } => {
  // The plane is cut up because triangles that are kilometres long get their depth wrong up close, and show through things just above the water.
  const [across, along] = [width, depth].map(metres => Math.ceil(metres / 100)) as [number, number]
  const water = new Water(new PlaneGeometry(width, depth, across, along), { textureWidth: 1024, textureHeight: 512, clipBias: 0.0003, waterNormals: drawRipples(), sunDirection: toSun, sunColor: sunlight, waterColor: mud })
  water.rotation.x = -Math.PI / 2
  const [isStill, picture, takenFrom] = [{ value: false }, { value: null as Texture | null }, { value: new Vector3() }]
  Object.assign(water.material.uniforms, { haze: { value: haze }, isStill, picture, takenFrom })
  water.material.fragmentShader = `
    uniform sampler2D mirrorSampler, normalSampler;
    uniform float time;
    uniform vec3 sunColor, sunDirection, eye, waterColor, haze, takenFrom;
    uniform bool isStill;
    uniform samplerCube picture;
    varying vec4 mirrorCoord, worldPosition;
    vec2 slope(vec2 at) { return texture2D(normalSampler, at).xy * 2.0 - 1.0; }
    void main() {
      vec2 at = worldPosition.xz;
      vec3 toEye = eye - worldPosition.xyz;
      float away = length(toEye);
      toEye /= away;
      vec2 fine = slope(at / 7.0 + time * vec2(0.021, 0.034)) + slope(at / 11.0 - time * vec2(0.027, 0.012));
      vec2 broad = slope(at / 41.0 + time * vec2(0.008, 0.011)) + slope(at / 173.0 - time * vec2(0.003, 0.005));
      vec2 tilt = fine * 0.5 + broad * 0.2;
      vec3 up = normalize(vec3(tilt.x * 0.34, 1.0, tilt.y * 0.34));
      vec2 straight = mirrorCoord.xy / mirrorCoord.w;
      // Only ever away from the horizon, because there is nothing to mirror on the other side of it.
      // The picture ends at the bottom of the screen, so everything that reads below a spot shrinks there.
      float room = min(1.0, straight.y * 9.0);
      vec2 bent = straight - vec2(tilt.x * 0.012, abs(tilt.y) * 0.03) * room;
      // Ripples too small to see stretch a reflection downwards.
      vec3 mirrored = vec3(0.0);
      if (isStill) {
        // Looks along the line from the mirrored eye, below the water. It assumes that mirrored things are twice as far off as the water.
        vec3 under = vec3(eye.x, 2.0 * worldPosition.y - eye.y, eye.z);
        vec3 way = normalize(under + (worldPosition.xyz - under) * 2.0 - takenFrom);
        vec3 side = normalize(vec3(-way.z, 0.0, way.x));
        way += side * tilt.x * 0.018 + vec3(0.0, abs(tilt.y) * 0.027, 0.0);
        for (int i = 0; i < 5; i++) mirrored += min(textureCube(picture, way + vec3(0.0, float(i) * 0.008, 0.0)).rgb, vec3(1.6)) / 5.0;
      } else for (int i = 0; i < 5; i++) mirrored += min(texture2D(mirrorSampler, bent - vec2(0.0, float(i) * 0.009 * room)).rgb, vec3(1.6)) / 5.0;
      float shine = 0.03 + 0.97 * pow(1.0 - max(dot(toEye, up), 0.0), 4.0);
      // Rough water never turns into a perfect mirror.
      shine = min(shine, 0.82);
      float glint = pow(max(dot(reflect(-sunDirection, normalize(vec3(tilt.x * 0.6, 1.0, tilt.y * 0.6))), toEye), 0.0), 160.0);
      vec3 mirroredThroughAir = mix(haze, mirrored, exp(-away * 0.00012));
      gl_FragColor = vec4(mix(waterColor, mirroredThroughAir, shine) + sunColor * glint, 1.0);
    }`
  const mirror = water.onBeforeRender
  const surface = () => new Plane(new Vector3(0, 1, 0), -water.position.y)
  water.onBeforeRender = (...args) => {
    if (isStill.value) water.material.uniforms['eye']!.value.setFromMatrixPosition(args[2].matrixWorld)
    else drawMirrored(scene, { sky, surface: surface() }, () => mirror.apply(water, args))
  }
  const still: Still = {
    take(renderer, eye) {
      const target = new WebGLCubeRenderTarget(1024, { type: HalfFloatType })
      const around = new CubeCamera(1, 16000, target)
      around.position.set(eye.x, 2 * water.position.y - eye.y, eye.z)
      const { autoClear } = renderer
      renderer.autoClear = true
      water.visible = false
      drawMirrored(scene, { sky, surface: surface() }, () => around.update(renderer, scene))
      water.visible = true
      renderer.autoClear = autoClear
      picture.value = target.texture
      takenFrom.value.copy(around.position)
    },
    use(wanted) { isStill.value = wanted },
  }
  return { water, still, flow(seconds) { water.material.uniforms['time']!.value += seconds } }
}
