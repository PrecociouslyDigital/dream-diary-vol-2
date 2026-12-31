import {
  BlendFunction, BloomEffect, BrightnessContrastEffect, ChromaticAberrationEffect, EffectComposer, EffectPass, HueSaturationEffect,
  NoiseEffect, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing'
import { N8AOPostPass } from 'n8ao'
import { HalfFloatType, Matrix4, NoToneMapping, PCFShadowMap, PerspectiveCamera, Vector2, WebGLRenderer, type Scene } from 'three'

export type Look =
  /** Straight from the renderer, like an old game. */
  | { film: 'none' }
  | { film: 'video'; exposure: number; bloom: number; grain: number; vignette: number; saturation: number; contrast: number; fringe: number }

export type Repeats = { x: number; z: number; count: number }
export const DRAWN_ONCE = 1
const NOTHING = 31

/** Shadow maps only redraw when you set `renderer.shadowMap.needsUpdate`. */
export class Stage {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 600)
  readonly renderer: WebGLRenderer
  readonly #sky = new PerspectiveCamera()
  #composer: EffectComposer | undefined
  #copies: { eye: PerspectiveCamera; turn: Matrix4 }[] = []

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = NoToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.#fit()
    addEventListener('resize', () => this.#fit())
  }

  #fit() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    this.renderer.setSize(innerWidth, innerHeight)
    this.#composer?.setSize(innerWidth, innerHeight)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }

  show(scene: Scene, look: Look, repeats?: Repeats) {
    this.#composer?.dispose()
    this.#composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType })
    const composer = this.#composer
    const draw = (eye: PerspectiveCamera, isFirst: boolean) => {
      const pass = new RenderPass(scene, eye)
      pass.clear = isFirst
      pass.ignoreBackground = !isFirst
      pass.skipShadowMapUpdate = isFirst
      composer.addPass(pass)
    }
    // The sky goes first, then the copies, then the real thing, so that glass always has something behind it.
    this.#sky.layers.set(NOTHING)
    draw(this.#sky, true)
    // Turning the eye one way looks the same as turning the world the other way.
    this.#copies = repeats === undefined ? [] : Array.from({ length: repeats.count - 1 }, (_, i) => {
      const eye = new PerspectiveCamera()
      draw(eye, false)
      const turn = new Matrix4().makeTranslation(repeats.x, 0, repeats.z)
        .multiply(new Matrix4().makeRotationY((i + 1) / repeats.count * Math.PI * 2))
        .multiply(new Matrix4().makeTranslation(-repeats.x, 0, -repeats.z))
      return { eye, turn }
    })
    this.camera.layers.enable(DRAWN_ONCE)
    draw(this.camera, false)
    if (look.film === 'none') return

    const occlusion = new N8AOPostPass(scene, this.camera, innerWidth, innerHeight)
    occlusion.configuration.aoRadius = 0.7
    occlusion.configuration.intensity = 2.5
    occlusion.configuration.distanceFalloff = 0.6
    occlusion.configuration.gammaCorrection = false
    occlusion.setQualityMode('Medium')
    this.#composer.addPass(occlusion)

    this.renderer.toneMappingExposure = look.exposure
    const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY })
    grain.blendMode.opacity.value = look.grain
    this.#composer.addPass(new EffectPass(this.camera,
      new BloomEffect({ intensity: look.bloom, luminanceThreshold: 1, luminanceSmoothing: 0.4, mipmapBlur: true, radius: 0.72 }),
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
      new HueSaturationEffect({ saturation: look.saturation }),
      new BrightnessContrastEffect({ contrast: look.contrast }),
      new VignetteEffect({ darkness: look.vignette, offset: 0.3 }),
      grain,
    ))
    this.#composer.addPass(new EffectPass(this.camera,
      new ChromaticAberrationEffect({ offset: new Vector2(look.fringe, look.fringe * 0.5), radialModulation: true, modulationOffset: 0.3 }),
    ))
    this.#composer.addPass(new EffectPass(this.camera, new SMAAEffect()))
  }

  render(seconds: number) {
    this.camera.updateMatrixWorld()
    const still = { eye: this.#sky, turn: new Matrix4() }
    for (const { eye, turn } of [still, ...this.#copies]) {
      eye.matrixAutoUpdate = false
      eye.matrix.copy(turn).multiply(this.camera.matrixWorld)
      eye.matrixWorldNeedsUpdate = true
      eye.projectionMatrix.copy(this.camera.projectionMatrix)
      eye.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse)
    }
    this.#composer?.render(seconds)
  }
}
